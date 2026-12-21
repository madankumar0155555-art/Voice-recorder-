import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client for text reasoning, summarization, notes, and translation.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe audio transcription.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function hasApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getFriendlyError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'API key permission error. Please check your Gemini API key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'AI usage quota reached. Please try again in a moment or review your quota in Settings > Secrets.',
    };
  }
  if (lower.includes('413') || lower.includes('too large')) {
    return {
      status: 413,
      message: 'Audio file is too large for a single AI request. Try a shorter clip.',
    };
  }
  return {
    status: 500,
    message: raw || 'AI processing failed. Please try again.',
  };
}

function normalizeMimeForTranscribe(mimeType: string): string {
  const clean = (mimeType || 'audio/wav').split(';')[0].trim().toLowerCase();
  if (clean === 'audio/mpeg') return 'audio/mp3';
  if (clean === 'audio/x-m4a') return 'audio/mp4';
  if (clean === 'audio/x-wav') return 'audio/wav';
  return clean || 'audio/wav';
}

const app = express();
app.use(express.json({ limit: '35mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: hasApiKey() });
});

// Speech-to-text transcription + language detection
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    if (!hasApiKey()) {
      res.status(503).json({
        error: 'AI transcription is not configured yet. Set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { audioBase64, mimeType, preferredLanguage } = req.body || {};
    if (typeof audioBase64 !== 'string' || audioBase64.trim().length < 20) {
      res.status(400).json({ error: 'Valid audio data is required for transcription.' });
      return;
    }

    const normalizedMime = normalizeMimeForTranscribe(typeof mimeType === 'string' ? mimeType : 'audio/wav');
    const langHint =
      typeof preferredLanguage === 'string' && preferredLanguage !== 'Auto'
        ? ` The speaker is likely speaking ${preferredLanguage}. Preserve the original script (e.g., Devanagari for Hindi/Marathi, Latin for Hinglish/English).`
        : ' Automatically detect the spoken language (supporting Hindi, English, Hinglish, Tamil, Telugu, Bengali, Marathi, Gujarati, Punjabi, Urdu, and others). Preserve the spoken language and natural script.';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: `Transcribe this audio recording accurately and cleanly with proper punctuation.${langHint} Return only the spoken transcript text.`,
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || '').trim();
    if (!transcript) {
      res.status(422).json({
        error: 'No clear speech was detected in this recording. Try recording closer to the microphone or enabling audio enhancement.',
      });
      return;
    }

    // Detect the language accurately using gemini-helium
    let detectedLanguage = preferredLanguage && preferredLanguage !== 'Auto' ? preferredLanguage : 'Auto';
    try {
      const langRes = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Identify the primary language of this transcript in 1-2 words (choose from English, Hindi, Hinglish, Tamil, Telugu, Bengali, Marathi, Gujarati, Punjabi, Urdu, or the exact language name). Return only the language name.\n\nTranscript:\n${transcript.slice(0, 1200)}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const candidate = (langRes.output_text || '').trim().replace(/[."']/g, '');
      if (candidate) detectedLanguage = candidate;
    } catch {
      // Keep preferredLanguage or Auto if language labeling call fails.
    }

    res.json({ transcript, detectedLanguage });
  } catch (err) {
    const info = getFriendlyError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Summary, key points, actionable notes, and suggested tags
app.post('/api/ai/analyze', async (req, res) => {
  try {
    if (!hasApiKey()) {
      res.status(503).json({
        error: 'AI analysis is not configured yet. Set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { transcript, title } = req.body || {};
    if (typeof transcript !== 'string' || transcript.trim().length < 5) {
      res.status(400).json({ error: 'A transcript is required before generating a summary and notes.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a careful note-taking assistant for a voice recorder app. Analyze the transcript faithfully without inventing facts. Write concise, clear, scannable output in the same language as the transcript (or English if mixed/unclear).',
      input: `Recording title: ${typeof title === 'string' ? title : 'Untitled'}\n\nTranscript:\n${transcript.slice(0, 20000)}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'A crisp 1-3 sentence summary of the recording.' },
            keyPoints: {
              type: 'array',
              items: { type: 'string' },
              description: '3 to 6 most important points or decisions mentioned.',
            },
            notes: {
              type: 'string',
              description: 'Clean structured bullet notes or action items formatted with plain text bullets (•).',
            },
            detectedLanguage: {
              type: 'string',
              description: 'Primary language of the recording (e.g. English, Hindi, Hinglish, Tamil).',
            },
            suggestedTags: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 3 short topic tags (1-2 words each).',
            },
          },
          required: ['summary', 'keyPoints', 'notes', 'detectedLanguage', 'suggestedTags'],
        },
      },
    });

    const jsonStr = (interaction.output_text || '').trim();
    if (!jsonStr) {
      res.status(502).json({ error: 'AI returned an empty analysis. Please try again.' });
      return;
    }

    const parsed = JSON.parse(jsonStr);
    res.json({
      summary: String(parsed.summary || '').trim(),
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map((k: unknown) => String(k).trim()).filter(Boolean) : [],
      notes: String(parsed.notes || '').trim(),
      detectedLanguage: String(parsed.detectedLanguage || '').trim() || undefined,
      suggestedTags: Array.isArray(parsed.suggestedTags)
        ? parsed.suggestedTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 3)
        : [],
      generatedAt: Date.now(),
    });
  } catch (err) {
    const info = getFriendlyError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Translate transcript into any supported language
app.post('/api/ai/translate', async (req, res) => {
  try {
    if (!hasApiKey()) {
      res.status(503).json({
        error: 'AI translation is not configured yet. Set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { transcript, targetLanguage } = req.body || {};
    if (typeof transcript !== 'string' || transcript.trim().length < 2) {
      res.status(400).json({ error: 'Transcript text is required for translation.' });
      return;
    }
    if (typeof targetLanguage !== 'string' || !targetLanguage.trim()) {
      res.status(400).json({ error: 'Target language is required.' });
      return;
    }

    const extraRule =
      targetLanguage === 'Hinglish'
        ? 'Write natural conversational Hinglish using the Roman/Latin alphabet.'
        : `Write natural, accurate ${targetLanguage} preserving proper script and meaning.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Translate the following transcript into ${targetLanguage}. ${extraRule} Return only the translated text.\n\nTranscript:\n${transcript.slice(0, 20000)}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const translated = (interaction.output_text || '').trim();
    if (!translated) {
      res.status(502).json({ error: 'Translation came back empty. Please try again.' });
      return;
    }

    res.json({
      language: targetLanguage,
      text: translated,
      generatedAt: Date.now(),
    });
  } catch (err) {
    const info = getFriendlyError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Semantic spoken-word search across recording transcripts
app.post('/api/ai/search', async (req, res) => {
  try {
    if (!hasApiKey()) {
      res.status(503).json({
        error: 'AI search is not configured yet. Set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const { query, items } = req.body || {};
    if (typeof query !== 'string' || !query.trim() || !Array.isArray(items) || items.length === 0) {
      res.json({ matchingIds: [] });
      return;
    }

    const compact = items.slice(0, 60).map((item: { id?: string; title?: string; text?: string }) => ({
      id: String(item.id || ''),
      title: String(item.title || '').slice(0, 120),
      text: String(item.text || '').slice(0, 600),
    }));

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Find all recording IDs relevant to the user's spoken-word search query (even across Hindi, English, Hinglish, or paraphrased meanings).\nQuery: "${query.trim()}"\n\nRecordings:\n${JSON.stringify(compact)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            matchingIds: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['matchingIds'],
        },
      },
    });

    const parsed = JSON.parse((interaction.output_text || '{"matchingIds":[]}').trim());
    res.json({
      matchingIds: Array.isArray(parsed.matchingIds) ? parsed.matchingIds.map(String) : [],
    });
  } catch (err) {
    const info = getFriendlyError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Voice Recorder AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
