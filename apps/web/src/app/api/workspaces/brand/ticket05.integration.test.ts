import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import { handleGetWorkspaceBrand, handleUpdateWorkspaceBrand } from "@/lib/brand-handlers";
import { handleCreateCharacter } from "@/lib/library-handlers";

describe("Ticket 05 — Brand Kit, Multi-Script Assets & Consent/C2PA Guardrails (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let wsId: string;
  let foreignWsId: string;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const wsA = await createWorkspaceWithPlaybook(db, {
      name: "Brand WS",
      playbookType: "agency",
      ownerUserId: "brand_owner",
    });
    const wsB = await createWorkspaceWithPlaybook(db, {
      name: "Other WS",
      playbookType: "creator",
      ownerUserId: "other_owner",
    });
    wsId = wsA.workspace.id;
    foreignWsId = wsB.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("updates and reads brand_kit_json + c2pa_enabled in Postgres, rejecting foreign access", async () => {
    const patchRes = await handleUpdateWorkspaceBrand(
      new Request("http://localhost/api/workspaces/brand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: "brand_owner",
          c2paEnabled: false,
          brandKit: {
            primaryColor: "#111827",
            accentColor: "#10b981",
            fontFamily: "Noto Sans SC",
            rtlFontFamily: "Noto Sans Arabic",
            logoUrl: "https://r2.sceneflow.local/logo.png",
            brollAssetUrls: ["https://r2.sceneflow.local/broll1.mp4"],
          },
        }),
      }),
      { db },
    );
    expect(patchRes.status).toBe(200);

    const getRes = await handleGetWorkspaceBrand(
      new Request(`http://localhost/api/workspaces/brand?workspaceId=${wsId}&userId=brand_owner`),
      { db },
    );
    expect(getRes.status).toBe(200);
    const data = (await getRes.json()) as {
      c2paEnabled: boolean;
      brandKit: { fontFamily: string; rtlFontFamily: string };
    };
    expect(data.c2paEnabled).toBe(false);
    expect(data.brandKit.fontFamily).toBe("Noto Sans SC");
    expect(data.brandKit.rtlFontFamily).toBe("Noto Sans Arabic");

    const forbidden = await handleUpdateWorkspaceBrand(
      new Request("http://localhost/api/workspaces/brand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: foreignWsId,
          userId: "brand_owner",
          brandKit: { primaryColor: "#000000" },
        }),
      }),
      { db },
    );
    expect(forbidden.status).toBe(403);
  });

  it("blocks real voice/photo upload (403) without consentVerificationUrl and allows when provided", async () => {
    const blockedRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: "brand_owner",
          name: "Real CEO",
          prompt: "CEO portrait",
          realPhotoUrl: "https://r2.sceneflow.local/ceo.jpg",
        }),
      }),
      { db },
    );
    expect(blockedRes.status).toBe(403);

    const allowedRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: "brand_owner",
          name: "Real CEO Verified",
          prompt: "CEO portrait",
          realPhotoUrl: "https://r2.sceneflow.local/ceo.jpg",
          consentVerificationUrl: "https://r2.sceneflow.local/consent-video.mp4",
        }),
      }),
      { db },
    );
    expect(allowedRes.status).toBe(201);
    const { character } = (await allowedRes.json()) as { character: { id: string } };
    const [row] = await db
      .select()
      .from(schema.libraryCharacters)
      .where(eq(schema.libraryCharacters.id, character.id));
    expect(row.consentVerificationUrl).toBe("https://r2.sceneflow.local/consent-video.mp4");
  });
});
