import {
  PGlite,
  vector,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  type DrizzleDb,
} from "@sceneflow/db";
import { handleCreateProject } from "@/lib/project-handlers";
import { handlePresignUpload, MAX_VIDEO_UPLOAD_BYTES } from "@/lib/upload-handlers";

describe("Ticket 08b — Video Upload Presign & Avatar Medallion PiP (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket08b";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "PiP Medallion Workspace",
      playbookType: "creator",
      ownerUserId,
    });
    workspaceId = created.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("issues presigned upload URL for valid mp4 and initializes project with PiP medallion", async () => {
    const presignRes = await handlePresignUpload(
      new Request("http://localhost:3005/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          fileName: "product-demo.mp4",
          contentType: "video/mp4",
          fileSizeBytes: 5 * 1024 * 1024,
          durationSec: 45,
        }),
      }),
      { db },
    );

    expect(presignRes.status).toBe(201);
    const signed = (await presignRes.json()) as { key: string; uploadUrl: string; publicUrl: string };
    expect(signed.key).toContain(`uploads/${workspaceId}/`);
    expect(signed.publicUrl).toContain("http://localhost:3005/api/uploads/local");

    const projRes = await handleCreateProject(
      new Request("http://localhost:3005/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Screencast with Avatar Medallion",
          briefText: "Watch how fast this works! Here is the full walkthrough.",
          characterId: "char-1",
          backgroundVideoUrl: signed.publicUrl,
        }),
      }),
      { db },
    );

    expect(projRes.status).toBe(201);
    const projBody = (await projRes.json()) as {
      sceneGraph: {
        segments: Array<{
          brollMediaUrl?: string;
          backgroundAudioMode?: string;
          avatarOverlay?: { enabled: boolean; shape: string; position: string; size: string };
        }>;
      };
    };

    expect(projBody.sceneGraph.segments[0].brollMediaUrl).toBe(signed.publicUrl);
    expect(projBody.sceneGraph.segments[0].backgroundAudioMode).toBe("duck_20db");
    expect(projBody.sceneGraph.segments[0].avatarOverlay).toMatchObject({
      enabled: true,
      shape: "circle",
      position: "bottom-right",
      size: "M",
    });
  });

  it("rejects unsupported extension, oversized file (>100MB), and >3min duration with 400", async () => {
    const badExt = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          fileName: "malware.exe",
          fileSizeBytes: 1024,
        }),
      }),
      { db },
    );
    expect(badExt.status).toBe(400);

    const tooBig = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          fileName: "huge.mp4",
          fileSizeBytes: MAX_VIDEO_UPLOAD_BYTES + 1,
        }),
      }),
      { db },
    );
    expect(tooBig.status).toBe(400);

    const tooLong = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          fileName: "long.mov",
          fileSizeBytes: 1024,
          durationSec: 240,
        }),
      }),
      { db },
    );
    expect(tooLong.status).toBe(400);
  });

  it("rejects foreign user with 403", async () => {
    const res = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "intruder",
          fileName: "demo.mp4",
          fileSizeBytes: 1024,
        }),
      }),
      { db },
    );
    expect(res.status).toBe(403);
  });
});
