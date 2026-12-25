import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import {
  applyStripeSubscriptionCreditsIdempotent,
  completePaidSignupAtomic,
  eq,
  getWorkspaceById,
  isWorkspaceMember,
  listCreditLedgerByWorkspace,
  schema,
  type DrizzleDb,
  type PlaybookType,
} from "@sceneflow/db";
import { hashPassword } from "./auth-service";
import { runWithBoundedRetries } from "./analytics-service";
import { getRuntimeDb } from "./db-runtime";
import { getEmailProvider, sendEmailBestEffort, type EmailProvider } from "./email";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

const DEFAULT_STRIPE_WEBHOOK_SECRET =
  process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_sceneflow_dev_secret";

export type BillingPlanId = "starter" | "growth" | "agency";

export const PLAN_CREDITS: Record<BillingPlanId, number> = {
  starter: 20,
  growth: 45,
  agency: 130,
};

const PLAN_UNIT_AMOUNT_CENTS: Record<BillingPlanId, number> = {
  starter: 4900,
  growth: 12900,
  agency: 29900,
};

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

interface BillingDeps {
  db?: DrizzleDb;
  emailProvider?: EmailProvider;
  webhookSecret?: string;
  createCheckoutSession?: (input: {
    workspaceId: string;
    plan: BillingPlanId;
  }) => Promise<{ sessionId: string; checkoutUrl: string }>;
  createRegisterCheckoutSession?: (input: {
    email: string;
    plan: BillingPlanId;
    metadata: Record<string, string>;
    origin: string;
  }) => Promise<{ sessionId: string; checkoutUrl: string }>;
  retrieveCheckoutSession?: (sessionId: string) => Promise<{
    id: string;
    paymentStatus: string;
    metadata: Record<string, string>;
  }>;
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
      plan?: BillingPlanId;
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
        { error: "Valid workspaceId, userId, and plan (starter|growth|agency) are required" },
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

