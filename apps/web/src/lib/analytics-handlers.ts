import { NextResponse } from "next/server";
import {
  getProjectById,
  isWorkspaceMember,
  listAnalyticsRetentionByVariant,
  listDirectorRulesByWorkspace,
  promoteWinningVariantAndCreateRule,
  updateDirectorRule,
  type DrizzleDb,
  type RetentionPoint,
} from "@sceneflow/db";
import {
  importRetentionWithGuardrails,
  type RetentionExtractor,
} from "./analytics-service";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

interface AnalyticsDeps {
  db?: DrizzleDb;
  extractor?: RetentionExtractor;
}

export async function handleImportRetention(req: Request, deps: AnalyticsDeps = {}) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`analytics-import:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      variantId?: string;
      platform?: "youtube" | "tiktok" | "instagram" | "linkedin";
      sourceType?: "oauth_api" | "screenshot_vision";
      screenshotBase64OrUrl?: string;
      youtubeVideoId?: string;
      idempotencyKey?: string;
      retentionCurve?: RetentionPoint[];
      views?: number;
      avgWatchTimeSec?: number;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !body.variantId ||
      !body.platform ||
      !isValidUuid(body.workspaceId) ||
      !isValidUuid(body.variantId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, variantId, and platform are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { row, deduplicated } = await importRetentionWithGuardrails(
      db,
      {
        variantId: body.variantId,
        platform: body.platform,
        sourceType: body.sourceType ?? "screenshot_vision",
        screenshotBase64OrUrl: body.screenshotBase64OrUrl,
        youtubeVideoId: body.youtubeVideoId,
        idempotencyKey: body.idempotencyKey,
        retentionCurve: body.retentionCurve,
        views: body.views,
        avgWatchTimeSec: body.avgWatchTimeSec,
      },
      deps.extractor,
    );

    return NextResponse.json({ retention: row, deduplicated }, { status: deduplicated ? 200 : 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import retention" },
      { status: 400 },
    );
  }
}

export async function handleListRetention(req: Request, deps: AnalyticsDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const variantId = url.searchParams.get("variantId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !variantId || !userId || !isValidUuid(workspaceId) || !isValidUuid(variantId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, variantId, and userId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rows = await listAnalyticsRetentionByVariant(db, variantId);
    return NextResponse.json({ retention: rows }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load retention" },
      { status: 500 },
    );
  }
}

export async function handlePromoteWinner(
  req: Request,
  projectId: string,
  deps: AnalyticsDeps = {},
) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      variantId?: string;
      ruleText?: string;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !isValidUuid(projectId) ||
      !body.workspaceId ||
      !userId ||
      !body.variantId ||
      !body.ruleText?.trim() ||
      !isValidUuid(body.workspaceId) ||
      !isValidUuid(body.variantId)
    ) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, userId, variantId, and ruleText are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const { winner, rule } = await promoteWinningVariantAndCreateRule(db, {
      workspaceId: body.workspaceId,
      projectId,
      variantId: body.variantId,
      ruleText: body.ruleText.trim(),
    });

    return NextResponse.json({ winner, rule }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to promote winner" },
      { status: 400 },
    );
  }
}

export async function handleListDirectorRules(req: Request, deps: AnalyticsDeps = {}) {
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

    const rules = await listDirectorRulesByWorkspace(db, workspaceId);
    return NextResponse.json({ rules }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list director rules" },
      { status: 500 },
    );
  }
}

export async function handlePatchDirectorRule(req: Request, deps: AnalyticsDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      ruleId?: string;
      ruleText?: string;
      isActive?: boolean;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (
      !body.workspaceId ||
      !userId ||
      !body.ruleId ||
      !isValidUuid(body.workspaceId) ||
      !isValidUuid(body.ruleId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and ruleId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await updateDirectorRule(db, {
      workspaceId: body.workspaceId,
      ruleId: body.ruleId,
      ruleText: body.ruleText?.trim(),
      isActive: body.isActive,
    });
    if (!updated) {
      return NextResponse.json({ error: "Rule not found" }, { status: 404 });
    }
    return NextResponse.json({ rule: updated }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update director rule" },
      { status: 400 },
    );
  }
}
