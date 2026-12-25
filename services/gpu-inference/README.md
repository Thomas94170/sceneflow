# SceneFlow GPU Inference Service (Modal / RunPod Serverless)

Zero-fixed-cost serverless workers for open-weight models matching `@sceneflow/provider-router`:
- `POST /tts` — Multilingual TTS (`en`, `fr`, `zh`, `es`, `ar`) → `.wav` uploaded to R2
- `POST /lip-sync` — Avatar portrait + audio → `.mp4` uploaded to R2
- `POST /character-sheet` — Character portrait generation → `.png` uploaded to R2

## Deploy to Modal ($30/mo free credits)

1. Install & authenticate Modal CLI:
   ```bash
   pip install modal
   modal setup
   ```
2. Create the Modal secret `sceneflow-gpu-secrets` with your R2 keys and a bearer token you choose for `MODAL_API_TOKEN`:
   ```bash
   modal secret create sceneflow-gpu-secrets \
     R2_ACCOUNT_ID=your_r2_account_id \
     R2_ACCESS_KEY_ID=your_r2_access_key \
     R2_SECRET_ACCESS_KEY=your_r2_secret_key \
     R2_BUCKET_NAME=sceneflow-media \
     MODAL_API_TOKEN=your_chosen_secret_token
   ```
3. Deploy:
   ```bash
   modal deploy services/gpu-inference/modal_app.py
   ```
4. Copy the printed `fastapi_app` URL into `.env` as `MODAL_ENDPOINT_URL=...` and set `MODAL_API_TOKEN=...`.
