import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { eq, schema, type DrizzleDb } from "@sceneflow/db";
import { sendEmailBestEffort, type EmailProvider } from "./email";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = scryptSync(password, salt, 64);
  return keyBuf.length === derived.length && timingSafeEqual(keyBuf, derived);
}

export async function signupUser(
  db: DrizzleDb,
  emailProvider: EmailProvider,
  input: { email: string; password: string; appUrl?: string },
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail.includes("@") || input.password.length < 8) {
    throw new Error("Invalid email or password (min 8 chars)");
  }

  const token = randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const user = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(schema.users)
      .values({
        email: normalizedEmail,
        passwordHash: hashPassword(input.password),
        emailVerified: false,
      })
      .returning({ id: schema.users.id, email: schema.users.email, emailVerified: schema.users.emailVerified });

    await tx.insert(schema.authTokens).values({
      userId: created.id,
      token,
      purpose: "verify_email",
      expiresAt,
    });

    return created;
  });

  const baseUrl = input.appUrl ?? "http://localhost:3005";
  const emailResult = await sendEmailBestEffort(emailProvider, {
    to: normalizedEmail,
    subject: "Verify your SceneFlow account",
    html: `<p>Welcome to SceneFlow! Click <a href="${baseUrl}/login?verify=${token}">here</a> to verify your email.</p>`,
  });

  return { user, verificationToken: token, emailSent: emailResult.sent };
}

export async function loginUser(db: DrizzleDb, input: { email: string; password: string }) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  if (!user || !verifyPassword(input.password, user.passwordHash)) {
    throw new Error("Invalid credentials");
  }

  return { id: user.id, email: user.email, emailVerified: user.emailVerified };
}

export async function requestPasswordReset(
  db: DrizzleDb,
  emailProvider: EmailProvider,
  input: { email: string; appUrl?: string },
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [user] = await db
    .select({ id: schema.users.id, email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  if (!user) {
    return { sent: true };
  }

  const token = randomBytes(24).toString("hex");
  await db.insert(schema.authTokens).values({
    userId: user.id,
    token,
    purpose: "reset_password",
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  const baseUrl = input.appUrl ?? "http://localhost:3005";
  await emailProvider.send({
    to: normalizedEmail,
    subject: "Reset your SceneFlow password",
    html: `<p>Click <a href="${baseUrl}/reset-password?token=${token}">here</a> to reset your password.</p>`,
  });

  return { sent: true, resetToken: token };
}
