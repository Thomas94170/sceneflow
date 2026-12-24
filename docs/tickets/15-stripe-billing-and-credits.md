# 15: Stripe Subscriptions, Credit Ledger & Atomic Deduction

**Module:** Publishing, Ingestion & Billing
**Blocked by:** 02, 07
**Status:** done

**What to build:**
`/settings/billing` — Stripe Checkout & Customer Portal for the 3 plans (**Starter** `$49/mo · 20 credits`, **Growth** `$129/mo · 45 credits`, **Agency** `$299/mo · 130 credits`), idempotent Stripe webhook handler, `2x` credit multiplier when **HeyGen Avatar III** is selected on Growth/Agency (`ElevenLabs` stays `1x`), optional **BYOK** (Bring Your Own Key) on Agency, and atomic credit balance deduction (`workspaces.credit_balance` + `credit_ledger`) with rollback on render failure.

**Acceptance criteria:**
- [x] Duplicate Stripe webhook `event.id` is processed at most once (idempotency verified in integration test).
- [x] Subscription/renewal DB updates (workspace plan/status, `credit_balance`, `credit_ledger`, `stripe_event_id`) execute inside a **single atomic DB transaction**.
- [x] Successful subscription/renewal sends a confirmation email via **Resend** using `sendEmailBestEffort` (non-blocking: an email delivery/sandbox failure never rolls back or fails the subscription/webhook).
- [x] Concurrent render requests cannot drive `credit_balance` negative (atomic SQL `UPDATE ... WHERE credit_balance >= cost`).
- [x] Failed render job refunds credits in `credit_ledger` and restores `workspaces.credit_balance`.
- [x] **Reliability guardrails**: rate limiting (`429`) + anti-double-click `idempotencyKey` on Stripe Checkout creation, bounded retries (`maxAttempts = 3` on transient Stripe/Resend errors), and zero infinite retry loops on invalid webhook signatures (`400`).
