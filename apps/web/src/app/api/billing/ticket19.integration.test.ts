import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  computeStripeTestSignature,
  handleRegisterCheckout,
  handleRegisterConfirm,
  handleStripeWebhook,
  resetBillingIdempotencyForTests,
} from "@/lib/billing-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 19 — Atomic Paid Signup via Stripe SDK (No Free Trial)", () => {
  let db: DrizzleDb;

  beforeAll(async () => {
    const client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetBillingIdempotencyForTests();
  });

  it("creates ZERO DB rows when checkout starts or when payment fails / is unpaid", async () => {
    const checkoutRes = await handleRegisterCheckout(
      new Request("http://localhost/api/billing/register-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "unpaid-user@sceneflow.ai",
          password: "StrongPassword123",
          plan: "starter",
          workspaceName: "Unpaid Studio",
          playbookType: "creator",
        }),
      }),
      {
        db,
        createRegisterCheckoutSession: async () => ({
          sessionId: "cs_test_unpaid_1",
          checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_unpaid_1",
        }),
      },
    );
    expect(checkoutRes.status).toBe(201);

    // Before payment completes, user and workspace MUST NOT exist in DB
    const usersBefore = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "unpaid-user@sceneflow.ai"));
    const workspacesBefore = await db.select().from(schema.workspaces);
    expect(usersBefore).toHaveLength(0);
    expect(workspacesBefore).toHaveLength(0);

    // Failed/unpaid confirm attempt returns 402 and still creates ZERO DB rows
    const confirmFail = await handleRegisterConfirm(
      new Request("http://localhost/api/billing/register-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: "cs_test_unpaid_1" }),
      }),
      {
        db,
        retrieveCheckoutSession: async () => ({
          id: "cs_test_unpaid_1",
          paymentStatus: "unpaid",
          metadata: {
            flow: "paid_signup",
            email: "unpaid-user@sceneflow.ai",
            passwordHash: "salt:hash",
            plan: "starter",
            workspaceName: "Unpaid Studio",
            playbookType: "creator",
          },
        }),
      },
    );
    expect(confirmFail.status).toBe(402);

    const usersAfterFail = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "unpaid-user@sceneflow.ai"));
    expect(usersAfterFail).toHaveLength(0);
  });

  it("atomically creates user, workspace, member, and 20 Starter credits on paid confirmation, and is idempotent", async () => {
    let checkoutMeta: Record<string, string> = {};
    const checkoutRes = await handleRegisterCheckout(
      new Request("http://localhost/api/billing/register-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "starter-paid@sceneflow.ai",
          password: "StrongPassword123",
          plan: "starter",
          workspaceName: "Starter Paid Studio",
          playbookType: "creator",
        }),
      }),
      {
        db,
        createRegisterCheckoutSession: async (input) => {
          checkoutMeta = input.metadata;
          return {
            sessionId: "cs_test_paid_1",
            checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_paid_1",
          };
        },
      },
    );
    expect(checkoutRes.status).toBe(201);

    const confirmOk = await handleRegisterConfirm(
      new Request("http://localhost/api/billing/register-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: "cs_test_paid_1" }),
      }),
      {
        db,
        retrieveCheckoutSession: async () => ({
          id: "cs_test_paid_1",
          paymentStatus: "paid",
          metadata: checkoutMeta,
        }),
      },
    );
    expect(confirmOk.status).toBe(200);
    const body = (await confirmOk.json()) as {
      userId: string;
      workspaceId: string;
      planTier: string;
      creditBalance: number;
    };
    expect(body.planTier).toBe("starter");
    expect(body.creditBalance).toBe(20);

    // Duplicate confirmation on page refresh MUST NOT double-credit or error
    const confirmDup = await handleRegisterConfirm(
      new Request("http://localhost/api/billing/register-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: "cs_test_paid_1" }),
      }),
      {
        db,
        retrieveCheckoutSession: async () => ({
          id: "cs_test_paid_1",
          paymentStatus: "paid",
          metadata: checkoutMeta,
        }),
      },
    );
    expect(confirmDup.status).toBe(200);
    const dupBody = (await confirmDup.json()) as { creditBalance: number; deduplicated: boolean };
    expect(dupBody.deduplicated).toBe(true);
    expect(dupBody.creditBalance).toBe(20);

    // Duplicate email rejected with 409 before opening another Stripe checkout
    const dupEmailRes = await handleRegisterCheckout(
      new Request("http://localhost/api/billing/register-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "starter-paid@sceneflow.ai",
          password: "StrongPassword123",
          plan: "starter",
        }),
      }),
      { db },
    );
    expect(dupEmailRes.status).toBe(409);
  });

  it("completes atomic paid signup via Stripe webhook checkout.session.completed", async () => {
    const rawBody = JSON.stringify({
      id: "evt_paid_signup_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_wh_paid_1",
          payment_status: "paid",
          customer_details: { email: "wh-paid@sceneflow.ai" },
          metadata: {
            flow: "paid_signup",
            email: "wh-paid@sceneflow.ai",
            passwordHash: "salt:hashed",
            plan: "growth",
            credits: "45",
            workspaceName: "Growth WH Studio",
            playbookType: "agency",
          },
        },
      },
    });
    const stripeSecret = "whsec_test_19";
    const sig = computeStripeTestSignature(rawBody, stripeSecret);
    const res = await handleStripeWebhook(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": sig },
        body: rawBody,
      }),
      { db, webhookSecret: stripeSecret },
    );
    expect(res.status).toBe(200);
    const payload = (await res.json()) as { creditBalance: number; received: boolean };
    expect(payload.received).toBe(true);
    expect(payload.creditBalance).toBe(45);

    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "wh-paid@sceneflow.ai"));
    expect(user).toBeDefined();
  });
});
