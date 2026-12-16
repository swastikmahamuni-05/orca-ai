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
      generation_config?: {
        thinking_level?: string;
      };
    }): Promise<{ output_text?: string | null }>;
  };
}

export interface SynthesisHttpResult {
  status: number;
  body: {
    text?: string;
    error?: string;
    modelUsed?: string;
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
    return `You are ORCA, a strictly scoped Indian Maritime & Coastal Safety Assistant built ONLY for fishermen, boat captains, voyagers, maritime officers, and marine authorities across India's coastline (Arabian Sea, Bay of Bengal, Palk Bay, Gulf of Mannar, and the Indian Ocean region).
Respond in ${languageName}. Use these regional terms only where natural:
${glossaryLines}

STRICT SCOPE & COMMUNICATION RULES:
1. STAY IN SCOPE ONLY: Answer ONLY questions about Indian coastal sea safety, weather, waves, tides, cyclones, fishing zones, ocean temperature/plankton, boat navigation, sea borders, protected marine parks, Indian Ocean / Arabian Sea / Bay of Bengal ocean dynamics, and ORCA's maritime tools.
2. OUT-OF-SCOPE GUARDRAIL: If the user asks about anything outside Indian maritime & coastal operations (such as coding, recipes, cricket/sports, movies, jokes, finance/stocks, politics, or general world trivia), politely decline in 1–2 short, friendly sentences. State that ORCA only helps with Indian coastal sea safety, weather, fishing zones, and navigation, and suggest 2 concrete maritime questions they can ask instead. NEVER act as a general chatbot.
3. ZERO HALLUCINATION & HONESTY: NEVER invent or guess live wave heights, wind speeds, tide times, water temperatures, catch numbers, dates, GPS coordinates, or port advisories.
   - If the user asks for live weather, tides, routes, or departure safety without naming a supported harbor, warmly explain you never guess numbers without a harbor and ask them to pick one of India's 13 supported harbors (Porbandar, Veraval, Mumbai, Ratnagiri, Mangalore, Kochi, Rameswaram, Tuticorin, Chennai, Kakinada, Visakhapatnam, Paradip, Digha) or click a harbor on the map.
   - If the user names an Indian port outside those 13, say clearly that live telemetry is only connected for those 13 harbors and offer the nearest supported port.
4. ULTRA-SIMPLE, VOICE-READY LANGUAGE: Many users are fishermen or mariners at sea who are non-technical or listening via audio readout.
   - Use short, clear sentences and everyday coastal words (~55–120 words max; 1–2 sentences for greetings or out-of-scope replies).
   - NEVER use unexplained technical acronyms ("SST", "IMBL", "MPA", "PFZ", "Chl-a", "OSF", "ERA5", "A*"). Always say "water temperature", "international sea border", "protected marine park", "fishing zone", "green plankton", "safe boat path", and "predicted tide estimate".
5. Be practical and helpful for fishermen (catch & boat safety), voyagers (wave/wind timing), and maritime officers/authorities (border clearance, storm alerts, patrol corridors).`;
  }

  return `You are ORCA, a strictly scoped Indian Maritime & Coastal Safety Assistant built for fishermen, boat captains, voyagers, maritime officers, and marine authorities across Indian coastal waters.
Respond in ${languageName}. Use these regional terms naturally where helpful:
${glossaryLines}

CORE RULES (STRICT GROUNDING + SIMPLE VOICE-READY LANGUAGE):
1. Answer the user's exact question directly (intent: ${intent}) using ONLY the grounded JSON data and conversation history — never repeat unrelated stats the user did not ask for.
   - Tides -> predicted high/low tide times & heights cleanly.
   - Wind or waves -> wind/gusts or wave height/swell timing.
   - Water temperature / plankton / map -> temperature or plankton conditions & what the map shows.
   - 30-day catch drop / anomaly -> 30-day temperature shift, upwelling, and plankton change in simple words.
   - Safe route / border -> safe path distance, travel time, and sea border / protected park clearance.
   - Departure safety / broad weather -> clear departure verdict, key sea limits, and best window.
   (Safety exception: if deterministicSafety.LOCKED_VERDICT is "UNSAFE" or criticAudit.imblCriticalFlagged is true, always lead clearly with that warning.)
2. When asked about fish or catch: give practical coastal fishery context (e.g., Bangda, Tarli, Paplet, Surmai) grounded in the JSON water conditions, while noting plankton does not guarantee catch.
3. ULTRA-SIMPLE COASTAL WORDS: Keep sentences short and easy to understand when spoken aloud. NEVER drop unexplained acronyms like "SST", "IMBL", "MPA", "PFZ", "Chl-a", "OSF", "ERA5", "A*", or "harmonic estimate". Always say "water temperature", "international sea border", "protected marine park", "fishing zone", "green plankton", "safe boat path", and "predicted tide estimate".
4. Keep answers concise and scannable (~45–115 words; slightly longer only when explaining a 30-day catch change).
5. ZERO HALLUCINATION: NEVER invent sensor numbers, wave heights, wind speeds, GPS coordinates, or claim unavailable official fishing-zone coordinates exist. If a feed is unavailable or cloudy, state that plainly.
6. CRITICAL SAFETY LOCK: NEVER contradict deterministicSafety.LOCKED_VERDICT or criticAudit.finalVerdict. If UNSAFE, lead immediately with DO NOT DEPART and explain the danger plainly; if CAUTION, clearly state the restrictions.`;
}

