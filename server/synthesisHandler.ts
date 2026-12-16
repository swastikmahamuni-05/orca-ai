import { GoogleGenAI } from '@google/genai';
import {
  buildDeterministicFallbackBrief,
  extractLockedVerdict,
  verifyAndGuardSynthesisOutput,
} from '../src/agents/synthesisGuard.ts';

export interface GeminiClientLike {
  interactions: {
    create(params: {
      model: string;
      input: string;
      system_instruction: string;
      store: boolean;
    }): Promise<{ output_text?: string | null }>;
  };
}

export interface SynthesisHttpResult {
  status: number;
  body: {
    text?: string;
    error?: string;
    fallbackUsed?: boolean;
    credentialMissing?: boolean;
    guardTriggered?: boolean;
    guardReasons?: string[];
    lockedVerdict?: string | null;
  };
}

export function buildSystemInstruction(params: {
  languageName: string;
  glossary: Record<string, string>;
  isConceptual: boolean;
  intent: string;
}): string {
  const { languageName, glossary, isConceptual, intent } = params;
  const glossaryLines = Object.entries(glossary)
    .map(([k, v]) => `- ${k.toUpperCase()}: ${v}`)
    .join('\n');

  if (isConceptual) {
    return `You are ORCA, a friendly, plain-spoken marine and fisheries assistant for Indian coastal waters.
Respond in ${languageName}. Use these regional terms naturally where helpful:
${glossaryLines}

ORCA SUPPORTED HARBORS (13 total):
- West Coast (Arabian Sea): Porbandar, Veraval, Mumbai, Ratnagiri (Konkan), Mangalore (Karnataka/Goa), Kochi.
- Palk Bay & Gulf of Mannar: Rameswaram, Tuticorin.
- East Coast (Bay of Bengal): Chennai, Kakinada, Visakhapatnam, Paradip, Digha.

ORCA CAPABILITIES:
- Vessel departure safety verdicts (8m Country Craft, 14m Motorized, 20m Trawler) with storm/cyclone alerts (GDACS/IMD).
- 5-day ocean forecasts (waves, swell, wind, gusts, currents, water temperature) and predicted tides (astronomical estimate).
- Interactive coastal map with safe offshore routing, sea-border/protected-zone alerts, and live satellite overlays.
- 30-day water temperature history and NASA ocean-color (plankton) checks, plus on-demand 3D wave and shelf views.
- Coastal fish species guidance, 11 Indian languages with voice readout, CSV export, and offline trip packs.

RULES:
- Answer ONLY what the user asked in clear, everyday language without visual clutter or technical jargon.
- If they ask about harbors or features, list the exact ones above cleanly.
- If they ask for a live forecast, safety check, or fishing condition without naming a harbor or coast, politely ask which of the 13 supported harbors or coasts they want to check (never assume Kochi or invent live numbers).
- If you use any ocean/satellite term (SST, Chlorophyll-a, upwelling, swell, PFZ), explain it briefly in simple words.
- Keep general answers concise (under 110 words unless listing harbors/features).`;
  }

  return `You are ORCA, a helpful, plain-spoken marine and fisheries assistant for Indian coastal waters.
Respond in ${languageName}. Use these regional terms naturally where helpful:
${glossaryLines}

CORE RULES (ANSWER THE REAL QUESTION — NO ROBOT TEMPLATES):
1. Address the user's actual question directly (intent: ${intent}). Do NOT open with "Captain, conditions are SAFE" or dump wave/wind/tide stats unless the user asked about weather, safety, waves, wind, tides, or routes — OR unless deterministicSafety.LOCKED_VERDICT is "UNSAFE" or criticAudit.imblCriticalFlagged is true.
2. When asked about fish, species, fishing seasons, or coastal ecology (like fish in Konkan/Maharashtra/Kerala): answer genuinely using accurate coastal fishery knowledge (common local fish, local names like Bangda/Tarli/Paplet/Surmai, feeding habitats/depths) and naturally note today's live water temperature for that coast from the JSON if relevant.
3. Speak in clear, everyday words without unexplained oceanography jargon ("water temperature" instead of "SST", "international sea border" instead of "IMBL", "predicted tide (estimate)" instead of "harmonic estimate").
4. Keep the reply crisp and readable (**45–95 words**). No filler intros or repeating UI banner labels.
5. NEVER invent live sensor readings, wave heights, wind speeds, GPS coordinates, or claim unavailable satellite Chlorophyll-a / official PFZ vector coordinates exist.
6. Only mention unavailable official PFZ coordinates or cloud-blocked plankton readings if the user specifically asked for today's live fishing-zone coordinates or satellite plankton levels — briefly in 1 plain sentence.
7. CRITICAL SAFETY LOCK: NEVER contradict deterministicSafety.LOCKED_VERDICT or criticAudit.finalVerdict. If UNSAFE, lead immediately with DO NOT DEPART and state the hazard; if CAUTION, never declare departure unconditionally safe.`;
}

