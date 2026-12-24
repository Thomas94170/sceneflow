# SceneFlow — Roadmap Précise par Modules

| Phase | Période | Modules & Objectifs | Tickets |
| :--- | :--- | :--- | :--- |
| **Phase 1 : Socle, Auth & Studio 9:16** | **S1–S4** | DB Supabase + RLS, Auth & Playbooks, Landing Page Médaillon Multilingue, Library (Flux+PuLID, TTS multilingue, Consent Verification vidéo 5–15s / document signé), Studio Remotion `9:16` + skip lip-sync B-roll | `01`, `02`, `03`, `04`, `05`, `05b`, `06`, `07` |
| **Phase 2 : Wedge Performance (A/B + Rétention)** | **S5–S8** | A/B Hooks segmentés (`intro` A/B/C + FFmpeg concat), **Upload Vidéo & Médaillon Avatar PiP**, Analytics Rétention (YouTube OAuth + Vision screenshot) → règles `Director` | `08`, `08b`, `09` |
| **Phase 3 : Multi-Repurposing & Fact-Check** | **S9–S11** | Pack `16:9` + Carrousel `4:5` + Miniature, Fact-Checking (`Brave Search` + `pgvector` RAG) + calques citation | `10`, `11` |
| **Phase 4 : Collab Agence, Ingestion & Billing** | **S12–S15** | Review Frame.io-like + gate `approved`, Scheduler/Publish OAuth, Ingestion RSS/Notion/Slack/Webhooks (`Draft-first`), Stripe & Crédits | `12`, `13`, `14`, `15` |
| **Phase 5 : Branchement APIs Réelles & Prod** | **S16** | Remplacement des stubs par **Modal/RunPod**, **OpenRouter**, **ElevenLabs**, **HeyGen** (`2x` crédits) et **Cloudflare R2** réel | `16` |
| **Phase 5 : Connecteurs Production (OAuth & Vision)** | **S16** | **YouTube Analytics OAuth** (`workspace_integrations` AES-256-GCM + cron J+1/J+3/J+7 + wizard Google Cloud), **OpenRouter Vision** (screenshots TikTok/IG réels + validation éditable) & **Connecteurs Ingestion Production** (RSS cron poller, Notion OAuth, Slack `/sceneflow` + signature, Webhook Secret UI) | `09b`, `09c`, `14b` |

> **Règle d'exécution :** Aucun ticket n'est considéré terminé sans ses tests **Unitaires (Jest)**, **Intégration HTTP + DB bout-en-bout** (requêtes directes & tables adjacentes), et **E2E (Cypress)** quand une UI est touchée, avec CI verte.
