import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createEoProxyRouter } from './server/eoProxy.ts';
import { createSatelliteRouter } from './server/satelliteRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please attach your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildSystemInstruction(params: {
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
7. If deterministicSafety is present and LOCKED_VERDICT is UNSAFE or criticAudit.imblCriticalFlagged is true, lead immediately with that clear safety/border warning.`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'orca-marine-agents' });
  });

  app.use('/api', createEoProxyRouter());
  app.use('/api', createSatelliteRouter());

  app.post('/api/synthesize', async (req, res) => {
    try {
      const {
        userQuery,
        languageName = 'English',
        glossary = {},
        isConceptual = false,
        intent = 'general_operational',
        recentHistory = [],
        groundedData = null,
      } = req.body ?? {};

      if (!userQuery || typeof userQuery !== 'string') {
        res.status(400).json({ error: 'Missing userQuery in synthesis request.' });
        return;
      }

      const ai = getGeminiClient();
      const systemInstruction = buildSystemInstruction({
        languageName: String(languageName),
        glossary: typeof glossary === 'object' && glossary ? glossary : {},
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

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: promptInput,
        system_instruction: systemInstruction,
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini returned an empty synthesis output.' });
        return;
      }

      res.json({ text });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error calling Gemini synthesis API.';
      console.error('[ORCA /api/synthesize error]', message);
      res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ORCA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ORCA server:', err);
  process.exit(1);
});
