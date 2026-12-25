import { NextResponse } from "next/server";
import {
  createWorkspaceWithPlaybook,
  searchWorkspaces,
  type DrizzleDb,
  type PlaybookType,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { getEmailProvider, type EmailProvider } from "./email";
import { checkRateLimit } from "./rate-limit";
import { loginUser, requestPasswordReset, signupUser } from "./auth-service";

const VALID_PLAYBOOKS: PlaybookType[] = ["creator", "agency", "newsroom", "business"];

export async function handleSignup(
  req: Request,
  deps: { db?: DrizzleDb; emailProvider?: EmailProvider } = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`signup:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { email?: string; password?: string };
    if (!body.email || !body.password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }
    const db = deps.db ?? (await getRuntimeDb());
    const emailProvider = deps.emailProvider ?? getEmailProvider();
    const result = await signupUser(db, emailProvider, {
      email: body.email,
      password: body.password,
    });
    return NextResponse.json({ user: result.user, emailSent: result.emailSent }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Signup failed";
    const status = message.includes("unique") || message.includes("duplicate") ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function handleLogin(req: Request, deps: { db?: DrizzleDb } = {}) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`login:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { email?: string; password?: string };
    if (!body.email || !body.password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }
    const db = deps.db ?? (await getRuntimeDb());
    const user = await loginUser(db, { email: body.email, password: body.password });
    return NextResponse.json({ user }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  }
}

export async function handleResetPassword(
  req: Request,
  deps: { db?: DrizzleDb; emailProvider?: EmailProvider } = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`reset:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { email?: string };
    if (!body.email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    const db = deps.db ?? (await getRuntimeDb());
    const emailProvider = deps.emailProvider ?? getEmailProvider();
    await requestPasswordReset(db, emailProvider, { email: body.email });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reset failed" },
      { status: 400 },
    );
  }
}

export async function handleListWorkspaces(req: Request, deps: { db?: DrizzleDb } = {}) {
  try {
    const url = new URL(req.url);
    const query = url.searchParams.get("q") ?? undefined;
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id") ?? undefined;
    if (!userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const db = deps.db ?? (await getRuntimeDb());
    const workspaces = await searchWorkspaces(db, { query, userId });
    return NextResponse.json({ workspaces }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list workspaces" },
      { status: 500 },
    );
  }
}

export async function handleCreateWorkspace(req: Request, deps: { db?: DrizzleDb } = {}) {
  try {
    const body = (await req.json()) as {
      name?: string;
      playbookType?: PlaybookType;
      ownerUserId?: string;
    };

    if (!body.name || !body.ownerUserId || !body.playbookType || !VALID_PLAYBOOKS.includes(body.playbookType)) {
      return NextResponse.json({ error: "Invalid workspace payload" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const result = await createWorkspaceWithPlaybook(db, {
      name: body.name,
      playbookType: body.playbookType,
      ownerUserId: body.ownerUserId,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Workspace creation failed" },
      { status: 500 },
    );
  }
}
