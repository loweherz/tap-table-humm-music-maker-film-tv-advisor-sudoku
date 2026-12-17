import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_GENRES = [
  'Politiek & Satire',
  'Spionage & Thriller',
  'Drama & Macht',
  'Docu & Waargebeurd',
  'Animatie & Anime',
  'Sci-Fi & Wildcard',
];

const VALID_REGIONS = ['Europees', 'Aziatisch', 'Amerikaans', 'Wildcard'];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 30000,
    },
  });
}

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const status = (err as { status?: number }).status;
  return typeof status === 'number' ? status : undefined;
}

interface CuratorRequestBody {
  medium?: 'series' | 'films';
  period?: 'mix' | 'recent';
  genre?: string;
  ratings?: Array<{ title: string; rating: string; note?: string }>;
  skipped?: string[];
  watchlist?: Array<{ title: string }>;
  currentlyFollowing?: { title: string } | null;
  currentTitles?: string[];
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/kijkkompas/generate', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'De Gemini API-sleutel is nog niet ingesteld. Voeg je sleutel toe als GEMINI_API_KEY via Settings > Secrets om nieuwe AI-selecties te genereren.',
      });
      return;
    }

    const body = (req.body ?? {}) as CuratorRequestBody;
    const medium = body.medium === 'films' ? 'films' : 'series';
    const period = body.period === 'recent' ? 'recent' : 'mix';
    const targetGenre =
      typeof body.genre === 'string' && VALID_GENRES.includes(body.genre)
        ? body.genre
        : 'Alle genres';

    const ratings = Array.isArray(body.ratings) ? body.ratings : [];
    const skipped = Array.isArray(body.skipped) ? body.skipped : [];
    const watchlist = Array.isArray(body.watchlist) ? body.watchlist : [];
    const currentTitles = Array.isArray(body.currentTitles) ? body.currentTitles : [];

    const brilliant = ratings
      .filter((r) => r.rating === 'Briljant')
      .map((r) => `${r.title}${r.note ? ` (${r.note})` : ''}`);
    const good = ratings.filter((r) => r.rating === 'Goed').map((r) => r.title);
    const mehOrBad = ratings
      .filter((r) => r.rating === 'Mwoah' || r.rating === 'Niks')
      .map((r) => `${r.title} [${r.rating}]`);

    const excludeSet = new Set<string>([
      ...ratings.map((r) => r.title),
      ...skipped,
      ...watchlist.map((w) => w.title),
      ...(body.currentlyFollowing?.title ? [body.currentlyFollowing.title] : []),
      ...currentTitles,
    ]);
    const excludeList = Array.from(excludeSet).filter(Boolean).slice(0, 120);

    const mediumLabel = medium === 'series' ? 'TV-series' : 'films';
    const periodText =
      period === 'recent'
        ? 'UITSLUITEND recente releases uit 2024, 2025 of 2026 (focus op 5-sterren must-sees van Empire, Volkskrant, NRC, The Guardian)'
        : 'een uitgebalanceerde mix van moderne klassiekers, tijdloze meesterwerken en recente toppers';

    const prompt = `Stel precies 8 ${mediumLabel} samen voor een Nederlandse kijker.

SMAAKPROFIEL:
- Kern: hoge informatiedichtheid, strakke 1-seizoensbogen of miniseries, institutionele ontmaskering, spionage/macht/politiek, messcherpe satire; lage tolerantie voor gerekte seizoenen, uitleggerigheid of goedkoop sentiment.
- Briljant gevonden: ${brilliant.join(', ') || 'Chernobyl, Watchmen, Veep, The Sopranos'}
- Goed gevonden: ${good.join(', ') || 'Breaking Bad, Better Call Saul, Fleabag'}
- Mwoah of Niks gevonden: ${mehOrBad.join(', ') || 'Only Murders in the Building, Come See Me in the Good Light'}

OPDRACHT:
- Medium: ${mediumLabel}
- Periode: ${periodText}
- Genre-focus: ${targetGenre === 'Alle genres' ? 'Vrije verdeling over de beschikbare genres' : `ALLE 8 titels moeten passen binnen het genre "${targetGenre}"`}
- Verplichte regioverdeling (EXACT 2 per regio):
  - 2x "Europees"
  - 2x "Aziatisch"
  - 2x "Amerikaans"
  - 2x "Wildcard" (bijv. Zuid-Amerika, Midden-Oosten, animatie, docu of eigenzinnige cult)
- UITSLUITEN (noem GEEN van deze titels): ${excludeList.join(', ')}

Gebruik voor "genre" UITSLUITEND één van deze exacte waarden:
${VALID_GENRES.map((g) => `"${g}"`).join(', ')}.

Geef voor elk item een concrete, Nederlandse redactie-uitleg van 2 zinnen in "rationale".`;

    const responseFormat = {
      type: 'text' as const,
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                region: { type: 'string', enum: VALID_REGIONS },
                title: { type: 'string' },
                year: { type: 'string' },
                country: { type: 'string' },
                duration: { type: 'string' },
                genre: { type: 'string', enum: VALID_GENRES },
                imdbScore: { type: 'string' },
                criticBadge: { type: 'string' },
                rationale: { type: 'string' },
              },
              required: [
                'region',
                'title',
                'year',
                'country',
                'duration',
                'genre',
                'imdbScore',
                'criticBadge',
                'rationale',
              ],
            },
          },
        },
        required: ['items'],
      },
    };

    const runModel = async (model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite') =>
      ai.interactions.create(
        {
          model,
          system_instruction:
            'Je bent een strenge, smaakvolle film- en serieredacteur op het niveau van NRC, de Volkskrant en Empire. Antwoord uitsluitend met valide JSON volgens het gevraagde schema.',
          input: prompt,
          store: false,
          ...(model === 'gemini-4-hydrogen'
            ? { generation_config: { thinking_level: 'low' as const } }
            : {}),
          response_format: responseFormat,
        },
        { maxRetries: 0 }
      );

    try {
      let interaction;
      try {
        interaction = await runModel('gemini-4-hydrogen');
      } catch (primaryErr: unknown) {
        const status = getHttpStatus(primaryErr);
        // If primary model hits Free Tier quota (429) or transient overload (503), immediately try fast flash-lite once
        if (status === 429 || status === 503) {
          try {
            interaction = await runModel('gemini-3.5-flash-lite');
          } catch {
            // Surface the clearer primary error (especially 429 daily quota)
            throw primaryErr;
          }
        } else {
          throw primaryErr;
        }
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Leeg antwoord ontvangen van de curator-API.' });
        return;
      }

      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { items?: Array<Record<string, unknown>> };
      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];

      if (rawItems.length === 0) {
        res.status(502).json({ error: 'Geen geldige selectielijst ontvangen.' });
        return;
      }

      const slotKey = `${medium}_${period}`;
      const items = rawItems.slice(0, 8).map((item, idx) => ({
        id: `gen-${slotKey}-${Date.now()}-${idx}`,
        region: VALID_REGIONS.includes(String(item.region))
          ? String(item.region)
          : VALID_REGIONS[Math.floor(idx / 2) % 4],
        title: String(item.title ?? 'Onbekende titel').trim(),
        year: String(item.year ?? '').trim(),
        country: String(item.country ?? '').trim(),
        duration: String(item.duration ?? '').trim(),
        genre: VALID_GENRES.includes(String(item.genre))
          ? String(item.genre)
          : targetGenre !== 'Alle genres'
            ? targetGenre
            : 'Drama & Macht',
        imdbScore: String(item.imdbScore ?? 'IMDb —').trim(),
        criticBadge: String(item.criticBadge ?? 'Redactiekeuze').trim(),
        rationale: String(item.rationale ?? '').trim(),
      }));

      res.json({ items });
    } catch (err: unknown) {
      const status = getHttpStatus(err);
      const rawMsg = err instanceof Error ? err.message : 'Onbekende serverfout';
      if (status === 429 || rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error:
            'De daglimiet van je gratis Gemini API-sleutel is bereikt (Free Tier). De limiet wordt dagelijks automatisch gereset, of je kunt een andere/betaalde sleutel kiezen als GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error:
            'De ingestelde GEMINI_API_KEY wordt niet geaccepteerd door Gemini. Controleer je sleutel in Settings > Secrets.',
        });
        return;
      }
      if (status === 503 || rawMsg.includes('503')) {
        res.status(503).json({
          error: 'De Gemini-servers zijn op dit moment tijdelijk erg druk. Probeer het over een minuutje nog eens.',
        });
        return;
      }
      res.status(500).json({ error: `Kon geen nieuwe selectie genereren: ${rawMsg}` });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build ontbreekt. Voer eerst npm run build uit.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AppCollectie server actief op http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fout bij starten van server:', err);
  process.exit(1);
});
