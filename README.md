# SceneFlow

**AI Video Studio That Learns** — Turn one brief into high-retention videos in any language.

## Architecture
- `apps/web`: Next.js App Router (Clean Light Marketing + Dark-First Studio)
- `apps/workers`: Trigger.dev async render, RSS/webhook & analytics pipelines
- `packages/timeline-schema`: Zod Scene Graph (`intro`/`body`, multilingual + RTL, citations)
- `packages/provider-router`: Open-Source (`Modal`/`RunPod`) → Premium APIs (`ElevenLabs`, `HeyGen`)
- `packages/director`: Dynamic prompt compiler with learned retention rules
- `packages/remotion-templates`: `9:16`, `16:9`, `4:5` carousel & thumbnails
- `packages/db`: Supabase Postgres + `pgvector` schema & types
- `services/gpu-inference`: Python serverless GPU workers (`Flux+PuLID`, `EchoMimic/Hallo2`, `Fish Speech/CosyVoice2/Kokoro`, `WhisperX`)

## Quickstart
```bash
pnpm install
pnpm dev
pnpm test       # Jest unit & integration tests
pnpm test:e2e   # Cypress E2E tests
```
