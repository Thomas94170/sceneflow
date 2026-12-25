import { handleListSessions } from "./sessions-handlers";

jest.mock("@sceneflow/db", () => ({
  isWorkspaceMember: jest.fn(async (_db: unknown, workspaceId: string, userId: string) => {
    return workspaceId === "11111111-1111-4111-8111-111111111111" && userId === "user-1";
  }),
  listProjectsByWorkspace: jest.fn(async (_db: unknown, workspaceId: string) => {
    if (workspaceId !== "11111111-1111-4111-8111-111111111111") return [];
    return [
      {
        id: "proj-1",
        workspaceId,
        title: "AI Fact-Check Launch",
        status: "draft",
        createdAt: new Date("2026-12-25T10:00:00Z"),
        sceneGraphJson: {
          aspectRatio: "9:16",
          appId: "fact-check-breakdown",
          segments: [{ spokenText: "Compare 2026 AI video benchmarks with cited sources." }],
        },
      },
    ];
  }),
}));

describe("Ticket 19 — /api/sessions RBAC & workspace isolation", () => {
  it("returns 400 when workspaceId or userId is missing", async () => {
    const req = new Request("http://localhost/api/sessions");
    const res = await handleListSessions(req, { db: {} as never });
    expect(res.status).toBe(400);
  });

  it("returns 403 when user is not a member of the workspace", async () => {
    const req = new Request(
      "http://localhost/api/sessions?workspaceId=11111111-1111-4111-8111-111111111111&userId=intruder",
    );
    const res = await handleListSessions(req, { db: {} as never });
    expect(res.status).toBe(403);
  });

  it("returns workspace-scoped sessions for an authorized member", async () => {
    const req = new Request(
      "http://localhost/api/sessions?workspaceId=11111111-1111-4111-8111-111111111111&userId=user-1",
    );
    const res = await handleListSessions(req, { db: {} as never });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { sessions: Array<{ id: string; title: string; appId: string }> };
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0]?.title).toBe("AI Fact-Check Launch");
    expect(data.sessions[0]?.appId).toBe("fact-check-breakdown");
  });
});
