import { NextResponse } from "next/server";
import {
  deleteWorkspaceIntegration,
  getProjectById,
  isWorkspaceMember,
  listProjectsByWorkspace,
  listProjectVariants,
  listWorkspaceIntegrations,
  upsertWorkspaceIntegration,
  type DrizzleDb,
  type SocialProvider,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import {
  publishToSocialPlatformsWithGuardrails,
  type SocialPlatformPublisher,
} from "./social-publish-service";
import { encryptOAuthToken } from "./token-vault";
import { isValidUuid } from "./validation";

const VALID_PROVIDERS = new Set<SocialProvider>(["youtube", "tiktok", "instagram", "linkedin"]);

interface SocialDeps {
  db?: DrizzleDb;
  publisher?: SocialPlatformPublisher;
  completedPlatforms?: Set<SocialProvider>;
}

export async function handleListIntegrations(req: Request, deps: SocialDeps = {}) {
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

    const integrations = await listWorkspaceIntegrations(db, workspaceId);
    return NextResponse.json({ integrations }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list integrations" },
      { status: 500 },
    );
  }
}

export async function handleUpsertIntegration(req: Request, deps: SocialDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      provider?: SocialProvider;
      accessToken?: string;
      refreshToken?: string;
      externalAccountName?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (
      !body.workspaceId ||
      !userId ||
      !body.provider ||
      !VALID_PROVIDERS.has(body.provider) ||
      !body.accessToken?.trim() ||
      !isValidUuid(body.workspaceId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, provider, and accessToken are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const saved = await upsertWorkspaceIntegration(db, {
      workspaceId: body.workspaceId,
      provider: body.provider,
      encryptedAccessToken: encryptOAuthToken(body.accessToken.trim()),
      encryptedRefreshToken: body.refreshToken?.trim()
        ? encryptOAuthToken(body.refreshToken.trim())
        : null,
      externalAccountName: body.externalAccountName?.trim() || `@${body.provider}_account`,
    });

    return NextResponse.json(
      {
        integration: {
          id: saved.id,
          workspaceId: saved.workspaceId,
          provider: saved.provider,
          externalAccountName: saved.externalAccountName,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to connect integration" },
      { status: 400 },
    );
  }
}

export async function handleDeleteIntegration(req: Request, deps: SocialDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");
    const provider = url.searchParams.get("provider") as SocialProvider | null;

    if (
      !workspaceId ||
      !userId ||
      !provider ||
      !VALID_PROVIDERS.has(provider) ||
      !isValidUuid(workspaceId)
    ) {
      return NextResponse.json({ error: "Valid workspaceId, userId, and provider are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await deleteWorkspaceIntegration(db, workspaceId, provider);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to disconnect integration" },
      { status: 500 },
    );
  }
}

export async function handleListCalendarProjects(req: Request, deps: SocialDeps = {}) {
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

    const projects = await listProjectsByWorkspace(db, workspaceId);
    const enriched = await Promise.all(
      projects.map(async (p) => ({
        ...p,
        variants: await listProjectVariants(db, p.id),
      })),
    );
    return NextResponse.json({ projects: enriched }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list calendar" },
      { status: 500 },
    );
  }
}

export async function handleSchedulePublish(req: Request, deps: SocialDeps = {}) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`calendar-schedule:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      projectId?: string;
      platforms?: SocialProvider[];
      scheduledAt?: string;
      idempotencyKey?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (
      !body.workspaceId ||
      !userId ||
      !body.projectId ||
      !isValidUuid(body.workspaceId) ||
      !isValidUuid(body.projectId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and projectId are required" },
        { status: 400 },
      );
    }

    const platforms = body.platforms ?? ["youtube"];
    if (
      !Array.isArray(platforms) ||
      platforms.length === 0 ||
      platforms.some((p) => !VALID_PROVIDERS.has(p))
    ) {
      return NextResponse.json({ error: "Valid platforms array is required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, body.projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (project.status !== "approved") {
      return NextResponse.json(
        { error: `Schedule rejected: project status is '${project.status}', must be 'approved'` },
        { status: 409 },
      );
    }

    const variants = await listProjectVariants(db, body.projectId);
    const result = await publishToSocialPlatformsWithGuardrails(
      db,
      {
        workspaceId: body.workspaceId,
        projectId: body.projectId,
        title: project.title,
        platforms,
        scheduledAt: body.scheduledAt,
        idempotencyKey: body.idempotencyKey,
        completedPlatforms: deps.completedPlatforms,
        renderUrl: variants[0]?.renderUrl ?? null,
      },
      deps.publisher,
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to schedule publish";
    const statusCode =
      (err as { statusCode?: number })?.statusCode === 401 ||
      (err as { statusCode?: number })?.statusCode === 403
        ? 401
        : 400;
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
