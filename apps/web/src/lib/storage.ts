import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";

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
