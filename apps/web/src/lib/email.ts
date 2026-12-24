import { Resend } from "resend";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
}

export interface EmailProvider {
  send(input: SendEmailInput): Promise<{ id: string }>;
}

export class ResendEmailProvider implements EmailProvider {
  private readonly client: Resend;
  private readonly from: string;

  constructor(apiKey: string, from = process.env.RESEND_FROM_EMAIL ?? "noreply@sceneflow.ai") {
    this.client = new Resend(apiKey);
    this.from = from;
  }

  async send(input: SendEmailInput): Promise<{ id: string }> {
    const { data, error } = await this.client.emails.send({
      from: this.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });
    if (error || !data) {
      throw new Error(error?.message ?? "Resend email delivery failed");
    }
    return { id: data.id };
  }
}

export class InMemoryEmailProvider implements EmailProvider {
  public readonly sent: SendEmailInput[] = [];

  async send(input: SendEmailInput): Promise<{ id: string }> {
    this.sent.push(input);
    return { id: `mock_${this.sent.length}` };
  }
}

export interface EmailSendResult {
  sent: boolean;
  id?: string;
  error?: string;
}

export async function sendEmailBestEffort(
  provider: EmailProvider,
  input: SendEmailInput,
): Promise<EmailSendResult> {
  try {
    const { id } = await provider.send(input);
    return { sent: true, id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Email delivery failed";
    console.warn(`[email] Non-blocking delivery failure for ${input.to}: ${message}`);
    return { sent: false, error: message };
  }
}

let cachedEmailProvider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (cachedEmailProvider) return cachedEmailProvider;
  const apiKey = process.env.RESEND_API_KEY;
  cachedEmailProvider =
    process.env.EMAIL_PROVIDER === "memory" || !apiKey
      ? new InMemoryEmailProvider()
      : new ResendEmailProvider(apiKey);
  return cachedEmailProvider;
}
