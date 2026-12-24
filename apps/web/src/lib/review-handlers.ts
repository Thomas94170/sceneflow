import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  addReviewCommentAndMarkInReview,
  getProjectById,
  getWorkspaceMemberRole,
  isWorkspaceMember,
  listReviewComments,
  listWorkspaceMembers,
  publishApprovedProject,
  updateProjectStatus,
  upsertWorkspaceMemberRole,
  type DrizzleDb,
  type WorkspaceRole,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { getEmailProvider, type EmailProvider, type SendEmailInput } from "./email";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

const REVIEW_SECRET = process.env.REVIEW_TOKEN_SECRET ?? "sceneflow-dev-review-secret";
const VALID_ROLES = new Set<WorkspaceRole>(["admin", "creator", "reviewer", "client"]);
const APPROVER_ROLES = new Set<WorkspaceRole>(["admin", "reviewer", "client"]);

interface ReviewDeps {
  db?: DrizzleDb;
  emailProvider?: EmailProvider;
}

export function createReviewToken(projectId: string, workspaceId: string): string {
  const payload = Buffer.from(JSON.stringify({ projectId, workspaceId })).toString("base64url");
  const sig = createHmac("sha256", REVIEW_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyReviewToken(
  token: string,
): { projectId: string; workspaceId: string } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", REVIEW_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      projectId?: string;
      workspaceId?: string;
    };
    if (!parsed.projectId || !parsed.workspaceId) return null;
    if (!isValidUuid(parsed.projectId) || !isValidUuid(parsed.workspaceId)) return null;
    return { projectId: parsed.projectId, workspaceId: parsed.workspaceId };
  } catch {
    return null;
  }
}

async function sendReviewEmailWithRetries(
  provider: EmailProvider,
  input: SendEmailInput,
  maxAttempts = 3,
): Promise<{ sent: boolean; attempts: number }> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await provider.send(input);
      return { sent: true, attempts: attempt };
    } catch {
      if (attempt === maxAttempts) {
        console.warn(`[review-email] Non-blocking delivery failed after ${maxAttempts} attempts`);
        return { sent: false, attempts: attempt };
      }
    }
  }
  return { sent: false, attempts: maxAttempts };
}

const reviewIdempotencyCache = new Map<string, unknown>();

export function resetReviewIdempotencyForTests() {
  reviewIdempotencyCache.clear();
}

export async function handleCreateReviewLink(
  req: Request,
  projectId: string,
  deps: ReviewDeps = {},
) {
  try {
    const body = (await req.json()) as { workspaceId?: string; userId?: string };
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

    const token = createReviewToken(projectId, body.workspaceId);
    return NextResponse.json({ token, reviewPath: `/review/${token}` }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create review link" },
      { status: 400 },
    );
  }
}