    const origin = new URL(req.url).origin;
    const stripe = getStripeClient();
    const creator =
      deps.createCheckoutSession ??
      (stripe
        ? async ({ workspaceId, plan }) => {
            const envPriceId = process.env[`STRIPE_PRICE_ID_${plan.toUpperCase()}`];
            const session = await stripe.checkout.sessions.create({
              mode: "subscription",
              managed_payments: { enabled: false },
              line_items: [
                envPriceId
                  ? { price: envPriceId, quantity: 1 }
                  : {
                      price_data: {
                        currency: "usd",
                        product_data: { name: `SceneFlow ${plan.toUpperCase()} Plan` },
                        unit_amount: PLAN_UNIT_AMOUNT_CENTS[plan],
                        recurring: { interval: "month" },
                      },
                      quantity: 1,
                    },
              ],
              metadata: {
                workspaceId,
                plan,
                credits: String(PLAN_CREDITS[plan]),
              },
              success_url: `${origin}/settings/billing?success=1`,
              cancel_url: `${origin}/settings/billing?canceled=1`,
            });
            return {
              sessionId: session.id,
              checkoutUrl: session.url ?? `${origin}/settings/billing`,
            };
          }
        : async ({ workspaceId, plan }) => ({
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
    const secret = deps.webhookSecret ?? DEFAULT_STRIPE_WEBHOOK_SECRET;
    const stripe = deps.webhookSecret ? null : getStripeClient();

    let event: {
      id?: string;
      type?: string;
      data?: {
        object?: {
          workspaceId?: string;
          plan?: BillingPlanId;
          credits?: number;
          customerEmail?: string;
          customer_details?: { email?: string | null };
          metadata?: { workspaceId?: string; plan?: BillingPlanId; credits?: string };
        };
      };
    };

    if (stripe && sigHeader) {
      try {
        event = stripe.webhooks.constructEvent(rawBody, sigHeader, secret) as unknown as typeof event;
      } catch {
        return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
      }
    } else {
      // Zero retry loops on invalid webhook signatures: fail immediately with 400
      if (!verifyStripeWebhookSignature(rawBody, sigHeader, secret)) {
        return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
      }
      event = JSON.parse(rawBody) as typeof event;
    }

    const obj = event.data?.object as
      | {
          id?: string;
          payment_status?: string;
          workspaceId?: string;
          plan?: BillingPlanId;
          credits?: number;
          customerEmail?: string;
          customer_details?: { email?: string | null };
          metadata?: Record<string, string>;
        }
      | undefined;

    if (!event.id || !event.type || !obj) {
      return NextResponse.json({ error: "Invalid Stripe event payload" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());

    if (obj.metadata?.flow === "paid_signup") {
      if (obj.payment_status && obj.payment_status !== "paid") {
        return NextResponse.json({ error: "Payment not completed" }, { status: 402 });
      }
      const plan = (obj.metadata.plan as BillingPlanId) ?? "starter";
      const creditsToAdd = Number(obj.metadata.credits) || PLAN_CREDITS[plan];
      const email = obj.metadata.email ?? obj.customer_details?.email ?? "";
      const passwordHash = obj.metadata.passwordHash ?? "";
      if (!email || !passwordHash) {
        return NextResponse.json({ error: "Missing signup metadata in Stripe session" }, { status: 400 });
      }
      const signupRes = await completePaidSignupAtomic(db, {
        stripeEventId: event.id,
        email,
        passwordHash,
        planTier: plan,
        creditsToAdd,
        workspaceName: obj.metadata.workspaceName || `${email.split("@")[0]}'s Studio`,
        playbookType: (obj.metadata.playbookType as PlaybookType) || "creator",
      });
      if (!signupRes.deduplicated) {
        const emailProvider = deps.emailProvider ?? getEmailProvider();
        await sendEmailBestEffort(emailProvider, {
          to: email,
          subject: "Welcome to SceneFlow — Subscription Confirmed",
          html: `<p>Your <strong>${plan}</strong> plan is active with <strong>${creditsToAdd} credits</strong>.</p>`,
        });
      }
      return NextResponse.json(
        {
          received: true,
          deduplicated: signupRes.deduplicated,
          creditBalance: signupRes.workspace?.creditBalance ?? creditsToAdd,
        },
        { status: 200 },
      );
    }

    const workspaceId = obj.workspaceId ?? obj.metadata?.workspaceId;
    if (!workspaceId) {
      return NextResponse.json({ error: "Invalid Stripe event payload" }, { status: 400 });
    }

    if (!isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Invalid workspaceId in Stripe event" }, { status: 400 });
    }

    const plan = (obj.plan ?? obj.metadata?.plan ?? "starter") as BillingPlanId;
    const metaCredits = obj.metadata?.credits ? Number(obj.metadata.credits) : undefined;
    const creditsToAdd =
      typeof obj.credits === "number" && obj.credits > 0
        ? obj.credits
        : metaCredits && metaCredits > 0
          ? metaCredits
          : PLAN_CREDITS[plan];

    const result = await applyStripeSubscriptionCreditsIdempotent(db, {
      workspaceId,
      creditsToAdd,
      stripeEventId: event.id,
      reason: `stripe:${event.type}:${plan}`,
      planTier: plan,
    });

    const customerEmail = obj.customerEmail ?? obj.customer_details?.email ?? undefined;

    // Non-blocking Resend confirmation email (never rolls back or fails webhook)
    let emailSent = false;
    if (!result.deduplicated && customerEmail) {
      const emailProvider = deps.emailProvider ?? getEmailProvider();
      const emailRes = await sendEmailBestEffort(emailProvider, {
        to: customerEmail,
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

export async function handleRegisterCheckout(req: Request, deps: BillingDeps = {}) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      plan?: BillingPlanId;
      workspaceName?: string;
      playbookType?: PlaybookType;
    };

    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";
    const plan = body.plan ?? "starter";

    if (!email.includes("@") || password.length < 8) {
      return NextResponse.json(
        { error: "Valid email and password (min 8 chars) are required" },
        { status: 400 },
      );
    }
    if (plan !== "starter" && plan !== "growth" && plan !== "agency") {
      return NextResponse.json({ error: "Invalid billing plan" }, { status: 400 });
    }

    const rl = checkRateLimit(`register-checkout:${email}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many signup checkout requests" }, { status: 429 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const [existing] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);

    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = hashPassword(password);
    const workspaceName = body.workspaceName?.trim() || `${email.split("@")[0]}'s Studio`;
    const playbookType: PlaybookType = body.playbookType ?? "creator";
    const metadata: Record<string, string> = {
      flow: "paid_signup",
      email,
      passwordHash,
      plan,
      credits: String(PLAN_CREDITS[plan]),
      workspaceName,
      playbookType,
    };

    const origin = new URL(req.url).origin;

    if (deps.createRegisterCheckoutSession) {
      const session = await deps.createRegisterCheckoutSession({ email, plan, metadata, origin });
      return NextResponse.json(session, { status: 201 });
    }

    const stripe = getStripeClient();
    if (!stripe) {
      return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
    }

    const priceMap: Record<BillingPlanId, string | undefined> = {
      starter: process.env.STRIPE_PRICE_ID_STARTER,
      growth: process.env.STRIPE_PRICE_ID_GROWTH,
      agency: process.env.STRIPE_PRICE_ID_AGENCY,
    };
    const configuredPriceId = priceMap[plan];
    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
      ? { price: configuredPriceId, quantity: 1 }
      : {
          price_data: {
            currency: "usd",
            product_data: { name: `SceneFlow ${plan.toUpperCase()} (${PLAN_CREDITS[plan]} credits/mo)` },
            unit_amount: PLAN_UNIT_AMOUNT_CENTS[plan],
            recurring: { interval: "month" },
          },
          quantity: 1,
        };

    const session = await runWithBoundedRetries(
      () =>
        stripe.checkout.sessions.create({
          mode: "subscription",
          managed_payments: { enabled: false },
          customer_email: email,
          line_items: [lineItem],
          success_url: `${origin}/signup/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/signup?canceled=1`,
          metadata,
        }),
      3,
    );

    return NextResponse.json(
      { sessionId: session.id, checkoutUrl: session.url ?? `${origin}/signup?canceled=1` },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start Stripe registration checkout" },
      { status: 502 },
    );
  }
}

export async function handleRegisterConfirm(req: Request, deps: BillingDeps = {}) {
  try {
    const body = (await req.json()) as { sessionId?: string };
    const sessionId = body.sessionId?.trim();
    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }

    let retrieved: { id: string; paymentStatus: string; metadata: Record<string, string> };
    if (deps.retrieveCheckoutSession) {
      retrieved = await deps.retrieveCheckoutSession(sessionId);
    } else {
      const stripe = getStripeClient();
      if (!stripe) {
        return NextResponse.json({ error: "Stripe is not configured" }, { status: 503 });
      }
      const s = await stripe.checkout.sessions.retrieve(sessionId);
      retrieved = {
        id: s.id,
        paymentStatus: s.payment_status,
        metadata: (s.metadata ?? {}) as Record<string, string>,
      };
    }

    if (retrieved.paymentStatus !== "paid") {
      return NextResponse.json(
        { error: "Payment was not completed. Account was not created." },
        { status: 402 },
      );
    }

    const meta = retrieved.metadata;
    const email = meta.email ?? "";
    const passwordHash = meta.passwordHash ?? "";
    const plan = (meta.plan as BillingPlanId) ?? "starter";
    const creditsToAdd = Number(meta.credits) || PLAN_CREDITS[plan];

    if (!email || !passwordHash) {
      return NextResponse.json({ error: "Invalid signup metadata on Stripe session" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const result = await completePaidSignupAtomic(db, {
      stripeEventId: `session:${retrieved.id}`,
      email,
      passwordHash,
      planTier: plan,
      creditsToAdd,
      workspaceName: meta.workspaceName || `${email.split("@")[0]}'s Studio`,
      playbookType: (meta.playbookType as PlaybookType) || "creator",
    });

    if (!result.deduplicated) {
      const emailProvider = deps.emailProvider ?? getEmailProvider();
      await sendEmailBestEffort(emailProvider, {
        to: email,
        subject: "Welcome to SceneFlow — Subscription Confirmed",
        html: `<p>Your <strong>${plan}</strong> plan is active with <strong>${creditsToAdd} credits</strong>.</p>`,
      });
    }

    return NextResponse.json(
      {
        userId: result.user.id,
        email: result.user.email,
        workspaceId: result.workspace?.id ?? "",
        planTier: result.workspace?.planTier ?? plan,
        creditBalance: result.workspace?.creditBalance ?? creditsToAdd,
        deduplicated: result.deduplicated,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to confirm paid registration" },
      { status: 500 },
    );
  }
}
