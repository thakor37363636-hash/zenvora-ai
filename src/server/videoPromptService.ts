import type {
  VideoAspectRatio,
  VideoPromptClip,
  VideoPromptPackage,
  VideoStyle,
} from '../shared/types.ts';
import { generateRoutedJsonText } from './gemini.ts';
import { isOpenRouterAvailable, isProviderConfigured, isProviderInCooldown } from './modelRouter.ts';
import {
  buildDeterministicVideoPromptPackage,
  buildPlatformPromptsForClip,
  buildSrtSubtitlesFromClips,
  inferVideoPromptOptions,
  type VideoPromptGenerateInput,
} from './videoPromptGenerator.ts';

export interface GenerateVideoPromptPackageOptions extends VideoPromptGenerateInput {
  preferLlm?: boolean;
  budgetExceeded?: boolean;
  budgetReason?: string;
  parentSignal?: AbortSignal;
}

export interface VideoPromptGenerationResult {
  promptPackage: VideoPromptPackage;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

function parseJsonFromLlmOutput(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(candidate.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function generateVideoPromptPackage(
  options: GenerateVideoPromptPackageOptions
): Promise<VideoPromptGenerationResult> {
  const started = Date.now();
  const basePackage = buildDeterministicVideoPromptPackage(options);
  const resolved = inferVideoPromptOptions(options);

  const geminiReady = isProviderConfigured('gemini') && !isProviderInCooldown('gemini');
  const openRouterReady = isOpenRouterAvailable();
  const shouldUseLlm =
    options.preferLlm !== false &&
    !options.budgetExceeded &&
    (geminiReady || openRouterReady);

  if (!shouldUseLlm) {
    const fallbackReason = options.budgetExceeded
      ? options.budgetReason || 'Workspace daily LLM budget reached; using zero-cost local generator.'
      : options.preferLlm === false
      ? undefined
      : 'No external LLM provider active; using zero-cost local video director.';

    return {
      promptPackage: {
        ...basePackage,
        ...(fallbackReason ? { fallbackReason } : {}),
      },
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Math.max(1, Date.now() - started),
    };
  }

  const systemInstruction = [
    'You are the VISHWA AI Video Prompt Director.',
    'Transform the user topic, story, or cartoon scene (in Gujarati, Hindi, or English) into a JSON array of copy-ready video-generation clip prompts formatted for Kling, Luma, Runway, and Pika.',
    'All visual generation prompts MUST be written in vivid, concrete English (because Kling/Luma/Runway/Pika render best with English visual descriptions), while `title` and `narrationOrContext` MUST be in the user requested language.',
    'NEVER claim an MP4 file was created. Output ONLY valid JSON matching the exact schema.',
  ].join(' ');

  const userPrompt = JSON.stringify({
    topic: options.topic.trim(),
    outputLanguage: resolved.language,
    style: resolved.style,
    aspectRatio: resolved.aspectRatio,
    durationPerClipSeconds: resolved.durationPerClip,
    clipCount: resolved.clipCount,
    targetPlatform: resolved.targetPlatform,
    requiredJsonSchema: {
      clips: [
        {
          clipNumber: 1,
          title: 'string in target language',
          sceneVisual: 'rich visual scene description in English (30-55 words)',
          cameraMovement: 'explicit camera movement in English',
          lighting: 'explicit lighting and color atmosphere in English',
          narrationOrContext: 'story beat or caption line in user language',
          klingPrompt: 'optional tailored Kling prompt in English',
          lumaPrompt: 'optional tailored Luma prompt in English',
          runwayPrompt: 'optional tailored Runway prompt in English',
          pikaPrompt: 'optional tailored Pika prompt in English',
          negativePrompt: 'artifacts to avoid',
        },
      ],
    },
  });

  try {
    const routed = await generateRoutedJsonText({
      systemInstruction,
      userPrompt,
      parentSignal: options.parentSignal,
    });

    const parsed = parseJsonFromLlmOutput(routed.text);
    const rawClips = Array.isArray(parsed?.clips) ? parsed.clips : null;
    if (!rawClips || rawClips.length === 0) {
      throw new Error('LLM returned invalid or empty video clip JSON.');
    }

    const normalizedClips: VideoPromptClip[] = [];
    for (let i = 0; i < Math.min(8, rawClips.length); i++) {
      const item = rawClips[i] as Record<string, unknown>;
      const fallbackClip = basePackage.clips[i % basePackage.clips.length];

      const sceneVisual =
        typeof item.sceneVisual === 'string' && item.sceneVisual.trim().length >= 12
          ? item.sceneVisual.trim()
          : fallbackClip.prompt;
      const cameraMovement =
        typeof item.cameraMovement === 'string' && item.cameraMovement.trim()
          ? item.cameraMovement.trim()
          : fallbackClip.cameraMovement;
      const lighting =
        typeof item.lighting === 'string' && item.lighting.trim()
          ? item.lighting.trim()
          : fallbackClip.lighting;
      const style: VideoStyle = resolved.style;
      const aspectRatio: VideoAspectRatio = resolved.aspectRatio;
      const durationSec = resolved.durationPerClip;

      const synthesized = buildPlatformPromptsForClip({
        sceneDescription: sceneVisual,
        cameraMovement,
        lighting,
        style,
        aspectRatio,
        durationSec,
        clipIndex: i,
      });

      const ensureParams = (candidate: unknown, fallbackStr: string): string => {
        if (typeof candidate !== 'string' || candidate.trim().length < 18) {
          return fallbackStr;
        }
        const trimmed = candidate.trim();
        return trimmed;
      };

      normalizedClips.push({
        clipNumber: i + 1,
        title:
          typeof item.title === 'string' && item.title.trim()
            ? item.title.trim()
            : fallbackClip.title,
        durationSec,
        aspectRatio,
        style,
        cameraMovement,
        lighting,
        narrationOrContext:
          typeof item.narrationOrContext === 'string' && item.narrationOrContext.trim()
            ? item.narrationOrContext.trim()
            : fallbackClip.narrationOrContext,
        prompt: synthesized.masterPrompt,
        platformPrompts: {
          kling: ensureParams(item.klingPrompt, synthesized.platformPrompts.kling),
          luma: ensureParams(item.lumaPrompt, synthesized.platformPrompts.luma),
          runway: ensureParams(item.runwayPrompt, synthesized.platformPrompts.runway),
          pika: ensureParams(item.pikaPrompt, synthesized.platformPrompts.pika),
        },
        negativePrompt:
          typeof item.negativePrompt === 'string' && item.negativePrompt.trim()
            ? item.negativePrompt.trim()
            : synthesized.negativePrompt,
      });
    }

    return {
      promptPackage: {
        ...basePackage,
        clipCount: normalizedClips.length,
        totalDurationSec: normalizedClips.reduce((acc, c) => acc + c.durationSec, 0),
        clips: normalizedClips,
        srtSubtitles: buildSrtSubtitlesFromClips(normalizedClips),
        providerUsed: routed.providerUsed,
        modelUsed: routed.modelUsed,
        routeKind: 'llm',
        fallbackUsed: routed.fallbackUsed,
        ...(routed.fallbackReason ? { fallbackReason: routed.fallbackReason } : {}),
      },
      inputTokens: routed.inputTokens,
      outputTokens: routed.outputTokens,
      estimatedCostUsd: routed.estimatedCostUsd,
      latencyMs: Math.max(1, Date.now() - started),
    };
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'External LLM unavailable; zero-cost local prompt director used.';
    return {
      promptPackage: {
        ...basePackage,
        providerUsed: 'local-fallback',
        modelUsed: 'vishwa-local-video-director-v1',
        routeKind: 'local',
        fallbackUsed: true,
        fallbackReason: reason,
      },
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Math.max(1, Date.now() - started),
    };
  }
}