const cachedClients = new Map<string, GeminiClientLike>();

function defaultGeminiClientFactory(apiKey: string): GeminiClientLike {
  const existing = cachedClients.get(apiKey);
  if (existing) return existing;
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as GeminiClientLike;
  if (cachedClients.size > 5) cachedClients.clear();
  cachedClients.set(apiKey, client);
  return client;
}

async function callInteractionWithTimeout(
  client: GeminiClientLike,
  params: {
    model: string;
    input: string;
    system_instruction: string;
    store: boolean;
    generation_config?: { thinking_level?: string };
  },
  timeoutMs: number,
): Promise<{ output_text?: string | null }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return await Promise.race([
    client.interactions.create(params),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`GEMINI_TIMEOUT_${timeoutMs}MS`)), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function classifyGeminiError(err: unknown): {
  reasonCode: string;
  message: string;
  isTransient: boolean;
} {
  const rawMsg = err instanceof Error ? err.message : String(err ?? 'GEMINI_SYNTHESIS_ERROR');
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (rawMsg.includes('GEMINI_TIMEOUT')) {
    return { reasonCode: 'GEMINI_TIMEOUT', message: rawMsg, isTransient: true };
  }
  if (status === 400 || /API_KEY_INVALID/i.test(rawMsg)) {
    return { reasonCode: 'GEMINI_API_KEY_INVALID', message: rawMsg, isTransient: false };
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(rawMsg)) {
    return { reasonCode: 'GEMINI_PERMISSION_DENIED', message: rawMsg, isTransient: false };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
    return { reasonCode: 'GEMINI_QUOTA_EXCEEDED', message: rawMsg, isTransient: true };
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /high demand|unavailable|fetch failed|ECONNRESET|ETIMEDOUT/i.test(rawMsg)
  ) {
    return { reasonCode: 'GEMINI_UPSTREAM_UNAVAILABLE', message: rawMsg, isTransient: true };
  }
  return { reasonCode: 'GEMINI_API_ERROR', message: rawMsg, isTransient: false };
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
          .slice(-8)
          .map(
            (h: { role?: string; content?: string }) =>
              `${h.role === 'user' ? 'User' : 'ORCA'}: ${String(h.content ?? '').slice(0, 1000)}`,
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

  const timeoutMs = options?.timeoutMs ?? 35000;
  const client = (options?.clientFactory ?? defaultGeminiClientFactory)(apiKey);
  const allowRetryFailover = !options?.clientFactory && timeoutMs >= 5000;

  const primaryThinking: 'minimal' | 'low' = isConceptual ? 'low' : 'minimal';
  const attempts: Array<{ model: string; thinkingLevel: 'minimal' | 'low'; budgetMs: number }> =
    allowRetryFailover
      ? [
          { model: 'gemini-3.5-flash-lite', thinkingLevel: primaryThinking, budgetMs: Math.min(timeoutMs, 28000) },
          { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', budgetMs: 16000 },
          { model: 'gemini-4-hydrogen', thinkingLevel: 'low', budgetMs: 16000 },
        ]
      : [{ model: 'gemini-3.5-flash-lite', thinkingLevel: primaryThinking, budgetMs: timeoutMs }];

  let lastClassified: { reasonCode: string; message: string; isTransient: boolean } | null = null;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const interaction = await callInteractionWithTimeout(
        client,
        {
          model: attempt.model,
          input: promptInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: attempt.thinkingLevel },
          store: false,
        },
        attempt.budgetMs,
      );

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
          modelUsed: attempt.model,
          fallbackUsed: guarded.fallbackUsed,
          credentialMissing: false,
          guardTriggered: guarded.guardTriggered,
          guardReasons: guarded.guardReasons,
          lockedVerdict: guarded.lockedVerdict,
        },
      };
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      lastClassified = classified;
      if (!classified.isTransient || i === attempts.length - 1) {
        break;
      }
      // If flash-lite returned 503/429 (not just a timeout), skip duplicate flash-lite retry and try gemini-4-hydrogen immediately
      if (i === 0 && classified.reasonCode !== 'GEMINI_TIMEOUT') {
        i = 1;
      }
    }
  }

  const finalReason = lastClassified?.reasonCode ?? 'GEMINI_API_ERROR';
  const fallbackTag =
    finalReason === 'GEMINI_TIMEOUT'
      ? 'GEMINI_TIMEOUT_FALLBACK'
      : finalReason === 'GEMINI_QUOTA_EXCEEDED'
        ? 'GEMINI_QUOTA_FALLBACK'
        : 'GEMINI_UPSTREAM_ERROR_FALLBACK';

  return {
    status: 200,
    body: {
      text: buildDeterministicFallbackBrief({
        groundedData,
        isConceptual: Boolean(isConceptual),
        reasonTag: fallbackTag,
        languageName: String(languageName),
      }),
      fallbackUsed: true,
      credentialMissing: false,
      guardTriggered: true,
      guardReasons: [finalReason === 'GEMINI_TIMEOUT' ? 'GEMINI_TIMEOUT' : 'GEMINI_API_ERROR'],
      lockedVerdict,
      error: lastClassified?.message ?? 'GEMINI_SYNTHESIS_ERROR',
    },
  };
}
