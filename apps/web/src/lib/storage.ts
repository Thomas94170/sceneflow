export interface StorageCleaner {
  deleteObject(url: string): Promise<void>;
}

export class InMemoryStorageCleaner implements StorageCleaner {
  public readonly deletedUrls: string[] = [];

  async deleteObject(url: string): Promise<void> {
    this.deletedUrls.push(url);
  }
}

export function getStorageCleaner(): StorageCleaner {
  // Real R2 S3Client.deleteObject will plug in when R2 credentials are configured
  return new InMemoryStorageCleaner();
}
