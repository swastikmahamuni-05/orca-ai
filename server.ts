import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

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
    return `You are ORCA, an expert oceanographic scientist and marine advisor supporting Indian coastal fisheries (ISRO SIH26176).
Respond in ${languageName}. Use the regional maritime terminology below naturally where appropriate:
${glossaryLines}

This is a CONCEPTUAL / EDUCATIONAL question.
- Write clear, authoritative, beautifully structured editorial prose (2–4 concise paragraphs or crisp subsections).
- Explain the real satellite oceanography physics (e.g., ISRO EOS-06 Oceansat-3 OCM-3 Chlorophyll-a bands, INSAT-3DR thermal infrared SST gradients, coastal upwelling, thermal fronts, phytoplankton trophic cascades) accurately.
- Do NOT fabricate real-time weather numbers, specific harbor coordinates, or fake alerts.
- Keep tone calm, precise, and immediately accessible to fishermen, marine officers, and scientists.`;
  }

  return `You are ORCA (Marine Ecosystem Reasoning with Collaborative Agents, ISRO SIH26176), a grounded oceanographic decision-support synthesizer.
Respond strictly in ${languageName}. Incorporate these localized maritime terms naturally:
${glossaryLines}

NON-NEGOTIABLE GROUNDING & SAFETY RULES:
1. Rely EXCLUSIVELY on the provided JSON tool outputs. NEVER invent coordinates, wave heights, wind speeds, PFZ distances, or species that are not in the JSON.
2. NEVER override or soften the deterministicSafety.LOCKED_VERDICT ("SAFE", "CAUTION", or "UNSAFE"). State the verdict clearly in the opening sentence.
3. If criticAudit.safetyOverrideApplied is true, explicitly warn that although productive PFZ thermal fronts exist offshore, departure is strictly UNSAFE due to hazardous sea-state / cyclonic conditions.
4. If earthObservation.opticalDegraded is true (e.g. 84% monsoon cloud cover), explicitly mention the optical cloud occlusion and microwave SST / altimetry eddy fallback caveat with lowered confidence.
5. If criticAudit.imblCriticalFlagged is true, lead with an urgent warning citing the exact distance in km to the IMBL and advise an immediate safe westward heading.
6. Tailor your focus to the user's intent (${intent}):
   - Keep responses well-paced, concise (180–320 words), and structured with clear headings or compact markdown tables/bullets where numbers benefit from quick scanning.
   - Include exact units (m, km/h, km, NM, °C, mg/m³, IST).`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'orca-marine-agents' });
  });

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
