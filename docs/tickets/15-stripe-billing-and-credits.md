# 15: Stripe Subscriptions, Credit Ledger & Atomic Deduction

**Module:** Publishing, Ingestion & Billing
**Blocked by:** 02, 07
**Status:** ready-for-agent

**What to build:**
`/settings/billing` — Stripe Checkout & Customer Portal, idempotent Stripe webhook handler, and atomic credit balance deduction (`workspaces.credit_balance` + `credit_ledger`) with rollback on render failure.

**Acceptance criteria:**
- [ ] Duplicate Stripe webhook `event.id` is processed at most once (idempotency verified in integration test).
- [ ] Subscription/renewal DB updates (workspace plan/status, `credit_balance`, `credit_ledger`, `stripe_event_id`) execute inside a **single atomic DB transaction**.
- [ ] Successful subscription/renewal sends a confirmation email via **Resend** using `sendEmailBestEffort` (non-blocking: an email delivery/sandbox failure never rolls back or fails the subscription/webhook).
- [ ] Concurrent render requests cannot drive `credit_balance` negative (atomic SQL `UPDATE ... WHERE credit_balance >= cost`).
- [ ] Failed render job refunds credits in `credit_ledger` and restores `workspaces.credit_balance`.
- [ ] **Reliability guardrails**: rate limiting (`429`) + anti-double-click `idempotencyKey` on Stripe Checkout creation, bounded retries (`maxAttempts = 3` on transient Stripe/Resend errors), and zero infinite retry loops on invalid webhook signatures (`400`).
