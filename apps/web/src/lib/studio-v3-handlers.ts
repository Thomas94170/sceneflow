import { NextResponse } from "next/server";
import {
  getProjectById,
  getWorkspaceById,
  isWorkspaceMember,
  listCharactersByWorkspace,
  updateProjectSceneGraph,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  createDefaultProviderRouter,
  fetchWithBoundedRetry,
  resolvePlanExecutionPolicy,
  type ProviderRouter,
} from "@sceneflow/provider-router";
import { SceneGraphSchema, type CaptionSize, type SceneGraph } from "@sceneflow/timeline-schema";
import { withBoundedRetry } from "@sceneflow/workers";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

export interface StudioV3Deps {
  db?: DrizzleDb;
  router?: ProviderRouter;
  openRouterApiKey?: string;
  fetchFn?: typeof fetch;
  backoffMs?: number;
}

/** Synthesize voice narration for each segment (Listen & Approve gate before full video render). */
export async function handleVoicePreview(req: Request, projectId: string, deps: StudioV3Deps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      sceneGraph?: unknown;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!body.workspaceId || !userId || !isValidUuid(body.workspaceId) || !isValidUuid(projectId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and projectId are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`voice-preview:${body.workspaceId}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many voice preview requests" }, { status: 429 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const parsed = SceneGraphSchema.safeParse(body.sceneGraph ?? project.sceneGraphJson);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid SceneGraph" }, { status: 400 });
    }

    const workspace = await getWorkspaceById(db, body.workspaceId);
    const policy = resolvePlanExecutionPolicy({
      planTier: workspace?.planTier ?? "starter",
    });

    const workspaceCharacters = await listCharactersByWorkspace(db, body.workspaceId);
    const activeChar = workspaceCharacters.find((c) => c.id === parsed.data.characterId);
    const charVoiceConfig = (activeChar?.voiceProviderConfig ?? {}) as {
      providerId?: string;
      clonedVoice?: boolean;
    };
    const hasClonedVoice = Boolean(
      charVoiceConfig.clonedVoice &&
        charVoiceConfig.providerId &&
        process.env.ELEVENLABS_API_KEY,
    );

    const router = deps.router ?? createDefaultProviderRouter();
    const voiceProvider = router.getVoiceProvider(
      hasClonedVoice ? "premium" : policy.voiceTier,
    );
    const retryOpts = { maxAttempts: 3, backoffMs: deps.backoffMs ?? 0 };

    const audioTracks: Array<{ segmentId: string; role: "intro" | "body"; audioUrl: string; durationMs: number }> = [];
    let totalDurationMs = 0;
    let wordCount = 0;

    const updatedSegments = [];
    for (const seg of parsed.data.segments) {
      wordCount += seg.scriptText.split(/\s+/).filter(Boolean).length;
      const voice = await withBoundedRetry(
        () =>
          voiceProvider.synthesize({
            text: seg.scriptText,
            language: seg.language ?? parsed.data.language,
            voiceRefUrl: hasClonedVoice ? charVoiceConfig.providerId : undefined,
          }),
        retryOpts,
      );
      totalDurationMs += voice.durationMs;
      audioTracks.push({
        segmentId: seg.id,
        role: seg.role,
        audioUrl: voice.audioUrl,
        durationMs: voice.durationMs,
      });
      updatedSegments.push({ ...seg, audioUrl: voice.audioUrl });
    }

    const updatedGraph: SceneGraph = {
      ...parsed.data,
      segments: updatedSegments,
    };
    await updateProjectSceneGraph(db, projectId, updatedGraph as unknown as Record<string, unknown>);

    return NextResponse.json(
      {
        audioTracks,
        totalDurationMs,
        wordCount,
        sceneGraph: updatedGraph,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate voice preview" },
      { status: 500 },
    );
  }
}

function applyDeterministicDirectorEdit(
  graph: SceneGraph,
  prompt: string,
): { sceneGraph: SceneGraph; tasks: string[]; summary: string } {
  const lower = prompt.toLowerCase();
  let next = { ...graph, segments: graph.segments.map((s) => ({ ...s })) };
  const tasks: string[] = [];

  const sizeMatch = lower.match(/\b(xl|l|m|s)\b/);
  if (lower.includes("caption") || lower.includes("sous-titre") || lower.includes("size") || lower.includes("taille")) {
    const size = (sizeMatch ? sizeMatch[1].toUpperCase() : "L") as CaptionSize;
    next = {
      ...next,
      captionStyle: {
        size,
        xPct: next.captionStyle?.xPct ?? 50,
        yPct: next.captionStyle?.yPct ?? 72,
      },
    };
    tasks.push(`Updated caption size to ${size}`);
  }

  const introSecMatch = lower.match(/intro[^0-9]*(\d+(?:\.\d+)?)\s*s/);
  if (introSecMatch) {
    const sec = Math.max(1, Math.min(60, Number(introSecMatch[1])));
    next = { ...next, durationMode: "manual", introDurationSec: sec };
    tasks.push(`Set intro duration to ${sec}s (manual mode)`);
  }

  const targetSecMatch = lower.match(/(?:total|video|duree|duration)[^0-9]*(\d+(?:\.\d+)?)\s*s/);
  if (targetSecMatch) {
    const sec = Math.max(3, Math.min(180, Number(targetSecMatch[1])));
    next = { ...next, durationMode: "manual", targetDurationSec: sec };
    tasks.push(`Set target duration to ${sec}s`);
  }

  if (lower.includes("auto")) {
    next = { ...next, durationMode: "auto" };
    tasks.push("Switched duration mode to Auto (end when avatar finishes speaking)");
  }

  if (tasks.length === 0) {
    tasks.push(`Logged Director note: "${prompt.trim()}"`);
  }

  return {
    sceneGraph: next,
    tasks,
    summary: tasks.join(" · "),
  };
}

/** Iterative Director prompt that edits SceneGraph in-place via OpenRouter (with deterministic fallback). */
export async function handleDirectorChat(req: Request, projectId: string, deps: StudioV3Deps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      prompt?: string;
      sceneGraph?: unknown;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!body.workspaceId || !userId || !body.prompt?.trim() || !isValidUuid(body.workspaceId) || !isValidUuid(projectId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, projectId, and prompt are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`director-chat:${body.workspaceId}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many Director chat requests" }, { status: 429 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const parsed = SceneGraphSchema.safeParse(body.sceneGraph ?? project.sceneGraphJson);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid SceneGraph" }, { status: 400 });
    }

    const apiKey = deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY ?? "";
    let result = applyDeterministicDirectorEdit(parsed.data, body.prompt);

    if (apiKey) {
      try {
        const res = await fetchWithBoundedRetry(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "google/gemini-2.0-flash-001",
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "system",
                  content:
                    'You edit a SceneFlow video SceneGraph JSON. Return JSON {"summary": string, "tasks": string[], "captionSize"?: "S"|"M"|"L"|"XL", "introDurationSec"?: number, "targetDurationSec"?: number, "durationMode"?: "auto"|"manual", "introScript"?: string, "bodyScript"?: string}.',
                },
                {
                  role: "user",
                  content: `Instruction: ${body.prompt}\nCurrent intro: ${parsed.data.segments[0]?.scriptText ?? ""}\nCurrent body: ${parsed.data.segments[1]?.scriptText ?? ""}`,
                },
              ],
            }),
          },
          { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
        );
        const raw = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = raw.choices?.[0]?.message?.content;
        if (content) {
          const llm = JSON.parse(content) as {
            summary?: string;
            tasks?: string[];
            captionSize?: CaptionSize;
            introDurationSec?: number;
            targetDurationSec?: number;
            durationMode?: "auto" | "manual";
            introScript?: string;
            bodyScript?: string;
          };
          const updatedSegments = result.sceneGraph.segments.map((seg, i) => {
            if (i === 0 && llm.introScript) return { ...seg, scriptText: llm.introScript };
            if (i === 1 && llm.bodyScript) return { ...seg, scriptText: llm.bodyScript };
            return seg;
          });
          result = {
            sceneGraph: {
              ...result.sceneGraph,
              durationMode: llm.durationMode ?? result.sceneGraph.durationMode,
              introDurationSec: llm.introDurationSec ?? result.sceneGraph.introDurationSec,
              targetDurationSec: llm.targetDurationSec ?? result.sceneGraph.targetDurationSec,
              captionStyle: llm.captionSize
                ? {
                    size: llm.captionSize,
                    xPct: result.sceneGraph.captionStyle?.xPct ?? 50,
                    yPct: result.sceneGraph.captionStyle?.yPct ?? 72,
                  }
                : result.sceneGraph.captionStyle,
              segments: updatedSegments,
            },
            tasks: llm.tasks?.length ? llm.tasks : result.tasks,
            summary: llm.summary ?? result.summary,
          };
        }
      } catch {
        // Keep deterministic edit if OpenRouter fails or returns non-JSON
      }
    }

    await updateProjectSceneGraph(
      db,
      projectId,
      result.sceneGraph as unknown as Record<string, unknown>,
    );

    return NextResponse.json(
      {
        summary: result.summary,
        tasks: result.tasks,
        sceneGraph: result.sceneGraph,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to apply Director edit" },
      { status: 500 },
    );
  }
}
