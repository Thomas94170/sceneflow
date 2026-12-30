import { createHash, createHmac } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export interface StorageCleaner {
  deleteObject(url: string): Promise<void>;
}

export class InMemoryStorageCleaner implements StorageCleaner {
  public readonly deletedUrls: string[] = [];

  async deleteObject(url: string): Promise<void> {
    this.deletedUrls.push(url);
  }
}

export class R2StorageCleaner implements StorageCleaner {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(config: {
    accountId: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucketName: string;
  }) {
    this.bucket = config.bucketName;
    this.s3 = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async deleteObject(url: string): Promise<void> {
    const key = extractR2ObjectKey(url);
    if (!key) return;
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

export function extractR2ObjectKey(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/^\/+/, "") || null;
  } catch {
    return url.replace(/^\/+/, "") || null;
  }
}

export function getStorageCleaner(): StorageCleaner {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME ?? "sceneflow-media";

  if (accountId && accessKeyId && secretAccessKey) {
    return new R2StorageCleaner({ accountId, accessKeyId, secretAccessKey, bucketName });
  }
  return new InMemoryStorageCleaner();
}

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY,
  );
}

export async function uploadDataUrlToR2(
  dataUrl: string,
  key: string,
): Promise<string> {
  if (!dataUrl.startsWith("data:") || !isR2Configured()) return dataUrl;
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return dataUrl;
  const contentType = match[1];
  const buffer = Buffer.from(match[2], "base64");

  const accountId = process.env.R2_ACCOUNT_ID!;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID!;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY!;
  const bucketName = process.env.R2_BUCKET_NAME ?? "sceneflow-media";

  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  await s3.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return createR2PresignedUrl({
    method: "GET",
    key,
    expiresInSec: 3600,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
  });
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string): string {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

/** Generate an AWS SigV4 presigned PUT or GET URL for Cloudflare R2 without external dependencies. */
export function createR2PresignedUrl(input: {
  method: "PUT" | "GET";
  key: string;
  expiresInSec?: number;
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucketName?: string;
}): string {
  const accountId = input.accountId ?? process.env.R2_ACCOUNT_ID ?? "";
  const accessKeyId = input.accessKeyId ?? process.env.R2_ACCESS_KEY_ID ?? "";
  const secretAccessKey = input.secretAccessKey ?? process.env.R2_SECRET_ACCESS_KEY ?? "";
  const bucketName = input.bucketName ?? process.env.R2_BUCKET_NAME ?? "sceneflow-media";
  const expiresInSec = input.expiresInSec ?? 900;

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const cleanKey = input.key.replace(/^\/+/, "");
  const canonicalUri = `/${bucketName}/${cleanKey.split("/").map(encodeURIComponent).join("/")}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const queryParams = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresInSec),
    "X-Amz-SignedHeaders": "host",
  });
  queryParams.sort();
  const canonicalQuery = queryParams.toString();

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    input.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, "auto");
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/** Re-sign an R2 URL if it points to our private R2 endpoint, so expired signed URLs stay readable. */
export function refreshR2SignedUrlIfNeeded(url: string, expiresInSec = 86400): string {
  if (!url || !isR2Configured()) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith(".r2.cloudflarestorage.com")) return url;
    const bucket = process.env.R2_BUCKET_NAME ?? "sceneflow-media";
    const prefix = `/${bucket}/`;
    if (!parsed.pathname.startsWith(prefix)) return url;
    const key = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (!key) return url;
    return createR2PresignedUrl({ method: "GET", key, expiresInSec });
  } catch {
    return url;
  }
}
