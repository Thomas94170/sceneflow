import { NextResponse } from "next/server";
import {
  countAutoIngestedProjectsInWorkspace,
  getWorkspaceById,
  isWorkspaceMember,
  listProjectsByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import {
  ingestExternalTrigger,
  pollExternalFeedWithCheckpointing,
  verifyWebhookSignature,
  type FeedItem,
} from "./ingestion-service";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

interface IngestionDeps {
  db?: DrizzleDb;
  webhookSecret?: string;
  itemsFetcher?: () => Promise<FeedItem[]>;
  completedItemIds?: Set<string>;
}

export async function handleWebhookIngest(
  req: Request,
  workspaceId: string,
  deps: IngestionDeps = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`webhook-ingest:${workspaceId}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    if (!isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId is required" }, { status: 400 });
    }

    const rawBody = await req.text();
    const signature = req.headers.get("x-sceneflow-signature");
    if (!verifyWebhookSignature(rawBody, signature, deps.webhookSecret)) {
      return NextResponse.json({ error: "Invalid HMAC signature" }, { status: 401 });
    }

    const body = JSON.parse(rawBody) as {
      sourceTrigger?: "rss" | "notion" | "slack" | "webhook";
      externalId?: string;
      title?: string;
      briefText?: string;
      sourceUrl?: string;
      autoRenderRequested?: boolean;
    };

    if (!body.externalId?.trim() || !body.title?.trim() || !body.briefText?.trim()) {
      return NextResponse.json(
        { error: "externalId, title, and briefText are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const result = await ingestExternalTrigger(db, {
      workspaceId,
      sourceTrigger: body.sourceTrigger ?? "webhook",
      externalId: body.externalId.trim(),
      title: body.title.trim(),
      briefText: body.briefText.trim(),
      sourceUrl: body.sourceUrl?.trim(),
      autoRenderRequested: body.autoRenderRequested,
    });

    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook ingest failed";
    const status = message === "Workspace not found" ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function handleListAutomations(req: Request, deps: IngestionDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, workspaceId);
    const allProjects = await listProjectsByWorkspace(db, workspaceId);
    const automatedProjects = allProjects.filter((p) => p.sourceTrigger !== "manual");
    const monthlyCount = await countAutoIngestedProjectsInWorkspace(db, workspaceId);

    return NextResponse.json(
      {
        autoRenderMonthlyCap: workspace?.autoRenderMonthlyCap ?? 10,
        monthlyAutoCount: monthlyCount,
        automatedProjects,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load automations" },
      { status: 500 },
    );
  }
}

export async function handleTriggerAutomation(req: Request, deps: IngestionDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      sourceTrigger?: "rss" | "notion" | "slack" | "webhook";
      externalId?: string;
      title?: string;
      briefText?: string;
      sourceUrl?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      !body.title?.trim() ||
      !body.briefText?.trim()
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, title, and briefText are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (deps.itemsFetcher && (body.sourceTrigger === "rss" || body.sourceTrigger === "notion" || body.sourceTrigger === "slack")) {
      const feedRes = await pollExternalFeedWithCheckpointing(db, {
        workspaceId: body.workspaceId,
        sourceTrigger: body.sourceTrigger,
        itemsFetcher: deps.itemsFetcher,
        completedItemIds: deps.completedItemIds,
      });
      return NextResponse.json(feedRes, { status: 201 });
    }

    const result = await ingestExternalTrigger(db, {
      workspaceId: body.workspaceId,
      sourceTrigger: body.sourceTrigger ?? "rss",
      externalId: body.externalId?.trim() || `auto-${Date.now()}`,
      title: body.title.trim(),
      briefText: body.briefText.trim(),
      sourceUrl: body.sourceUrl?.trim(),
    });

    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to trigger automation" },
      { status: 400 },
    );
  }
}
