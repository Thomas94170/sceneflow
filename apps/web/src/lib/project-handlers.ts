import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createProjectWithInitialVariant,
  getWorkspaceById,
  isWorkspaceMember,
  listDirectorRulesByWorkspace,
  listProjectsByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { compileSceneGraphFromBrief, type DirectorRule } from "@sceneflow/director";
import {
  SceneGraphSchema,
  type AspectRatio,
  type LanguageCode,
} from "@sceneflow/timeline-schema";
import { getRuntimeDb } from "./db-runtime";
import { isValidHttpUrl, isValidUuid } from "./validation";

interface ProjectDeps {
  db?: DrizzleDb;
}

function mapAspectRatioToVariantFormat(
  ratio: AspectRatio,
): "9:16" | "16:9" | "carousel_4_5" {
  if (ratio === "4:5") return "carousel_4_5";
  return ratio;
}

export async function handleListProjects(req: Request, deps: ProjectDeps = {}) {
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

    const projects = await listProjectsByWorkspace(db, workspaceId);
    return NextResponse.json({ projects }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list projects" },
      { status: 500 },
    );
  }
}

export async function handleCreateProject(req: Request, deps: ProjectDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      title?: string;
      briefText?: string;
      sourceUrl?: string;
      characterId?: string;
      language?: LanguageCode;
      aspectRatio?: AspectRatio;
      sceneGraph?: unknown;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (!body.workspaceId || !userId || !body.title?.trim() || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and title are required" },
        { status: 400 },
      );
    }

    const trimmedSourceUrl = body.sourceUrl?.trim();
    if (trimmedSourceUrl && !isValidHttpUrl(trimmedSourceUrl)) {
      return NextResponse.json(
        { error: "sourceUrl must be a valid http(s) URL" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, body.workspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const projectId = randomUUID();
    const rules = await listDirectorRulesByWorkspace(db, body.workspaceId);
    const activeRules: DirectorRule[] = rules.map((r) => ({
      id: r.id,
      ruleText: r.ruleText,
      source: r.source,
      isActive: r.isActive,
    }));

    const brandKit = (workspace.brandKitJson ?? {}) as { fontFamily?: string; primaryColor?: string };
    const brandTone = brandKit.fontFamily
      ? `${brandKit.fontFamily} (${brandKit.primaryColor ?? "#6366f1"})`
      : "modern, high-retention";

    let compiledSceneGraph;
    let systemPrompt = "";

    if (body.sceneGraph !== undefined) {
      const parsed = SceneGraphSchema.safeParse(body.sceneGraph);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid SceneGraph payload", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      compiledSceneGraph = parsed.data;
    } else {
      if (!body.characterId || (!body.briefText?.trim() && !body.sourceUrl?.trim())) {
        return NextResponse.json(
          { error: "characterId and either briefText or sourceUrl are required" },
          { status: 400 },
        );
      }
      const compiled = compileSceneGraphFromBrief({
        projectId,
        characterId: body.characterId,
        briefText: body.briefText ?? "",
        sourceUrl: body.sourceUrl?.trim() || undefined,
        language: body.language ?? "en",
        aspectRatio: body.aspectRatio ?? "9:16",
        playbook: workspace.playbookType,
        brandTone,
        activeRules,
      });
      compiledSceneGraph = compiled.sceneGraph;
      systemPrompt = compiled.systemPrompt;
    }

    const { project, variant } = await createProjectWithInitialVariant(db, {
      id: projectId,
      workspaceId: body.workspaceId,
      title: body.title.trim(),
      sceneGraphJson: compiledSceneGraph as unknown as Record<string, unknown>,
      format: mapAspectRatioToVariantFormat(compiledSceneGraph.aspectRatio),
    });

    return NextResponse.json(
      { project, variant, sceneGraph: compiledSceneGraph, systemPrompt },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 400 },
    );
  }
}