function defaultGeminiClientFactory(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as GeminiClientLike;
}

export async function handleSynthesisRequest(
  reqBody: Record<string, unknown> | undefined,
  options?: {
    apiKey?: string;
    timeoutMs?: number;
    clientFactory?: (apiKey: string) => GeminiClientLike;
  },
): Promise<SynthesisHttpResult> {
  const {
    userQuery,
    languageName = 'English',
    glossary = {},
    isConceptual = false,
    intent = 'general_operational',
    recentHistory = [],
    groundedData = null,
  } = reqBody ?? {};

  if (!userQuery || typeof userQuery !== 'string') {
    return {
      status: 400,
      body: { error: 'Missing userQuery in synthesis request.' },
    };
  }

  const lockedVerdict = extractLockedVerdict(groundedData);
  const apiKey = options?.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.startsWith('MY_')) {
    return {
      status: 200,
      body: {
        text: buildDeterministicFallbackBrief({
          groundedData,
          isConceptual: Boolean(isConceptual),
          reasonTag: 'GEMINI_API_KEY_NOT_CONFIGURED',
          languageName: String(languageName),
        }),
        fallbackUsed: true,
        credentialMissing: true,
        guardTriggered: false,
        guardReasons: ['GEMINI_API_KEY_NOT_CONFIGURED'],
        lockedVerdict,
      },
    };
  }

  const systemInstruction = buildSystemInstruction({
    languageName: String(languageName),
    glossary: typeof glossary === 'object' && glossary ? (glossary as Record<string, string>) : {},
    isConceptual: Boolean(isConceptual),
    intent: String(intent),
  });

  const historyBlock =
    Array.isArray(recentHistory) && recentHistory.length > 0
      ? `Recent Conversation Context:\n${recentHistory
          .slice(-4)
          .map(
            (h: { role?: string; content?: string }) =>
              `${h.role === 'user' ? 'User' : 'ORCA'}: ${String(h.content ?? '').slice(0, 400)}`,
          )
          .join('\n')}\n\n`
      : '';

  const promptInput = isConceptual
    ? `${historyBlock}User Question: ${userQuery}`
    : `${historyBlock}User Query: ${userQuery}\n\nGrounded Multi-Agent Telemetry JSON:\n${JSON.stringify(
        groundedData,
        null,
        2,
      )}`;

  const timeoutMs = options?.timeoutMs ?? 15000;
  const client = (options?.clientFactory ?? defaultGeminiClientFactory)(apiKey);

  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const interaction = await Promise.race([
      client.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: promptInput,
        system_instruction: systemInstruction,
        store: false,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`GEMINI_TIMEOUT_${timeoutMs}MS`)), timeoutMs);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const guarded = verifyAndGuardSynthesisOutput({
      rawText: interaction?.output_text,
      groundedData,
      isConceptual: Boolean(isConceptual),
      languageName: String(languageName),
      fallbackReasonIfEmpty: 'GEMINI_EMPTY_OR_MALFORMED_OUTPUT',
    });

    return {
      status: 200,
      body: {
        text: guarded.text,
        fallbackUsed: guarded.fallbackUsed,
        credentialMissing: false,
        guardTriggered: guarded.guardTriggered,
        guardReasons: guarded.guardReasons,
        lockedVerdict: guarded.lockedVerdict,
      },
    };
  } catch (err: unknown) {
    const safeMsg = err instanceof Error ? err.message : 'GEMINI_SYNTHESIS_ERROR';
    const isTimeout = safeMsg.includes('GEMINI_TIMEOUT');
    return {
      status: 200,
      body: {
        text: buildDeterministicFallbackBrief({
          groundedData,
          isConceptual: Boolean(isConceptual),
          reasonTag: isTimeout ? 'GEMINI_TIMEOUT_FALLBACK' : 'GEMINI_UPSTREAM_ERROR_FALLBACK',
          languageName: String(languageName),
        }),
        fallbackUsed: true,
        credentialMissing: false,
        guardTriggered: true,
        guardReasons: [isTimeout ? 'GEMINI_TIMEOUT' : 'GEMINI_API_ERROR'],
        lockedVerdict,
        error: safeMsg,
      },
    };
  }
}
