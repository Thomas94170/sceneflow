# 15: Stripe Subscriptions, Credit Ledger & Atomic Deduction

**Module:** Publishing, Ingestion & Billing
**Blocked by:** 02, 07
**Status:** ready-for-agent

**What to build:**
`/settings/billing` — Stripe Checkout & Customer Portal, idempotent Stripe webhook handler, and atomic credit balance deduction (`workspaces.credit_balance` + `credit_ledger`) with rollback on render failure.

**Acceptance criteria:**
- [ ] Duplicate Stripe webhook `event.id` is processed at most once (idempotency verified in integration test).
- [ ] Successful subscription/renewal sends a confirmation email via **Resend**.
- [ ] Concurrent render requests cannot drive `credit_balance` negative (atomic SQL `UPDATE ... WHERE credit_balance >= cost`).
- [ ] Failed render job refunds credits in `credit_ledger` and restores `workspaces.credit_balance`.
