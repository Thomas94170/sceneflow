# 16b: Modal Serverless Inference Service (`services/gpu-inference`)

**Module:** Production Infrastructure & Provider Switch
**Blocked by:** 16
**Status:** done

**What to build:**
Implement the Python Modal FastAPI service (`services/gpu-inference/modal_app.py`) matching `@sceneflow/provider-router` (`POST /tts`, `POST /lip-sync`, `POST /character-sheet`, `GET /health`) with Bearer token auth (`MODAL_API_TOKEN`) and Cloudflare R2 artifact upload (`boto3`).

**Acceptance criteria:**
- [x] `services/gpu-inference/modal_app.py` implements `/tts`, `/lip-sync`, `/character-sheet`, and `/health`.
- [x] Uploads generated `.wav`, `.mp4`, and `.png` outputs to Cloudflare R2 and returns signed/public URLs.
- [x] `services/gpu-inference/README.md` documents Modal CLI setup, secret creation (`sceneflow-gpu-secrets`), and `modal deploy`.
