import {
  getSavedMediaLimitForPlan,
  handleDeleteSavedMedia,
  handleListSavedMedia,
  handleSaveMedia,
} from "./saved-media-handlers";

const WS_ID = "11111111-1111-4111-8111-111111111111";

const mockSaved = new Map<
  string,
  Array<{
    id: string;
    workspaceId: string;
    provider: "pixabay" | "unsplash";
    externalId: string;
    mediaType: "video" | "image";
    title: string;
    previewUrl: string;
    thumbnailUrl: string | null;
    aspectRatio: string;
    createdAt: Date;
  }>
>();

let mockPlanTier: "starter" | "growth" | "agency" = "starter";

jest.mock("@sceneflow/db", () => ({
  isWorkspaceMember: jest.fn(async (_db: unknown, workspaceId: string, userId: string) => {
    return workspaceId === WS_ID && userId === "user-1";
  }),
  getWorkspaceById: jest.fn(async (_db: unknown, workspaceId: string) => {
    if (workspaceId !== WS_ID) return null;
    return { id: WS_ID, planTier: mockPlanTier };
  }),
  listSavedMediaByWorkspace: jest.fn(async (_db: unknown, workspaceId: string) => {
    return mockSaved.get(workspaceId) ?? [];
  }),
  saveMediaToWorkspace: jest.fn(
    async (
      _db: unknown,
      input: {
        workspaceId: string;
        provider: "pixabay" | "unsplash";
        externalId: string;
        mediaType: "video" | "image";
        title: string;
        previewUrl: string;
        thumbnailUrl?: string | null;
        aspectRatio?: string;
      },
    ) => {
      const list = mockSaved.get(input.workspaceId) ?? [];
      const existing = list.find(
        (x) => x.provider === input.provider && x.externalId === input.externalId,
      );
      if (existing) return existing;
      const item = {
        id: `saved-${list.length + 1}`,
        workspaceId: input.workspaceId,
        provider: input.provider,
        externalId: input.externalId,
        mediaType: input.mediaType,
        title: input.title,
        previewUrl: input.previewUrl,
        thumbnailUrl: input.thumbnailUrl ?? null,
        aspectRatio: input.aspectRatio ?? "16:9",
        createdAt: new Date(),
      };
      list.push(item);
      mockSaved.set(input.workspaceId, list);
      return item;
    },
  ),
  deleteSavedMediaFromWorkspace: jest.fn(
    async (_db: unknown, workspaceId: string, savedMediaId: string) => {
      const list = mockSaved.get(workspaceId) ?? [];
      const next = list.filter((x) => x.id !== savedMediaId);
      mockSaved.set(workspaceId, next);
      return next.length !== list.length;
    },
  ),
}));

describe("Ticket 20a+ — Saved Pixabay/Unsplash Media & Plan Quotas", () => {
  beforeEach(() => {
    mockSaved.clear();
    mockPlanTier = "starter";
  });

  it("enforces plan quotas: starter=10, growth=50, agency=500", () => {
    expect(getSavedMediaLimitForPlan("starter")).toBe(10);
    expect(getSavedMediaLimitForPlan("growth")).toBe(50);
    expect(getSavedMediaLimitForPlan("agency")).toBe(500);
  });

  it("rejects unauthorized workspace access with 403", async () => {
    const req = new Request(`http://localhost/api/library/saved-media?workspaceId=${WS_ID}&userId=intruder`);
    const res = await handleListSavedMedia(req, { db: {} as never });
    expect(res.status).toBe(403);
  });

  it("saves stock media URLs without storing files and blocks when Starter limit (10) is reached", async () => {
    for (let i = 1; i <= 10; i++) {
      const req = new Request("http://localhost/api/library/saved-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: WS_ID,
          userId: "user-1",
          provider: "pixabay",
          externalId: `pix-${i}`,
          mediaType: "video",
          title: `Pixabay Clip ${i}`,
          previewUrl: `https://cdn.pixabay.com/video/${i}.mp4`,
        }),
      });
      const res = await handleSaveMedia(req, { db: {} as never });
      expect(res.status).toBe(201);
    }

    // Re-saving an existing item is idempotent even at limit
    const dupReq = new Request("http://localhost/api/library/saved-media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        provider: "pixabay",
        externalId: "pix-1",
        mediaType: "video",
        title: "Pixabay Clip 1",
        previewUrl: "https://cdn.pixabay.com/video/1.mp4",
      }),
    });
    const dupRes = await handleSaveMedia(dupReq, { db: {} as never });
    expect(dupRes.status).toBe(200);

    // 11th distinct item is blocked on Starter
    const overReq = new Request("http://localhost/api/library/saved-media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        provider: "unsplash",
        externalId: "uns-11",
        mediaType: "image",
        title: "Unsplash Photo 11",
        previewUrl: "https://images.unsplash.com/photo-11",
      }),
    });
    const overRes = await handleSaveMedia(overReq, { db: {} as never });
    expect(overRes.status).toBe(403);
    const overData = (await overRes.json()) as { code?: string };
    expect(overData.code).toBe("PLAN_LIMIT_REACHED");
  });

  it("deletes saved media and frees a slot", async () => {
    const createReq = new Request("http://localhost/api/library/saved-media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        provider: "pixabay",
        externalId: "pix-99",
        mediaType: "video",
        title: "Clip 99",
        previewUrl: "https://cdn.pixabay.com/video/99.mp4",
      }),
    });
    await handleSaveMedia(createReq, { db: {} as never });

    const delReq = new Request(
      `http://localhost/api/library/saved-media?workspaceId=${WS_ID}&userId=user-1&id=saved-1`,
      { method: "DELETE" },
    );
    const delRes = await handleDeleteSavedMedia(delReq, { db: {} as never });
    expect(delRes.status).toBe(200);

    const listReq = new Request(`http://localhost/api/library/saved-media?workspaceId=${WS_ID}&userId=user-1`);
    const listRes = await handleListSavedMedia(listReq, { db: {} as never });
    const listData = (await listRes.json()) as { items: unknown[]; count: number };
    expect(listData.count).toBe(0);
    expect(listData.items).toHaveLength(0);
  });
});
