# 16: Real AI & Storage Providers (Modal/RunPod, ElevenLabs, HeyGen, OpenRouter & R2)

**Module:** Production Infrastructure & Provider Switch
**Blocked by:** 04, 07, 15
**Status:** ready-for-agent

**What to build:**
Replace the local/in-memory stubs in `@sceneflow/provider-router`, `@sceneflow/director`, and `apps/web/src/lib/storage.ts` with real HTTP/SDK adapters for:
- **Modal / RunPod Serverless** (`services/gpu-inference` Python endpoints for `Flux.1 + PuLID`, `EchoMimic/Hallo2`, `Fish Speech / CosyVoice2 / Kokoro`, `WhisperX`)
- **OpenRouter** (`Director` script compilation, claim extraction, Vision screenshot retention parsing)
- **ElevenLabs API** (`tier: "premium"`, `1 credit/min` on Growth & Agency)
- **HeyGen API (Avatar III)** (`tier: "premium"`, `2 credits/min` on Growth & Agency; disabled on Starter)
- **Cloudflare R2** (`S3Client` upload, presigned URLs, and `StorageCleaner.deleteObject` cleanup)

**Acceptance criteria:**
- [ ] All adapters implement strict timeouts, `withBoundedRetry` (`maxAttempts = 3` on transient `429`/`5xx`/timeout only, `0` retries on `4xx`), and step-level checkpoint compatibility.
- [ ] `ProviderRouter` enforces plan gating (`Starter` = open-source only; `Growth`/`Agency` = ElevenLabs + HeyGen with `2x` credit multiplier; `Agency` = optional BYOK keys).
- [ ] Rate limiting (`429`) and `idempotencyKey` enforced on all provider-calling endpoints.
- [ ] Unit/integration tests with mocked HTTP transport verify retry bounds, `4xx` non-retry, R2 cleanup on failure, and `2x` HeyGen credit deduction.
