"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readClientSession } from "@/lib/client-session";

interface UserFileItem {
  id: string;
  title: string;
  mediaType: "video" | "image" | "audio";
  fileUrl: string;
  fileSizeBytes: number;
  createdAt: string;
}

export default function LibraryFilesPage() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [files, setFiles] = useState<UserFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) {
      setLoading(false);
      return;
    }
    setUserId(session.userId);

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { workspaces?: Array<{ id: string }> } | null) => {
        const list = d?.workspaces ?? [];
        const activeId =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)?.id) ||
          list[0]?.id;
        if (!activeId) return;
        setWorkspaceId(activeId);

        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        return fetch(`/api/library/files?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((f: { files?: UserFileItem[] } | null) => {
            setFiles(f?.files ?? []);
          });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function uploadFile(file: File) {
    if (!workspaceId || !userId) {
      setFeedback({ type: "err", msg: "Sign in to upload personal files." });
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    let mediaType: "video" | "image" | "audio" = "video";
    let purpose: "video" | "photo" | "audio" = "video";
    if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
      mediaType = "image";
      purpose = "photo";
    } else if (["mp3", "wav", "m4a", "ogg"].includes(ext)) {
      mediaType = "audio";
      purpose = "audio";
    }

    setUploading(true);
    setFeedback(null);
    try {
      const presignRes = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          purpose,
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
          fileSizeBytes: file.size,
        }),
      });
      const presign = (await presignRes.json()) as {
        uploadUrl?: string;
        publicUrl?: string;
        mode?: string;
        error?: string;
      };
      if (!presignRes.ok || !presign.uploadUrl || !presign.publicUrl) {
        setFeedback({ type: "err", msg: presign.error ?? "Failed to prepare upload." });
        return;
      }

      const putRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!putRes.ok) {
        setFeedback({ type: "err", msg: "Upload transfer failed." });
        return;
      }

      const saveRes = await fetch("/api/library/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          title: file.name,
          mediaType,
          fileUrl: presign.publicUrl,
          fileSizeBytes: file.size,
        }),
      });
      const saved = (await saveRes.json()) as { file?: UserFileItem; error?: string };
      if (!saveRes.ok || !saved.file) {
        setFeedback({ type: "err", msg: saved.error ?? "Failed to save file record." });
        return;
      }

      setFiles((prev) => [saved.file!, ...prev]);
      setFeedback({ type: "ok", msg: `Uploaded "${file.name}" to your Library.` });
    } catch {
      setFeedback({ type: "err", msg: "Network error while uploading file." });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!workspaceId || !userId) return;
    const qs = new URLSearchParams({ workspaceId, userId, id });
    const res = await fetch(`/api/library/files?${qs.toString()}`, { method: "DELETE" });
    if (res.ok) {
      setFiles((prev) => prev.filter((f) => f.id !== id));
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "32px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gap: 22 }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>My Files</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              Your private workspace uploads (starts at 0). Upload personal videos, photos, or audio to Cloudflare R2.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/library?tab=templates" style={pillStyle}>Templates (15)</Link>
            <Link href="/sessions" style={pillStyle}>Projects</Link>
            <Link href="/library/avatars" style={pillStyle}>Avatars</Link>
            <Link href="/library/voices" style={pillStyle}>Voices</Link>
            <Link href="/library/files" style={activePillStyle}>My Files ({files.length})</Link>
            <Link href="/library/brand" style={pillStyle}>Brand Kit</Link>
          </div>
        </header>

        {/* Drag & Drop Personal Upload Zone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void uploadFile(dropped);
          }}
          style={{
            padding: 32,
            borderRadius: 16,
            border: dragOver ? "2px dashed #6366f1" : "1.5px dashed #3f3f46",
            background: dragOver ? "#181826" : "#121216",
            display: "grid",
            placeItems: "center",
            gap: 8,
            cursor: uploading ? "wait" : "pointer",
            textAlign: "center",
          }}
        >
          <input
            type="file"
            accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.ogg"
            disabled={uploading}
            style={{ display: "none" }}
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void uploadFile(selected);
            }}
          />
          <strong style={{ fontSize: 15 }}>
            {uploading ? "Uploading to your Library..." : "Drop a personal video, photo, or audio here — or click to browse"}
          </strong>
          <span style={{ fontSize: 12, color: "#a1a1aa" }}>
            MP4 / MOV / WEBM (up to 100 MB) · PNG / JPG / WEBP · MP3 / WAV / M4A
          </span>
        </label>

        {feedback && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: feedback.type === "err" ? "1px solid #7f1d1d" : "1px solid #065f46",
              background: feedback.type === "err" ? "#1f0909" : "#06281e",
              color: feedback.type === "err" ? "#fca5a5" : "#6ee7b7",
              fontSize: 13,
            }}
          >
            {feedback.msg}
          </div>
        )}

        {/* Uploaded Files Grid */}
        {loading ? (
          <p style={{ fontSize: 13, color: "#a1a1aa" }}>Loading your files...</p>
        ) : files.length === 0 ? (
          <div
            style={{
              padding: 36,
              borderRadius: 14,
              border: "1px dashed #27272a",
              textAlign: "center",
              color: "#71717a",
              fontSize: 13,
            }}
          >
            0 personal files uploaded yet.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
            {files.map((item) => (
              <article
                key={item.id}
                style={{
                  borderRadius: 12,
                  border: "1px solid #27272a",
                  background: "#121216",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#18181b" }}>
                  {item.mediaType === "image" ? (
                    <img
                      src={item.fileUrl}
                      alt={item.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : item.mediaType === "audio" ? (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 12,
                      }}
                    >
                      <audio controls src={item.fileUrl} style={{ width: "100%" }} />
                    </div>
                  ) : (
                    <video
                      src={item.fileUrl}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                      onMouseLeave={(e) => e.currentTarget.pause()}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  )}
                  <span
                    style={{
                      position: "absolute",
                      top: 8,
                      left: 8,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "rgba(9, 9, 11, 0.8)",
                      fontSize: 10,
                      fontWeight: 700,
                      color: "#fafafa",
                      textTransform: "capitalize",
                    }}
                  >
                    Uploaded · {item.mediaType}
                  </span>
                </div>

                <div style={{ padding: 12, display: "grid", gap: 8 }}>
                  <strong
                    style={{
                      fontSize: 13,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.title}
                  </strong>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      style={{
                        padding: "5px 10px",
                        borderRadius: 999,
                        border: "1px solid #27272a",
                        background: "transparent",
                        color: "#a1a1aa",
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      Delete
                    </button>
                    {item.mediaType === "video" && (
                      <Link
                        href={`/dashboard?video=${encodeURIComponent(item.fileUrl)}`}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 999,
                          background: "#fafafa",
                          color: "#09090b",
                          fontSize: 11,
                          fontWeight: 700,
                          textDecoration: "none",
                        }}
                      >
                        Use in Video →
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: "7px 13px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#a1a1aa",
  fontSize: 12,
  fontWeight: 600,
  textDecoration: "none",
};

const activePillStyle: React.CSSProperties = {
  ...pillStyle,
  background: "#fafafa",
  color: "#09090b",
};
