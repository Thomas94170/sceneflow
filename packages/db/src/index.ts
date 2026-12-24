export type ProjectStatus = "draft" | "in_review" | "approved" | "published";
export type SourceTrigger = "manual" | "rss" | "notion" | "slack" | "webhook";
export type WorkspaceRole = "admin" | "creator" | "reviewer" | "client";

export interface WorkspaceRecord {
  id: string;
  name: string;
  playbookType: "creator" | "agency" | "newsroom" | "business";
  creditBalance: number;
  autoRenderMonthlyCap: number;
  c2paEnabled: boolean;
}
