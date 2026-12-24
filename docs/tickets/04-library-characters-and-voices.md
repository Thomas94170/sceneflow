# 04: Library Characters (Flux+PuLID) & Multilingual Voices

**Module:** Library & Provider Router
**Blocked by:** 02
**Status:** ready-for-agent

**What to build:**
`/library/characters` CRUD + serverless GPU adapters (`Flux.1 + PuLID` character sheet generation and `Kokoro / Fish Speech / CosyVoice2` voice preview) behind `ProviderRouter`.

**Acceptance criteria:**
- [ ] `POST /api/library/characters` & `DELETE /api/library/characters/[id]` persist and clean up `library_characters` + R2 assets.
- [ ] Unit tests on `ProviderRouter` tier switching (`open_source` vs `premium`).
- [ ] Integration tests verify HTTP CRUD + DB state + rejection of unauthorized workspace access.
