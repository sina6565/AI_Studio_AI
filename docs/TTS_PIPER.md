# Persian text-to-speech with Piper (free, self-hosted)

SINA speaks Persian with [Piper](https://github.com/OHF-Voice/piper1-gpl)
(`piper-tts` 1.9.0) and voices from
[rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). No paid API,
no key, runs inside the Render free container.

## How it is wired

| Piece | Where |
| --- | --- |
| Provider | `backend/src/providers/piper/PiperTTSProvider.ts` (`name: "piper"`, capability `text_to_speech`) |
| Voice catalog + licenses | `backend/src/providers/piper/voices.ts` |
| Language routing | `backend/src/providers/SpeechProviderPool.ts`: Persian (`language: "fa"` or mostly Persian-script text) → Piper; other languages → `TTS_PROVIDER_FALLBACK_ORDER` (Cloudflare Deepgram Aura en/es, opt-in via `CLOUDFLARE_AI_TTS_ENABLED=true`) |
| Registry | `ProviderRegistry` registers Piper when the `piper` executable answers `--version`; `PIPER_ENABLED=false` opts out. TTS jobs (`POST /api/v1/generate/speech`) route through the Speech Pool. |
| Direct API | `GET /api/v1/tts/voices` (public), `POST /api/v1/tts/synthesize` (auth) |
| Image | `deploy/full/Dockerfile` (and `deploy/snapdeploy/engine.Dockerfile`) installs `piper-tts` in `/opt/piper` (venv) + `lame`, and bakes the default voice into `/app/piper-voices` |
| CI | `Piper Persian TTS (real binary)` job (real synthesis, WAV + MP3, uploads `piper-persian-samples`), plus a Docker step that calls the API inside the production image |

### API

```http
GET /api/v1/tts/voices
→ { success, data: { piperAvailable, voices: [{ id, name, language, enabled, default, downloaded, license: { dataset, class, note, datasetUrl } }] } }

POST /api/v1/tts/synthesize           Authorization: Bearer <jwt>
{ "text": "سلام دنیا", "voice": "fa_IR-amir-medium", "format": "wav" | "mp3", "speed": 1.0, "language": "fa" }
→ 200 audio/wav or audio/mpeg bytes
  headers: X-TTS-Provider, X-TTS-Voice, X-TTS-Language, X-TTS-Latency-Ms
  (?response=json or Accept: application/json → { data: { url: "data:audio/...;base64,..." } })
```

Limits: `PIPER_MAX_CHARS` (default 1000) characters per request,
`TTS_RATE_LIMIT_PER_MINUTE` (default 10) per IP, `speed` 0.5–2.

## Memory and speed on Render free (512 MB, 0.1 CPU)

* One synthesis at a time (in-process queue). Each request starts a short-lived
  `piper` process that loads **one medium voice**, writes WAV to stdout and
  exits, so nothing stays resident between requests.
* Measured peak RSS of that process: **~190 MB** (onnxruntime + 63 MB voice).
  With the Node backend (~120–150 MB) the container stays under 512 MB.
* Measured on a 2-vCPU machine: ~1.2–1.6 s for a ~6 s Persian sentence
  (including model load). Render free has 0.1 CPU, so expect roughly **10–20 s
  per sentence** there (not yet measured on Render). Keep sentences short; a
  paid instance or a worker box removes this limit.
* The default voice is baked into the image. Other allowed voices download on
  first use (63 MB, pinned revision, SHA-256 verified) into `PIPER_VOICES_DIR`,
  which is ephemeral on Render free (re-downloaded after a restart).

## Licensing

**Not legal advice.** Reviewed 2026-12-09 against each voice's `MODEL_CARD` at
piper-voices revision `7e394cbe8861b97c4b4bccbae60f2ce57dcd916f` and Piper's
[COMMERCIAL_USE.md](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/COMMERCIAL_USE.md).

### Engine: piper-tts (GPL-3.0-or-later)

* `piper-tts` 1.9.0 (and the espeak-ng data it bundles) is **GPL-3.0-or-later**.
* SINA's backend **never links or imports** it. It runs the unmodified `piper`
  executable as a separate process and exchanges only text (stdin) and WAV
  bytes (stdout). That is "aggregation" of separate programs, so SINA's own code
  is not a derivative work and keeps its own license.
* Running it as a hosted service (Render) is not "distribution" under GPL-3.0
  (it is not the AGPL). **If the Docker image itself is ever distributed**, ship
  the GPL text (it is in `/opt/piper/lib/python*/site-packages/piper_tts-1.9.0.dist-info/licenses/`)
  and point to the corresponding source:
  https://github.com/OHF-Voice/piper1-gpl/tree/v1.9.0 /
  https://pypi.org/project/piper-tts/1.9.0/.
* `onnxruntime` is MIT. `lame` (MP3 encoder, also a separate process) is LGPL-2.0.
* The old `rhasspy/piper` (MIT) is archived and cannot load the newer Persian
  voices (amir needs Piper ≥ 1.5), so it was not used.

### Voices

| Voice | Model card license | Training chain | Commercial use | Served |
| --- | --- | --- | --- | --- |
| `fa_IR-amir-medium` | CC0 (Datacula) | fine-tuned from `nl_BE-rdh` (CC0) | **Allowed by card and chain** — see caveat | **Yes, default** |
| `fa_IR-ganji-medium` | CC0 | from the earlier amir → lessac (non-commercial) | No | Only with `PIPER_ALLOW_NONCOMMERCIAL_VOICES=true` |
| `fa_IR-ganji_adabi-medium` | CC0 | ganji → earlier amir → lessac | No | Only with `PIPER_ALLOW_NONCOMMERCIAL_VOICES=true` |
| `fa_IR-reza_ibrahim-medium` | CC0 | card: "Finetuned from U.S. English lessac voice" | No | Only with `PIPER_ALLOW_NONCOMMERCIAL_VOICES=true` |
| `fa_IR-gyro-medium` | "See URL" (none stated) | from "Persian TTS Male vits" (dataset license undocumented) | Unknown | **Never** |
| `fa_IR-magnoliasis-medium` | None ("No one has granted any rights") | from hifi_tts_92 | No | **Never** |

**Caveat on amir.** Its card says CC0 and its whole chain is CC0, which is why it
is enabled. Piper's maintainers still leave it off their commercial-use list:
the recordings are Amir Sooakhsh's voice from the Rokh podcast and the dataset
does not document that the speaker or podcast agreed to the release (Datacula
also labels the same dataset Apache-2.0 on Hugging Face). **No Persian Piper voice
is on Piper's own commercial-use list.** Before charging money for audio made
with amir, the owner should accept that risk or get written permission from
Datacula / the speaker. To switch Persian TTS off entirely: `PIPER_ENABLED=false`.

`PIPER_ALLOW_NONCOMMERCIAL_VOICES=true` is for internal testing only, never for
the public product. Ship each voice's `MODEL_CARD` with any redistributed copy.

## Configuration

| Env | Default | Meaning |
| --- | --- | --- |
| `PIPER_ENABLED` | on (when binary exists) | `false` disables Piper |
| `PIPER_BIN` | `piper` | executable path |
| `PIPER_VOICES_DIR` | `/app/piper-voices` (image) | voice cache |
| `PIPER_DEFAULT_VOICE` | `fa_IR-amir-medium` | must be an allowed voice |
| `PIPER_ALLOWED_VOICES` | all commercially cleared | comma list to narrow |
| `PIPER_ALLOW_NONCOMMERCIAL_VOICES` | `false` | also serve the lessac-chain voices |
| `PIPER_MAX_CHARS` | `1000` | per request |
| `PIPER_TIMEOUT_MS` | `120000` | per synthesis |
| `PIPER_LAME_BIN` | `lame` | MP3 encoder |
| `TTS_RATE_LIMIT_PER_MINUTE` | `10` | `/tts/synthesize` per IP |
| `TTS_PROVIDER_ORDER_FA` / `TTS_PROVIDER_FALLBACK_ORDER` | `piper` / `cloudflare-workers-ai,agnes,piper` | Speech Pool order |
| `HF_TOKEN` | unset | optional; public voices need none (note: it also enables the Hugging Face text route) |

Local dev: `python3 -m pip install piper-tts==1.9.0` and make sure `piper` is on `PATH`.
