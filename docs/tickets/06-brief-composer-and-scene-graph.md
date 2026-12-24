# 06: Brief Composer & Director Scene Graph Compilation

**Module:** Studio, Remotion & Segmented Render
**Blocked by:** 04, 05
**Status:** done

**What to build:**
`/projects/new` — converts a text brief or URL into a validated `SceneGraph` JSON (`intro` 0–3s + `body`) using the `Director` prompt compiler (Playbook + Brand Kit + active `director_rules`).

**Acceptance criteria:**
- [x] `POST /api/projects` validates Zod `SceneGraphSchema`, saves `projects` (`status: draft`), and creates initial `project_variants` row.
- [x] Unit tests verify `Director` prompt compilation and `SceneGraphSchema` bounds.
- [x] Integration tests verify `projects` + `project_variants` DB creation and invalid payload `400` handling.
