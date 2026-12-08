"""Authenticated, self-hosted Godot 4 worker for SINA.

Only bounded declarative scene data is accepted. The worker never executes
model-authored GDScript, shell commands, asset URLs, or arbitrary file paths.
"""
from __future__ import annotations

import json
import math
import mimetypes
import os
import re
import shutil
import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
import uuid
import zipfile
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
TEMPLATE = Path(os.environ.get("SINA_GODOT_PROJECT_TEMPLATE", ROOT / "project-template")).resolve()
DATA_DIR = Path(os.environ.get("SINA_GODOT_DATA_DIR", ROOT / "worker-data")).resolve()
GODOT_BIN = os.environ.get("GODOT_BIN", "godot")
TOKEN = os.environ.get("SINA_GODOT_WORKER_TOKEN", "")
HOST = os.environ.get("SINA_GODOT_WORKER_HOST", "0.0.0.0")
PORT = int(os.environ.get("SINA_GODOT_WORKER_PORT", "8790"))
PUBLIC_BASE_URL = os.environ.get("SINA_GODOT_PUBLIC_URL", "").rstrip("/")
MAX_BODY = 1024 * 1024
MAX_OBJECTS = 80
LOCK = threading.Lock()
EXECUTOR = ThreadPoolExecutor(max_workers=1, thread_name_prefix="sina-godot")
ALLOWED_SHAPES = {"box", "sphere", "capsule", "cylinder"}
ALLOWED_BEHAVIORS = {"none", "spin"}
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _number(value, label: str, minimum: float, maximum: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(label + " must be a number.")
    number = float(value)
    if not math.isfinite(number) or number < minimum or number > maximum:
        raise ValueError(label + " is outside its allowed range.")
    return number


def _vector(value, label: str, minimum: float, maximum: float) -> list[float]:
    if not isinstance(value, list) or len(value) != 3:
        raise ValueError(label + " must contain exactly three numbers.")
    return [_number(item, label, minimum, maximum) for item in value]


def validate_manifest(payload: dict, require_form: bool = False) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("JSON object is required.")
    allowed = {"schemaVersion", "project", "room", "objects", "approvals"}
    if set(payload) - allowed:
        raise ValueError("Unsupported manifest fields: " + ", ".join(sorted(set(payload) - allowed)))
    if payload.get("schemaVersion") != 1:
        raise ValueError("schemaVersion must be 1.")

    project = payload.get("project")
    room = payload.get("room")
    objects = payload.get("objects", [])
    approvals = payload.get("approvals")
    if not isinstance(project, dict) or set(project) != {"title"}:
        raise ValueError("project must contain only title.")
    if not isinstance(project["title"], str) or not project["title"].strip() or len(project["title"]) > 120:
        raise ValueError("project.title must contain 1–120 characters.")
    if not isinstance(room, dict) or set(room) != {"width", "depth", "height", "spawn"}:
        raise ValueError("room must contain width, depth, height and spawn.")
    _number(room["width"], "room.width", 4, 100)
    _number(room["depth"], "room.depth", 4, 100)
    _number(room["height"], "room.height", 3, 30)
    _vector(room["spawn"], "room.spawn", -100, 100)
    if not isinstance(objects, list) or len(objects) > MAX_OBJECTS:
        raise ValueError("objects must be an array of at most 80 entries.")
    if not isinstance(approvals, dict) or set(approvals) - {"functionApproved", "formApproved"}:
        raise ValueError("approvals must contain only approval flags.")
    if approvals.get("functionApproved") is not True:
        raise ValueError("Function approval is required.")
    if require_form and approvals.get("formApproved") is not True:
        raise ValueError("Form approval is required before building the project.")

    seen = set()
    normalized = []
    for index, item in enumerate(objects):
        if not isinstance(item, dict):
            raise ValueError(f"objects[{index}] must be an object.")
        expected = {"id", "shape", "position", "rotation", "scale", "color", "solid", "behavior"}
        if set(item) - expected or not {"id", "shape", "position", "rotation", "scale", "color"} <= set(item):
            raise ValueError(f"objects[{index}] has missing or unsupported fields.")
        object_id = item["id"]
        if not isinstance(object_id, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,39}", object_id):
            raise ValueError(f"objects[{index}].id is invalid.")
        if object_id in seen:
            raise ValueError("Object IDs must be unique.")
        seen.add(object_id)
        shape = item["shape"]
        if shape not in ALLOWED_SHAPES:
            raise ValueError(f"objects[{index}].shape is not supported.")
        color = item["color"]
        if not isinstance(color, str) or not COLOR_RE.fullmatch(color):
            raise ValueError(f"objects[{index}].color must be a six-digit hex color.")
        behavior = item.get("behavior", "none")
        if behavior not in ALLOWED_BEHAVIORS:
            raise ValueError(f"objects[{index}].behavior is not an approved behavior module.")
        solid = item.get("solid", True)
        if not isinstance(solid, bool):
            raise ValueError(f"objects[{index}].solid must be boolean.")
        normalized.append({
            "id": object_id,
            "shape": shape,
            "position": _vector(item["position"], f"objects[{index}].position", -100, 100),
            "rotation": _vector(item["rotation"], f"objects[{index}].rotation", -360, 360),
            "scale": _vector(item["scale"], f"objects[{index}].scale", 0.1, 20),
            "color": color,
            "solid": solid,
            "behavior": behavior,
        })

    return {
        "schemaVersion": 1,
        "project": {"title": project["title"].strip()},
        "room": {
            "width": float(room["width"]),
            "depth": float(room["depth"]),
            "height": float(room["height"]),
            "spawn": _vector(room["spawn"], "room.spawn", -100, 100),
        },
        "objects": normalized,
        "approvals": {"functionApproved": True, "formApproved": approvals.get("formApproved") is True},
    }


def record_path(kind: str, job_id: str) -> Path:
    return DATA_DIR / "jobs" / kind / (job_id + ".json")


def read_record(kind: str, job_id: str):
    path = record_path(kind, job_id)
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None


def update_record(kind: str, job_id: str, **changes):
    with LOCK:
        record = read_record(kind, job_id) or {}
        record.update(changes)
        record["updatedAt"] = utc_now()
        path = record_path(kind, job_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        temp = path.with_suffix(".tmp")
        temp.write_text(json.dumps(record, indent=2), encoding="utf-8")
        temp.replace(path)
        return record


def artifact_url(job_id: str, filename: str) -> str:
    base = PUBLIC_BASE_URL or f"http://127.0.0.1:{PORT}"
    return f"{base}/artifacts/{job_id}/{filename}"


def run_engine(project_dir: Path, job_dir: Path) -> tuple[str, str]:
    executable = shutil.which(GODOT_BIN) or (GODOT_BIN if Path(GODOT_BIN).is_file() else None)
    if not executable:
        raise RuntimeError("GODOT_BIN was not found on this worker.")
    timeout = int(os.environ.get("SINA_GODOT_TIMEOUT_SECONDS", "180"))
    env = os.environ.copy()
    preview_path = job_dir / "preview.png"
    env["SINA_GODOT_PREVIEW_PATH"] = str(preview_path)
    import_run = subprocess.run(
        [str(executable), "--headless", "--editor", "--path", str(project_dir), "--quit"],
        cwd=str(project_dir), env=env, capture_output=True, text=True, timeout=timeout, check=False,
    )
    import_log = (import_run.stdout + "\n" + import_run.stderr)[-12000:]
    if import_run.returncode != 0:
        raise RuntimeError("Godot project validation failed: " + import_log[-4000:])
    runtime = subprocess.run(
        [str(executable), "--headless", "--path", str(project_dir), "--quit-after", "120"],
        cwd=str(project_dir), env=env, capture_output=True, text=True, timeout=timeout, check=False,
    )
    runtime_log = (runtime.stdout + "\n" + runtime.stderr)[-12000:]
    if runtime.returncode != 0:
        raise RuntimeError("Godot headless runtime failed: " + runtime_log[-4000:])
    if not preview_path.is_file() or preview_path.stat().st_size < 24:
        raise RuntimeError("Godot runtime did not create a valid preview image.")
    if preview_path.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise RuntimeError("Godot preview artifact is not a PNG image.")
    return import_log, runtime_log


def execute_job(kind: str, job_id: str, manifest: dict):
    job_dir = DATA_DIR / "artifacts" / job_id
    project_dir = job_dir / "project"
    try:
        update_record(kind, job_id, status="processing", progress=10, stage="preparing_project")
        if not TEMPLATE.is_dir() or not (TEMPLATE / "project.godot").is_file():
            raise RuntimeError("SINA_GODOT_PROJECT_TEMPLATE must contain project.godot.")
        job_dir.mkdir(parents=True, exist_ok=True)
        shutil.copytree(TEMPLATE, project_dir, dirs_exist_ok=True)
        (project_dir / "world.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        update_record(kind, job_id, progress=35, stage="validating_and_running_godot")
        repair_attempts = 0
        try:
            import_log, runtime_log = run_engine(project_dir, job_dir)
        except Exception:
            # One deterministic recovery: clear generated import cache and retry
            # the trusted template once. No generated script is patched/executed.
            repair_attempts = 1
            shutil.rmtree(project_dir / ".godot", ignore_errors=True)
            import_log, runtime_log = run_engine(project_dir, job_dir)
        report = {
            "engine": "godot4",
            "projectTitle": manifest["project"]["title"],
            "objectCount": len(manifest["objects"]),
            "approvedBehaviorModules": sorted({o["behavior"] for o in manifest["objects"] if o["behavior"] != "none"}),
            "repairAttempts": repair_attempts,
            "repairPolicy": "clean-import-cache-retry; no model-authored code execution",
            "importLogTail": import_log[-3000:],
            "runtimeLogTail": runtime_log[-3000:],
            "verified": True,
        }
        (job_dir / "build-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        if kind == "previews":
            artifact = job_dir / "preview.png"
            result_format = "image/png"
        else:
            artifact = job_dir / "sina-godot-project.zip"
            with zipfile.ZipFile(artifact, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
                for path in project_dir.rglob("*"):
                    if path.is_file() and ".godot" not in path.parts:
                        archive.write(path, path.relative_to(project_dir))
                archive.write(job_dir / "preview.png", "SINA_Review/preview.png")
                archive.write(job_dir / "build-report.json", "SINA_Review/build-report.json")
            result_format = "application/zip"
        update_record(
            kind, job_id, status="completed", progress=100, stage="verified",
            artifactUrl=artifact_url(job_id, artifact.name), format=result_format,
            size=artifact.stat().st_size, metadata=report, completedAt=utc_now(),
        )
    except Exception as exc:
        update_record(kind, job_id, status="failed", progress=100, stage="failed", error=str(exc)[:5000])


class Handler(BaseHTTPRequestHandler):
    server_version = "SINA-Godot-Worker/0.1"

    def log_message(self, fmt, *args):
        print("[%s] %s" % (utc_now(), fmt % args))

    def send_json(self, status: int, value: dict):
        body = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized(self) -> bool:
        return bool(TOKEN) and self.headers.get("Authorization", "") == "Bearer " + TOKEN

    def read_json(self) -> dict:
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length.")
        if size < 2 or size > MAX_BODY:
            raise ValueError("Request body must be between 2 bytes and 1 MiB.")
        return json.loads(self.rfile.read(size).decode("utf-8"))

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/health":
            executable = shutil.which(GODOT_BIN) or (GODOT_BIN if Path(GODOT_BIN).is_file() else None)
            version = None
            if executable:
                try:
                    check = subprocess.run([str(executable), "--version"], capture_output=True, text=True, timeout=10)
                    version = (check.stdout or check.stderr).strip()[:120]
                except Exception:
                    version = None
            self.send_json(200, {
                "service": "sina-godot-worker",
                "status": "ready" if version and version.startswith("4.") else "degraded",
                "godotVersion": version,
                "godot4Available": bool(version and version.startswith("4.")),
                "templateAvailable": (TEMPLATE / "project.godot").is_file(),
                "freeOnly": True,
            })
            return
        if path.startswith("/artifacts/"):
            parts = [unquote(p) for p in path.split("/") if p]
            if len(parts) != 3 or not re.fullmatch(r"[0-9a-f-]{36}", parts[1]):
                self.send_error(404)
                return
            root = (DATA_DIR / "artifacts" / parts[1]).resolve()
            target = (root / parts[2]).resolve()
            if not target.is_relative_to(root) or not target.is_file():
                self.send_error(404)
                return
            body = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "private, max-age=300")
            self.end_headers()
            self.wfile.write(body)
            return
        if not self.authorized():
            self.send_json(401, {"error": "unauthorized"})
            return
        parts = [unquote(p) for p in path.split("/") if p]
        if len(parts) == 5 and parts[:3] == ["api", "v1", "godot4"] and parts[3] in {"previews", "builds"}:
            if not re.fullmatch(r"[0-9a-f-]{36}", parts[4]):
                self.send_json(400, {"error": "invalid_job_id"})
                return
            record = read_record(parts[3], parts[4])
            self.send_json(200 if record else 404, record or {"error": "job_not_found"})
            return
        self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        if not self.authorized():
            self.send_json(401, {"error": "unauthorized"})
            return
        routes = {
            "/api/v1/godot4/previews": ("previews", False),
            "/api/v1/godot4/builds": ("builds", True),
        }
        path = urlparse(self.path).path
        if path not in routes:
            self.send_json(404, {"error": "not_found"})
            return
        kind, require_form = routes[path]
        try:
            raw = self.read_json()
            manifest = validate_manifest(raw, require_form=require_form)
            job_id = str(uuid.uuid4())
            record = {
                "buildId": job_id, "status": "queued", "progress": 0,
                "stage": "queued", "createdAt": utc_now(),
            }
            record_file = record_path(kind, job_id)
            record_file.parent.mkdir(parents=True, exist_ok=True)
            record_file.write_text(json.dumps(record, indent=2), encoding="utf-8")
            EXECUTOR.submit(execute_job, kind, job_id, manifest)
            self.send_json(202, record)
        except (ValueError, json.JSONDecodeError) as exc:
            self.send_json(400, {"error": str(exc)[:2000]})
        except Exception as exc:
            self.send_json(500, {"error": str(exc)[:1000]})


def main():
    if not TOKEN:
        raise SystemExit("SINA_GODOT_WORKER_TOKEN is required.")
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"SINA Godot worker listening on {HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
