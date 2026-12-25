import type { Metadata } from "next";
import { AppShellGate } from "@/components/AppShellGate";
import "./globals.css";

export const metadata: Metadata = {
  title: "SceneFlow — AI Video Studio That Learns",
  description:
    "Turn one brief into high-retention videos in any language. A/B test your first 3 seconds, cite every source, and optimize with your retention curve.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AppShellGate>{children}</AppShellGate>
      </body>
    </html>
  );
}