export async function handleGetReviewComments(
  _req: Request,
  token: string,
  deps: ReviewDeps = {},
) {
  try {
    const verified = verifyReviewToken(token);
    if (!verified) {
      return NextResponse.json({ error: "Invalid review token" }, { status: 403 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const project = await getProjectById(db, verified.projectId);
    if (!project || project.workspaceId !== verified.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const comments = await listReviewComments(db, verified.projectId);
    return NextResponse.json({ project, comments }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load review" },
      { status: 500 },
    );
  }
}

export async function handlePostReviewComment(
  req: Request,
  token: string,
  deps: ReviewDeps = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`review-comment:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const verified = verifyReviewToken(token);
    if (!verified) {
      return NextResponse.json({ error: "Invalid review token" }, { status: 403 });
    }

    const body = (await req.json()) as {
      authorName?: string;
      timecodeMs?: number;
      layerTarget?: string;
      body?: string;
      notifyEmail?: string;
      idempotencyKey?: string;
    };

    if (!body.authorName?.trim() || !body.body?.trim()) {
      return NextResponse.json(
        { error: "authorName and body are required" },
        { status: 400 },
      );
    }

    const idemKey = body.idempotencyKey ? `comment:${token}:${body.idempotencyKey}` : null;
    if (idemKey && reviewIdempotencyCache.has(idemKey)) {
      return NextResponse.json(
        { ...(reviewIdempotencyCache.get(idemKey) as Record<string, unknown>), deduplicated: true },
        { status: 200 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const result = await addReviewCommentAndMarkInReview(db, {
      projectId: verified.projectId,
      authorName: body.authorName.trim(),
      timecodeMs: Math.max(0, Math.round(body.timecodeMs ?? 0)),
      layerTarget: body.layerTarget?.trim() || null,
      body: body.body.trim(),
    });

    const emailProvider = deps.emailProvider ?? getEmailProvider();
    let emailStatus = { sent: false, attempts: 0 };
    if (body.notifyEmail) {
      emailStatus = await sendReviewEmailWithRetries(emailProvider, {
        to: body.notifyEmail,
        subject: `New review comment on ${result.project?.title ?? "SceneFlow video"}`,
        html: `<p><strong>${body.authorName}</strong> commented at ${(Math.max(0, body.timecodeMs ?? 0) / 1000).toFixed(1)}s: ${body.body}</p>`,
      });
    }

    const payload = {
      comment: result.comment,
      projectStatus: result.project?.status,
      emailNotification: emailStatus,
      deduplicated: false,
    };
    if (idemKey) reviewIdempotencyCache.set(idemKey, payload);

    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post comment" },
      { status: 400 },
    );
  }
}

export async function handleApproveProject(
  req: Request,
  projectId: string,
  deps: ReviewDeps = {},
) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      reviewToken?: string;
      action?: "approve" | "revoke";
      idempotencyKey?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");
    const action = body.action === "revoke" ? "revoke" : "approve";

    if (!isValidUuid(projectId)) {
      return NextResponse.json({ error: "Valid projectId is required" }, { status: 400 });
    }

    const idemKey = body.idempotencyKey ? `${action}:${projectId}:${body.idempotencyKey}` : null;
    if (idemKey && reviewIdempotencyCache.has(idemKey)) {
      return NextResponse.json(
        { ...(reviewIdempotencyCache.get(idemKey) as Record<string, unknown>), deduplicated: true },
        { status: 200 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    let targetWorkspaceId = body.workspaceId;

    if (body.reviewToken) {
      const verified = verifyReviewToken(body.reviewToken);
      if (!verified || verified.projectId !== projectId) {
        return NextResponse.json({ error: "Invalid review token" }, { status: 403 });
      }
      targetWorkspaceId = verified.workspaceId;
    } else {
      if (!targetWorkspaceId || !userId || !isValidUuid(targetWorkspaceId)) {
        return NextResponse.json(
          { error: "Valid workspaceId and userId (or reviewToken) are required" },
          { status: 400 },
        );
      }
      const role = await getWorkspaceMemberRole(db, targetWorkspaceId, userId);
      if (!role || !APPROVER_ROLES.has(role)) {
        return NextResponse.json(
          { error: "Forbidden: only admin, reviewer, or client can approve" },
          { status: 403 },
        );
      }
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== targetWorkspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    if (action === "revoke" && project.status === "published") {
      return NextResponse.json(
        { error: "Cannot revoke approval after project is published" },
        { status: 409 },
      );
    }

    const nextStatus = action === "revoke" ? "in_review" : "approved";
    const updated = await updateProjectStatus(db, { projectId, status: nextStatus });
    const payload = { project: updated, deduplicated: false };
    if (idemKey) reviewIdempotencyCache.set(idemKey, payload);

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to approve project" },
      { status: 400 },
    );
  }
}

export async function handlePublishProject(
  req: Request,
  projectId: string,
  deps: ReviewDeps = {},
) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      publishedPostUrl?: string;
      idempotencyKey?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const idemKey = body.idempotencyKey ? `publish:${projectId}:${body.idempotencyKey}` : null;
    if (idemKey && reviewIdempotencyCache.has(idemKey)) {
      return NextResponse.json(
        { ...(reviewIdempotencyCache.get(idemKey) as Record<string, unknown>), deduplicated: true },
        { status: 200 },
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

    if (project.status !== "approved") {
      return NextResponse.json(
        { error: `Publish blocked: project status is '${project.status}', must be 'approved'` },
        { status: 409 },
      );
    }

    const publishedPostUrl =
      body.publishedPostUrl?.trim() || `https://social.sceneflow.local/posts/${projectId}`;
    const result = await publishApprovedProject(db, { projectId, publishedPostUrl });

    const payload = { ...result, deduplicated: false };
    if (idemKey) reviewIdempotencyCache.set(idemKey, payload);

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to publish project" },
      { status: 400 },
    );
  }
}

export async function handleListTeam(req: Request, deps: ReviewDeps = {}) {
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

    const members = await listWorkspaceMembers(db, workspaceId);
    return NextResponse.json({ members }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list team" },
      { status: 500 },
    );
  }
}

export async function handleUpsertTeamMember(req: Request, deps: ReviewDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      actorUserId?: string;
      targetUserId?: string;
      role?: WorkspaceRole;
    };

    if (
      !body.workspaceId ||
      !body.actorUserId ||
      !body.targetUserId?.trim() ||
      !body.role ||
      !VALID_ROLES.has(body.role) ||
      !isValidUuid(body.workspaceId)
    ) {
      return NextResponse.json({ error: "Invalid team member payload" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const actorRole = await getWorkspaceMemberRole(db, body.workspaceId, body.actorUserId);
    if (actorRole !== "admin") {
      return NextResponse.json({ error: "Forbidden: admin role required" }, { status: 403 });
    }

    const member = await upsertWorkspaceMemberRole(db, {
      workspaceId: body.workspaceId,
      userId: body.targetUserId.trim(),
      role: body.role,
    });
    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update team member" },
      { status: 400 },
    );
  }
}
