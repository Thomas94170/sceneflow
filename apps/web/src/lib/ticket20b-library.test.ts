import {
  STARTER_VOICES,
  VOICE_LANGUAGES,
  filterStarterVoices,
} from "./starter-voices";
import {
  handleCreateUserFile,
  handleDeleteUserFile,
  handleListUserFiles,
} from "./user-files-handlers";

const WS_ID = "11111111-1111-4111-8111-111111111111";

const mockUserFiles = new Map<
  string,
  Array<{
    id: string;
    workspaceId: string;
    title: string;
    mediaType: "video" | "image" | "audio";
    fileUrl: string;
    fileSizeBytes: number;
    createdAt: Date;
  }>
>();

jest.mock("@sceneflow/db", () => ({
  isWorkspaceMember: jest.fn(async (_db: unknown, workspaceId: string, userId: string) => {
    return workspaceId === WS_ID && userId === "user-1";
  }),
  listUserFilesByWorkspace: jest.fn(async (_db: unknown, workspaceId: string) => {
    return mockUserFiles.get(workspaceId) ?? [];
  }),
  createUserFileRecord: jest.fn(
    async (
      _db: unknown,
      input: {
        workspaceId: string;
        title: string;
        mediaType: "video" | "image" | "audio";
        fileUrl: string;
        fileSizeBytes?: number;
      },
    ) => {
      const list = mockUserFiles.get(input.workspaceId) ?? [];
      const row = {
        id: `file-${list.length + 1}`,
        workspaceId: input.workspaceId,
        title: input.title,
        mediaType: input.mediaType,
        fileUrl: input.fileUrl,
        fileSizeBytes: input.fileSizeBytes ?? 0,
        createdAt: new Date(),
      };
      list.push(row);
      mockUserFiles.set(input.workspaceId, list);
      return row;
    },
  ),
  deleteUserFileRecord: jest.fn(
    async (_db: unknown, workspaceId: string, fileId: string) => {
      const list = mockUserFiles.get(workspaceId) ?? [];
      const next = list.filter((f) => f.id !== fileId);
      mockUserFiles.set(workspaceId, next);
      return next.length !== list.length;
    },
  ),
}));

describe("Ticket 20b — 10 Starter Voices (EN/FR/AR/ZH/ES x M/F)", () => {
  it("provides exactly 10 starter voices: 1 male and 1 female per language", () => {
    expect(VOICE_LANGUAGES).toEqual(["en", "fr", "ar", "zh", "es"]);
    expect(STARTER_VOICES).toHaveLength(10);

    for (const lang of VOICE_LANGUAGES) {
      const inLang = STARTER_VOICES.filter((v) => v.language === lang);
      expect(inLang).toHaveLength(2);
      expect(inLang.some((v) => v.gender === "male")).toBe(true);
      expect(inLang.some((v) => v.gender === "female")).toBe(true);
    }
  });

  it("filters starter voices by language, gender, and query", () => {
    expect(filterStarterVoices({ language: "fr" })).toHaveLength(2);
    expect(filterStarterVoices({ language: "ar", gender: "female" })).toHaveLength(1);
    expect(filterStarterVoices({ gender: "male" })).toHaveLength(5);
  });
});

describe("Ticket 20b — Personal Uploaded Files (/api/library/files)", () => {
  beforeEach(() => {
    mockUserFiles.clear();
  });

  it("starts empty (0 files) for a new workspace and enforces RBAC", async () => {
    const forbiddenReq = new Request(
      `http://localhost/api/library/files?workspaceId=${WS_ID}&userId=intruder`,
    );
    const forbiddenRes = await handleListUserFiles(forbiddenReq, { db: {} as never });
    expect(forbiddenRes.status).toBe(403);

    const req = new Request(
      `http://localhost/api/library/files?workspaceId=${WS_ID}&userId=user-1`,
    );
    const res = await handleListUserFiles(req, { db: {} as never });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { files: unknown[] };
    expect(data.files).toEqual([]);
  });

  it("registers a personal uploaded video and deletes it cleanly", async () => {
    const createReq = new Request("http://localhost/api/library/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        title: "My Studio Intro.mp4",
        mediaType: "video",
        fileUrl: "https://cdn.sceneflow.dev/uploads/intro.mp4",
        fileSizeBytes: 4_200_000,
      }),
    });
    const createRes = await handleCreateUserFile(createReq, { db: {} as never });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { file: { id: string; title: string } };
    expect(created.file.title).toBe("My Studio Intro.mp4");

    const delReq = new Request(
      `http://localhost/api/library/files?workspaceId=${WS_ID}&userId=user-1&id=${created.file.id}`,
      { method: "DELETE" },
    );
    const delRes = await handleDeleteUserFile(delReq, { db: {} as never });
    expect(delRes.status).toBe(200);
  });
});
