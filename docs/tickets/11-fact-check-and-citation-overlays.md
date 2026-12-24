# 11: Automated Fact-Checking (Brave Search + RAG) & Citation Overlays

**Module:** Multi-Repurposing, Fact-Check & Collab
**Blocked by:** 06
**Status:** ready-for-agent

**What to build:**
Fact-checking pipeline extracting claims from the script, verifying against uploaded PDFs/URLs (`pgvector`) + `Brave Search API`, flagging unverified claims, and rendering toggleable `Source: ...` overlays on the Remotion timeline.

**Acceptance criteria:**
- [ ] `POST /api/projects/[id]/fact-check` populates `claims_citations` and updates `projects.scene_graph_json` citation overlays.
- [ ] `PATCH /api/projects/[id]/citations/[cid]` toggles `overlay_enabled` cleanly in both `claims_citations` and `scene_graph_json`.
- [ ] Integration tests verify DB consistency across `claims_citations` and `projects`.
