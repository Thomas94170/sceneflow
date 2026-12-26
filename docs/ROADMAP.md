# SceneFlow — Roadmap Précise par Modules

| Phase | Période | Modules & Objectifs | Tickets |
| :--- | :--- | :--- | :--- |
| **Phase 1 : Socle, Auth & Studio 9:16** | **S1–S4** | DB Supabase + RLS, Auth & Playbooks, Landing Page Médaillon Multilingue, Library (Flux+PuLID, TTS multilingue, Consent Verification vidéo 5–15s / document signé), Studio Remotion `9:16` + skip lip-sync B-roll | `01`, `02`, `03`, `04`, `05`, `05b`, `06`, `07` |
| **Phase 2 : Wedge Performance (A/B + Rétention)** | **S5–S8** | A/B Hooks segmentés (`intro` A/B/C + FFmpeg concat), **Upload Vidéo & Médaillon Avatar PiP**, Analytics Rétention (YouTube OAuth + Vision screenshot) → règles `Director` | `08`, `08b`, `09` |
| **Phase 3 : Multi-Repurposing & Fact-Check** | **S9–S11** | Pack `16:9` + Carrousel `4:5` + Miniature, Fact-Checking (`Brave Search` + `pgvector` RAG) + calques citation | `10`, `11` |
| **Phase 4 : Collab Agence, Ingestion & Billing** | **S12–S15** | Review Frame.io-like + gate `approved`, Scheduler/Publish OAuth, Ingestion RSS/Notion/Slack/Webhooks (`Draft-first`), Stripe & Crédits | `12`, `13`, `14`, `15` |
| **Phase 5 : Branchement APIs Réelles & Prod** | **S16** | Remplacement des stubs par **Modal/RunPod**, **OpenRouter**, **ElevenLabs**, **HeyGen** (`2x` crédits) et **Cloudflare R2** réel | `16` |
| **Phase 5 : Connecteurs Production & Video Twin** | **S16** | **Ticket `04b` (Priorité immédiate) : Animated Video Avatar Twin** (Webcam + Upload, consentement parlé + 30s voix, clonage auto, lip-sync `LatentSync`/`SyncLabs` selon abo), **YouTube Analytics OAuth**, **OpenRouter Vision** & **Connecteurs Ingestion Production** | `04b`, `09b`, `09c`, `14b` |
| **Phase 6 : Studio Timeline v2 & Workspace v3** | **S17–S18** | Piste B-Roll multi-clips (`startSec`–`endSec`), recherche stock (**Pixabay / Unsplash**), sources timées, sous-titres `S/M/L/XL` déplaçables, compositing FFmpeg (`Modal /compose`), puis **Workspace 3 colonnes** (`Listen & Approve`, `Director` itératif, explorateur `Files` isolé, images B-Roll animées) | `17`, `18` |
| **Phase 7 : Funnel Verrouillé & Éditeur NLE Modulaire** | **S19–S20** | Parcours guidé bloquant (`Workspace → Brand Kit → Vidéo de base 1–10 templates → Avatar 1 min/existant → Éditeur NLE modulaire`), apparitions Avatar multilingues (`Médaillon PiP` ou `Focus Avatar cutaway`), Fact-Check optionnel, refonte modulaire de `edit/page.tsx` (remplace l'UI 3 colonnes du `18`), puis suite Review → Calendar/Export → Analytics | `23`, `24` (backlog) |

> **Règle d'exécution :** Aucun ticket n'est considéré terminé sans ses tests **Unitaires (Jest)**, **Intégration HTTP + DB bout-en-bout** (requêtes directes & tables adjacentes), et **E2E (Cypress)** quand une UI est touchée, avec CI verte.
