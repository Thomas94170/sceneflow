import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  applyStripeSubscriptionCreditsIdempotent,
  getWorkspaceById,
  isWorkspaceMember,
  listCreditLedgerByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { runWithBoundedRetries } from "./analytics-service";
import { getRuntimeDb } from "./db-runtime";
import { getEmailProvider, sendEmailBestEffort, type EmailProvider } from "./email";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

const DEFAULT_STRIPE_WEBHOOK_SECRET =
  process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_sceneflow_dev_secret";

export const PLAN_CREDITS: Record<"creator" | "pro" | "agency", number> = {
  creator: 50,
  pro: 200,
  agency: 600,
};

interface BillingDeps {
  db?: DrizzleDb;
  emailProvider?: EmailProvider;
  webhookSecret?: string;
  createCheckoutSession?: (input: {
    workspaceId: string;
    plan: "creator" | "pro" | "agency";
  }) => Promise<{ sessionId: string; checkoutUrl: string }>;
}

export function computeStripeTestSignature(
  rawBody: string,
  secret: string = DEFAULT_STRIPE_WEBHOOK_SECRET,
  timestamp: number = Math.floor(Date.now() / 1000),
): string {
  const sig = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string | null,
  secret: string = DEFAULT_STRIPE_WEBHOOK_SECRET,
): boolean {
  if (!sigHeader) return false;
  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k?.trim(), v?.trim()];
    }),
  );
  const t = parts["t"];
  const v1 = parts["v1"];
  if (!t || !v1) return false;

  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(v1);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const checkoutIdempotencyCache = new Map<string, { sessionId: string; checkoutUrl: string }>();

export function resetBillingIdempotencyForTests() {
  checkoutIdempotencyCache.clear();
}

export async function handleGetBillingStatus(req: Request, deps: BillingDeps = {}) {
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
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const ledger = await listCreditLedgerByWorkspace(db, workspaceId);
    return NextResponse.json(
      { creditBalance: workspace.creditBalance, ledger },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load billing" },
      { status: 500 },
    );
  }
}

export async function handleCreateCheckoutSession(req: Request, deps: BillingDeps = {}) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`billing-checkout:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      plan?: "creator" | "pro" | "agency";
      idempotencyKey?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (
      !body.workspaceId ||
      !userId ||
      !body.plan ||
      !(body.plan in PLAN_CREDITS) ||
      !isValidUuid(body.workspaceId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and plan (creator|pro|agency) are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const idemKey = body.idempotencyKey ? `${body.workspaceId}:${body.idempotencyKey}` : null;
    if (idemKey && checkoutIdempotencyCache.has(idemKey)) {
      return NextResponse.json(
        { ...checkoutIdempotencyCache.get(idemKey)!, deduplicated: true },
        { status: 200 },
      );
    }

    const creator =
      deps.createCheckoutSession ??
      (async ({ workspaceId, plan }) => ({
        sessionId: `cs_test_${workspaceId.slice(0, 8)}_${Date.now()}`,
        checkoutUrl: `https://checkout.stripe.com/pay/cs_test_${plan}`,
      }));

    const session = await runWithBoundedRetries(
      () => creator({ workspaceId: body.workspaceId!, plan: body.plan! }),
      3,
    );

    if (idemKey) checkoutIdempotencyCache.set(idemKey, session);
    return NextResponse.json({ ...session, deduplicated: false }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create checkout session" },
      { status: 400 },
    );
  }
}

export async function handleStripeWebhook(req: Request, deps: BillingDeps = {}) {
  try {
    const rawBody = await req.text();
    const sigHeader = req.headers.get("stripe-signature");

    // Zero retry loops on invalid webhook signatures: fail immediately with 400
    if (!verifyStripeWebhookSignature(rawBody, sigHeader, deps.webhookSecret)) {
      return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
    }

    const event = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      data?: {
        object?: {
          workspaceId?: string;
          plan?: "creator" | "pro" | "agency";
          credits?: number;
          customerEmail?: string;
        };
      };
    };

    const obj = event.data?.object;
    const workspaceId = obj?.workspaceId;
    if (!event.id || !event.type || !obj || !workspaceId) {
      return NextResponse.json({ error: "Invalid Stripe event payload" }, { status: 400 });
    }

    if (!isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Invalid workspaceId in Stripe event" }, { status: 400 });
    }

    const creditsToAdd =
      typeof obj.credits === "number" && obj.credits > 0
        ? obj.credits
        : PLAN_CREDITS[obj.plan ?? "creator"];

    const db = deps.db ?? (await getRuntimeDb());
    const result = await applyStripeSubscriptionCreditsIdempotent(db, {
      workspaceId,
      creditsToAdd,
      stripeEventId: event.id,
      reason: `stripe:${event.type}:${obj.plan ?? "topup"}`,
    });

    // Non-blocking Resend confirmation email (never rolls back or fails webhook)
    let emailSent = false;
    if (!result.deduplicated && obj.customerEmail) {
      const emailProvider = deps.emailProvider ?? getEmailProvider();
      const emailRes = await sendEmailBestEffort(emailProvider, {
        to: obj.customerEmail,
        subject: "SceneFlow subscription & credits confirmed",
        html: `<p>Your SceneFlow workspace has been credited with <strong>+${creditsToAdd} credits</strong>.</p>`,
      });
      emailSent = emailRes.sent;
    }

    return NextResponse.json(
      {
        received: true,
        deduplicated: result.deduplicated,
        creditBalance: result.workspace?.creditBalance ?? 0,
        emailSent,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Stripe webhook processing failed" },
      { status: 400 },
    );
  }
}
