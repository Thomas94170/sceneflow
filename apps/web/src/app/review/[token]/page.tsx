"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import type { SceneGraph } from "@sceneflow/timeline-schema";

interface ReviewProject {
  id: string;
  title: string;
  status: string;
  sceneGraphJson: SceneGraph;
}

interface ReviewComment {
  id: string;
  authorName: string;
  timecodeMs: number;
  layerTarget: string | null;
  body: string;
  resolved: boolean;
}

export default function ExternalReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [project, setProject] = useState<ReviewProject | null>(null);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [authorName, setAuthorName] = useState("");
  const [timecodeSec, setTimecodeSec] = useState(3);
  const [layerTarget, setLayerTarget] = useState("captions");
  const [commentBody, setCommentBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "warn"; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    fetch(`/api/review/${encodeURIComponent(token)}/comments`)
      .then(async (res) => {
        const data = (await res.json()) as {
          project?: ReviewProject;
          comments?: ReviewComment[];
          error?: string;
        };
        if (!res.ok || !data.project) {
          setError(data.error ?? "Invalid or expired review link");
          return;
        }
        setProject(data.project);
        setComments(data.comments ?? []);
      })
      .catch(() => setError("Network error loading review"));
  }, [token]);

  async function onSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName,
          timecodeMs: Math.round(timecodeSec * 1000),
          layerTarget,
          body: commentBody,
          idempotencyKey: `ui-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        comment?: ReviewComment;
        projectStatus?: string;
        error?: string;
      };
      if (!res.ok || !data.comment) {
        setError(data.error ?? "Failed to post comment");
        return;
      }
      setComments((prev) => [...prev, data.comment!]);
      if (data.projectStatus && project) {
        setProject({ ...project, status: data.projectStatus });
      }
      setCommentBody("");
      setStatusMsg({ type: "ok", text: "Timecode comment pinned." });
    } catch {
      setError("Network error submitting comment.");
    } finally {
      setSubmitting(false);
    }
  }

  async function onApprovalAction(action: "approve" | "revoke") {
    if (!project || approving) return;
    setApproving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewToken: token,
          action,
          idempotencyKey: `${action}-${project.id}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as { project?: ReviewProject; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? "Approval update failed");
        return;
      }
      setProject(data.project);
      setStatusMsg(
        action === "revoke"
          ? { type: "warn", text: "Approval cancelled — project returned to review." }
          : { type: "ok", text: "Project approved! Publishing gate unlocked." },
      );
    } catch {
      setError("Network error updating approval.");
    } finally {
      setApproving(false);
    }
  }

  const videoUrl = project?.sceneGraphJson?.segments?.find((s) => s.brollMediaUrl)?.brollMediaUrl ?? null;

  const activeSegment = useMemo(() => {
    const segs = project?.sceneGraphJson?.segments ?? [];
    if (segs.length === 0) return null;
    return segs.find((s) => currentTimeMs >= s.startMs && currentTimeMs < s.endMs) ?? segs[0];
  }, [project, currentTimeMs]);

  const activeCitations = useMemo(() => {
    if (!activeSegment?.citations) return [];
    return activeSegment.citations.filter(
      (c) => c.enabled && currentTimeMs >= c.startMs && currentTimeMs <= c.endMs,
    );
  }, [activeSegment, currentTimeMs]);

  return (
    <div style={{ minHeight: "100vh", background: "#fafafa", color: "#09090b", padding: 32 }}>
      <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: 24 }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>
              Client Review — {project?.title ?? "Loading..."}
            </h1>
            <p style={{ fontSize: 13, color: "#52525b", marginTop: 4 }}>
              Status: <strong data-testid="review-project-status">{project?.status ?? "..."}</strong>
            </p>
          </div>
          {project && (
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <button
                type="button"
                disabled={approving || project.status === "approved" || project.status === "published"}
                data-testid="approve-video-btn"
                onClick={() => void onApprovalAction("approve")}
                style={{
                  background: project.status === "approved" ? "#10b981" : "#09090b",
                  color: "#ffffff",
                  padding: "10px 18px",
                  borderRadius: 8,
                  fontWeight: 700,
                  border: "none",
                  cursor: approving ? "not-allowed" : "pointer",
                }}
              >
                {project.status === "approved"
                  ? "Approved ✓"
                  : approving
                    ? "Updating..."
                    : "Approve Video"}
              </button>
              {project.status === "approved" && (
                <button
                  type="button"
                  disabled={approving}
                  data-testid="revoke-approval-btn"
                  onClick={() => void onApprovalAction("revoke")}
                  style={{
                    background: "#ffffff",
                    color: "#be123c",
                    padding: "10px 14px",
                    borderRadius: 8,
                    fontWeight: 600,
                    border: "1px solid #fecdd3",
                    cursor: approving ? "not-allowed" : "pointer",
                  }}
                >
                  Cancel Approval
                </button>
              )}
            </div>
          )}
        </header>

        {error && (
          <div style={{ padding: 12, borderRadius: 8, background: "#ffe4e6", color: "#be123c", fontSize: 13 }}>
            {error}
          </div>
        )}
        {statusMsg && (
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: statusMsg.type === "warn" ? "#ffe4e6" : "#d1fae5",
              color: statusMsg.type === "warn" ? "#be123c" : "#065f46",
              fontSize: 13,
            }}
          >
            {statusMsg.text}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 24 }}>
          <section style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 12, padding: 20, display: "grid", gap: 12, alignContent: "start" }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Video Preview</div>
            {videoUrl ? (
              <div style={{ position: "relative", borderRadius: 8, overflow: "hidden", background: "#09090b" }}>
                <video
                  ref={videoRef}
                  src={videoUrl}
                  controls
                  onTimeUpdate={(e) => setCurrentTimeMs(Math.round(e.currentTarget.currentTime * 1000))}
                  style={{ width: "100%", display: "block", background: "#09090b" }}
                />
                {activeCitations.slice(0, 1).map((c) => (
                  <div
                    key={c.id}
                    data-testid="review-citation-overlay"
                    style={{
                      position: "absolute",
                      top: 12,
                      left: 12,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "4px 8px",
                      borderRadius: 6,
                      background: c.verified ? "rgba(16, 185, 129, 0.9)" : "rgba(251, 191, 36, 0.9)",
                      color: "#09090b",
                      pointerEvents: "none",
                    }}
                  >
                    {c.verified ? `Source: ${c.sourceTitle}` : `⚠️ ${c.sourceTitle}`}
                  </div>
                ))}
                {activeSegment && (
                  <div
                    dir={project?.sceneGraphJson?.rtl ? "rtl" : "ltr"}
                    data-testid="review-caption-overlay"
                    style={{
                      position: "absolute",
                      bottom: 48,
                      left: 16,
                      right: 16,
                      textAlign: "center",
                      background: "rgba(9, 9, 11, 0.78)",
                      color: "#fafafa",
                      padding: "6px 10px",
                      borderRadius: 6,
                      fontSize: 13,
                      fontWeight: 600,
                      pointerEvents: "none",
                    }}
                  >
                    {activeSegment.scriptText}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ padding: 24, borderRadius: 8, background: "#18181b", color: "#fafafa", textAlign: "center" }}>
                {project?.sceneGraphJson?.segments?.map((s) => (
                  <p key={s.id} style={{ fontSize: 13, margin: "6px 0" }}>
                    <strong>[{s.role.toUpperCase()} {s.startMs / 1000}s]</strong> {s.scriptText}
                  </p>
                ))}
              </div>
            )}
          </section>

          <section style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <form
              onSubmit={onSubmitComment}
              style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 12, padding: 20, display: "grid", gap: 10 }}
            >
              <strong style={{ fontSize: 14 }}>Pin Timecode Comment</strong>
              <input
                placeholder="Your name (e.g. Sarah Client)"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                required
                data-testid="review-author-input"
                style={{ padding: 10, borderRadius: 8, border: "1px solid #d4d4d8" }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={{ fontSize: 12, color: "#52525b" }}>
                  Timecode (sec)
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={timecodeSec}
                    onChange={(e) => setTimecodeSec(Number(e.target.value) || 0)}
                    data-testid="review-timecode-input"
                    style={{ width: "100%", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #d4d4d8" }}
                  />
                </label>
                <label style={{ fontSize: 12, color: "#52525b" }}>
                  Layer Target
                  <select
                    value={layerTarget}
                    onChange={(e) => setLayerTarget(e.target.value)}
                    style={{ width: "100%", marginTop: 4, padding: 8, borderRadius: 8, border: "1px solid #d4d4d8" }}
                  >
                    <option value="captions">Captions</option>
                    <option value="avatar">Avatar</option>
                    <option value="broll">B-Roll</option>
                    <option value="citation">Citation</option>
                  </select>
                </label>
              </div>
              <textarea
                placeholder="Leave feedback pinned to this timecode..."
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                required
                rows={3}
                data-testid="review-body-input"
                style={{ padding: 10, borderRadius: 8, border: "1px solid #d4d4d8" }}
              />
              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-review-comment-btn"
                style={{
                  background: "#6366f1",
                  color: "#ffffff",
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontWeight: 600,
                  border: "none",
                  cursor: submitting ? "not-allowed" : "pointer",
                }}
              >
                {submitting ? "Posting..." : "Post Timecode Comment"}
              </button>
            </form>

            <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 12, padding: 20, display: "grid", gap: 8 }}>
              <strong style={{ fontSize: 14 }}>Comments ({comments.length})</strong>
              {comments.map((c) => (
                <div
                  key={c.id}
                  data-testid="review-comment-item"
                  onClick={() => {
                    const sec = c.timecodeMs / 1000;
                    setTimecodeSec(sec);
                    setCurrentTimeMs(c.timecodeMs);
                    if (videoRef.current) videoRef.current.currentTime = sec;
                  }}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: "#f4f4f5",
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>
                    {c.authorName} · <span style={{ color: "#6366f1" }}>{(c.timecodeMs / 1000).toFixed(1)}s</span>
                    {c.layerTarget ? ` · [${c.layerTarget}]` : ""}
                  </div>
                  <div style={{ marginTop: 4 }}>{c.body}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
