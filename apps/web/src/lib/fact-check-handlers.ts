import { NextResponse } from "next/server";
import {
  getProjectById,
  isWorkspaceMember,
  listClaimsByProject,
  replaceProjectClaimsAndSyncSceneGraph,
  toggleCitationOverlayAndSyncSceneGraph,
  type DrizzleDb,
} from "@sceneflow/db";
import { createDefaultProviderRouter, type SearchProvider } from "@sceneflow/provider-router";
import { SceneGraphSchema } from "@sceneflow/timeline-schema";
import { getRuntimeDb } from "./db-runtime";
import {
  runFactCheckPipeline,
  type RagSourceDoc,
  type VerifiedClaimResult,
} from "./fact-check-service";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

interface FactCheckDeps {
  db?: DrizzleDb;
  searchProvider?: SearchProvider;
  completedCheckpointClaims?: Map<string, VerifiedClaimResult>;
}

export async function handleListProjectClaims(
  req: Request,
  projectId: string,
  deps: FactCheckDeps = {},
) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const claims = await listClaimsByProject(db, projectId);
    return NextResponse.json({ claims }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list claims" },
      { status: 500 },
    );
  }
}

export async function handleFactCheckProject(
  req: Request,
  projectId: string,
  deps: FactCheckDeps = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`fact-check:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      ragSources?: RagSourceDoc[];
      idempotencyKey?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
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

    const parsed = SceneGraphSchema.safeParse(project.sceneGraphJson);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid SceneGraph on project", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const searchProvider =
      deps.searchProvider ?? createDefaultProviderRouter().getSearchProvider();

    const pipelineResult = await runFactCheckPipeline({
      sceneGraph: parsed.data,
      searchProvider,
      ragSources: body.ragSources,
      completedCheckpointClaims: deps.completedCheckpointClaims,
      idempotencyKey: body.idempotencyKey,
    });

    if (pipelineResult.deduplicated) {
      const existingClaims = await listClaimsByProject(db, projectId);
      return NextResponse.json(
        {
          claims: existingClaims,
          sceneGraph: pipelineResult.updatedSceneGraph,
          skippedFromCheckpoint: pipelineResult.skippedFromCheckpoint,
          deduplicated: true,
        },
        { status: 200 },
      );
    }

    const saved = await replaceProjectClaimsAndSyncSceneGraph(db, {
      projectId,
      claims: pipelineResult.claims.map((c) => ({
        id: c.id,
        claimText: c.claimText,
        sourceUrl: c.sourceUrl,
        verificationStatus: c.verificationStatus,
        overlayEnabled: c.overlayEnabled,
        timecodeStartMs: c.startMs,
        timecodeEndMs: c.endMs,
      })),
      sceneGraphJson: pipelineResult.updatedSceneGraph as unknown as Record<string, unknown>,
    });

    return NextResponse.json(
      {
        claims: saved.claims,
        project: saved.project,
        sceneGraph: pipelineResult.updatedSceneGraph,
        skippedFromCheckpoint: pipelineResult.skippedFromCheckpoint,
        deduplicated: false,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Fact-check failed" },
      { status: 400 },
    );
  }
}

export async function handleToggleCitationOverlay(
  req: Request,
  projectId: string,
  citationId: string,
  deps: FactCheckDeps = {},
) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      overlayEnabled?: boolean;
      sourceTitle?: string;
      sourceUrl?: string;
      timecodeStartMs?: number;
      timecodeEndMs?: number;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    const hasPatchField =
      typeof body.overlayEnabled === "boolean" ||
      body.sourceTitle !== undefined ||
      body.sourceUrl !== undefined ||
      typeof body.timecodeStartMs === "number" ||
      typeof body.timecodeEndMs === "number";

    if (
      !isValidUuid(projectId) ||
      !isValidUuid(citationId) ||
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      !hasPatchField
    ) {
      return NextResponse.json(
        { error: "Valid projectId, citationId, workspaceId, userId, and update fields are required" },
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

    const trimmedTitle = body.sourceTitle?.trim();
    const trimmedUrl = body.sourceUrl?.trim();
    const hasManualSource = Boolean(trimmedTitle || trimmedUrl);

    const updated = await toggleCitationOverlayAndSyncSceneGraph(db, {
      projectId,
      citationId,
      overlayEnabled: body.overlayEnabled,
      sourceTitle: trimmedTitle,
      sourceUrl: trimmedUrl || undefined,
      verificationStatus: hasManualSource ? "verified" : undefined,
      timecodeStartMs: body.timecodeStartMs,
      timecodeEndMs: body.timecodeEndMs,
    });

    if (!updated) {
      return NextResponse.json({ error: "Citation not found" }, { status: 404 });
    }

    return NextResponse.json({ citation: updated }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update citation" },
      { status: 400 },
    );
  }
}
