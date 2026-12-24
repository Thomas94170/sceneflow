"use client";

import { useState } from "react";

interface VideoUploadInputProps {
  workspaceId: string;
  userId: string;
  currentUrl?: string;
  onUploaded: (publicUrl: string) => void;
  onClear?: () => void;
  label?: string;
}

const MAX_BYTES = 100 * 1024 * 1024;

export function VideoUploadInput({
  workspaceId,
  userId,
  currentUrl,
  onUploaded,
  onClear,
  label = "Upload Background Video (.mp4, .mov, .webm · max 100 MB / 3 min)",
}: VideoUploadInputProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || uploading) return;
    setError(null);

    if (file.size > MAX_BYTES) {
      setError("File exceeds 100 MB limit.");
      return;
    }

    setUploading(true);
    try {
      const presignRes = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          fileName: file.name,
          contentType: file.type || "video/mp4",
          fileSizeBytes: file.size,
        }),
      });
      const presignData = (await presignRes.json()) as {
        uploadUrl?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignData.uploadUrl || !presignData.publicUrl) {
        setError(presignData.error ?? "Failed to get upload URL");
        return;
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
      });
      if (!putRes.ok) {
        setError("Video upload failed");
        return;
      }

      onUploaded(presignData.publicUrl);
    } catch {
      setError("Network error during video upload.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={{ fontSize: 12, color: "#d4d4d8", fontWeight: 600 }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <input
          type="file"
          accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
          disabled={uploading || !workspaceId}
          onChange={onFileChange}
          style={{ fontSize: 12, color: "#a1a1aa" }}
        />
        {uploading && <span style={{ fontSize: 12, color: "#818cf8" }}>Uploading...</span>}
        {currentUrl && onClear && (
          <button
            type="button"
            onClick={onClear}
            style={{
              fontSize: 11,
              padding: "3px 8px",
              borderRadius: 6,
              border: "1px solid #3f3f46",
              background: "#18181b",
              color: "#fda4af",
              cursor: "pointer",
            }}
          >
            Remove video
          </button>
        )}
      </div>
      {currentUrl && (
        <div style={{ fontSize: 11, color: "#34d399", wordBreak: "break-all" }}>
          Attached: {currentUrl}
        </div>
      )}
      {error && <div style={{ fontSize: 12, color: "#f43f5e" }}>{error}</div>}
    </div>
  );
}
