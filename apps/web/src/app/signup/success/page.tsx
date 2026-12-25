"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function SignupSuccessPage() {
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("Verifying your Stripe payment...");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const sessionId = sp.get("session_id");
    if (!sessionId) {
      setStatus("error");
      setMessage("Missing Stripe session_id.");
      return;
    }

    fetch("/api/billing/register-confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          userId?: string;
          workspaceId?: string;
          planTier?: string;
          creditBalance?: number;
          error?: string;
        };
        if (!res.ok || !data.workspaceId || !data.userId) {
          setStatus("error");
          setMessage(data.error ?? "Payment verification failed. Account was not created.");
          return;
        }
        localStorage.setItem(
          "sceneflow_workspace_selection",
          JSON.stringify({
            workspaceId: data.workspaceId,
            userId: data.userId,
            workspaceName: `${data.planTier?.toUpperCase() ?? "STARTER"} Studio`,
            creditBalance: data.creditBalance ?? 20,
          }),
        );
        setStatus("ok");
        setMessage(`Subscription active (${data.planTier} · ${data.creditBalance} credits)! Redirecting to Studio...`);
        setTimeout(() => router.push("/dashboard"), 1200);
      })
      .catch(() => {
        setStatus("error");
        setMessage("Network error verifying Stripe payment.");
      });
  }, [router]);

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", display: "grid", placeItems: "center", padding: 24 }}>
      <div style={{ maxWidth: 420, width: "100%", background: "#111115", border: "1px solid #27272a", borderRadius: 14, padding: 28, textAlign: "center", display: "grid", gap: 12 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
          {status === "loading" ? "Confirming Payment..." : status === "ok" ? "Welcome to SceneFlow!" : "Payment Not Completed"}
        </h1>
        <p style={{ fontSize: 14, color: status === "error" ? "#fda4af" : "#34d399", margin: 0 }}>{message}</p>
        {status === "error" && (
          <Link href="/signup" style={{ color: "#818cf8", fontSize: 14, fontWeight: 600 }}>
            ← Back to Sign Up
          </Link>
        )}
      </div>
    </div>
  );
}
