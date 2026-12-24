import { NextResponse } from "next/server";
import {
  createCharacter,
  deleteCharacterForWorkspace,
  isWorkspaceMember,
  listCharactersByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { createDefaultProviderRouter, type ProviderRouter, type ProviderTier } from "@sceneflow/provider-router";
import { getRuntimeDb } from "./db-runtime";
import { getStorageCleaner, type StorageCleaner } from "./storage";
import { isValidUuid } from "./validation";

interface LibraryDeps {
  db?: DrizzleDb;
  router?: ProviderRouter;
  storageCleaner?: StorageCleaner;
}

export async function handleListCharacters(req: Request, deps: LibraryDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const characters = await listCharactersByWorkspace(db, workspaceId);
    return NextResponse.json({ characters }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list characters" },
      { status: 500 },
    );
  }
}

export async function handleCreateCharacter(req: Request, deps: LibraryDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      name?: string;
      prompt?: string;
      language?: string;
      tier?: ProviderTier;
      isRealLikeness?: boolean;
      realVoiceRefUrl?: string;
      realPhotoUrl?: string;
      consentVerificationUrl?: string;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (!body.workspaceId || !userId || !body.name || !body.prompt) {
      return NextResponse.json({ error: "workspaceId, userId, name, and prompt are required" }, { status: 400 });
    }

    const usesRealLikeness = Boolean(body.isRealLikeness || body.realVoiceRefUrl || body.realPhotoUrl);
    if (usesRealLikeness && !body.consentVerificationUrl) {
      return NextResponse.json(
        { error: "Verified consent (consentVerificationUrl) is required for real voice or photo uploads" },
        { status: 403 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const router = deps.router ?? createDefaultProviderRouter();
    const tier = body.tier ?? "open_source";
    const imageProvider = router.getCharacterImageProvider(tier);
    const voiceProvider = router.getVoiceProvider(tier);

    const sheet = body.realPhotoUrl
      ? { baseImageUrl: body.realPhotoUrl, pulidEmbeddingRef: "real_likeness_verified" }
      : await imageProvider.generateCharacterSheet({ prompt: body.prompt });
    const voicePreview = await voiceProvider.synthesize({
      text: `Hello, I am ${body.name}.`,
      language: body.language ?? "en",
      voiceRefUrl: body.realVoiceRefUrl,
    });

    const character = await createCharacter(db, {
      workspaceId: body.workspaceId,
      name: body.name,
      baseImageUrl: sheet.baseImageUrl,
      pulidEmbeddingRef: sheet.pulidEmbeddingRef,
      consentVerificationUrl: body.consentVerificationUrl ?? null,
      voiceProviderConfig: {
        providerId: voiceProvider.id,
        tier,
        language: body.language ?? "en",
        previewAudioUrl: voicePreview.audioUrl,
      },
    });

    return NextResponse.json({ character }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create character" },
      { status: 400 },
    );
  }
}

export async function handleDeleteCharacter(req: Request, characterId: string, deps: LibraryDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !characterId || !isValidUuid(workspaceId) || !isValidUuid(characterId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and characterId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const deleted = await deleteCharacterForWorkspace(db, characterId, workspaceId);
    if (!deleted) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    const cleaner = deps.storageCleaner ?? getStorageCleaner();
    await cleaner.deleteObject(deleted.baseImageUrl);

    return NextResponse.json({ deletedId: deleted.id }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete character" },
      { status: 500 },
    );
  }
}
