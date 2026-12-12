import os
import tempfile
import unittest
from pathlib import Path

import server


class WorkerPathContainmentTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self._old_data_dir = server.DATA_DIR
        server.DATA_DIR = Path(self._tmp.name).resolve()
        self.addCleanup(setattr, server, "DATA_DIR", self._old_data_dir)
        self.build_id = "0f6c2b1e-6a8d-4f6b-9c1e-2b9d4c7a1e55"
        review = server.DATA_DIR / "artifacts" / self.build_id / "review"
        review.mkdir(parents=True)
        (review / "floor_plan.png").write_bytes(b"png")
        (server.DATA_DIR / "secret.txt").write_text("nope", encoding="utf-8")

    def test_artifact_inside_build_folder_resolves(self):
        path = server.artifact_path(self.build_id, "review/floor_plan.png")
        self.assertTrue(os.path.isfile(path))
        self.assertTrue(path.startswith(str(server.DATA_DIR / "artifacts" / self.build_id) + os.sep))

    def test_traversal_and_bad_names_are_refused(self):
        for filename in ["../../secret.txt", "review/../../secret.txt", "/etc/passwd", "", "review//x.png", "a\\b.png", "x;y.png"]:
            with self.subTest(filename=filename):
                with self.assertRaises(ValueError):
                    server.artifact_path(self.build_id, filename)

    def test_bad_build_ids_are_refused(self):
        for build_id in ["..", "../artifacts", "a/b", "", "x" * 65, "id with space"]:
            with self.subTest(build_id=build_id):
                with self.assertRaises(ValueError):
                    server.artifact_path(build_id, "preview.png")

    def test_symlink_escape_is_refused(self):
        link = server.DATA_DIR / "artifacts" / self.build_id / "leak.txt"
        os.symlink(server.DATA_DIR / "secret.txt", link)
        with self.assertRaises(ValueError):
            server.artifact_path(self.build_id, "leak.txt")

    def test_record_path_requires_known_kind_and_valid_id(self):
        path = server.record_path("previews", self.build_id)
        self.assertEqual(path.name, self.build_id + ".json")
        with self.assertRaises(ValueError):
            server.record_path("../jobs", self.build_id)
        with self.assertRaises(ValueError):
            server.record_path("builds", "../../secret")

    def test_record_round_trip(self):
        server.write_record("builds", self.build_id, {"status": "queued"})
        self.assertEqual(server.read_record("builds", self.build_id)["status"], "queued")

    def test_content_type_is_a_fixed_constant(self):
        self.assertEqual(server.artifact_content_type("room.glb"), "model/gltf-binary")
        self.assertEqual(server.artifact_content_type("preview.PNG"), "image/png")
        self.assertEqual(server.artifact_content_type("evil\r\nSet-Cookie: x"), server.DEFAULT_CONTENT_TYPE)


if __name__ == "__main__":
    unittest.main()
