"use client";

import { useRef, useState } from "react";

interface MediaDropzoneProps {
  workspaceId: string;
  userId: string;
  purpose: "photo" | "audio" | "consent";
  accept: string;
  label: string;
  hint: string;
  value: string;
  onUploaded: (publicUrl: string) => void;
  required?: boolean;
}

export function MediaDropzone({
  workspaceId,
  userId,
  purpose,
  accept,
  label,
  hint,
  value,
  onUploaded,
  required,
}: MediaDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function uploadFile(file: File) {
    if (!workspaceId || !userId) {
      setError("Sélectionne ou crée un workspace d'abord.");
      return;
    }
    setError(null);
    setUploading(true);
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
      const presignData = (await presignRes.json()) as {
        uploadUrl?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignData.uploadUrl || !presignData.publicUrl) {
        setError(presignData.error ?? "Upload impossible");
        return;
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!putRes.ok) {
        setError("Erreur lors de l'envoi du fichier.");
        return;
      }

      setFileName(file.name);
      onUploaded(presignData.publicUrl);
    } catch {
      setError("Erreur réseau pendant l'upload.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: "#d4d4d8" }}>
        {label} {required ? "*" : "(optionnel)"}
      </label>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void uploadFile(file);
        }}
        style={{
          border: dragging ? "1.5px dashed #6366f1" : "1.5px dashed #3f3f46",
          background: dragging ? "#1e1b4b" : "#18181b",
          borderRadius: 10,
          padding: "14px 16px",
          cursor: "pointer",
          textAlign: "center",
          fontSize: 13,
          color: "#a1a1aa",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadFile(file);
          }}
        />
        {uploading ? (
          <span style={{ color: "#818cf8", fontWeight: 600 }}>Upload en cours...</span>
        ) : value ? (
          <span style={{ color: "#10b981", fontWeight: 600 }}>
            ✓ {fileName ?? "Fichier chargé"} (cliquer ou glisser pour remplacer)
          </span>
        ) : (
          <span>Glisser-déposer ici ou cliquer pour choisir ({hint})</span>
        )}
      </div>
      {error && <span style={{ fontSize: 12, color: "#fb7185" }}>{error}</span>}
    </div>
  );
}
