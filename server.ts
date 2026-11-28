import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024; // 12 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const REMOVE_BG_ENDPOINT = 'https://api.remove.bg/v1.0/removebg';
const REMOVE_BG_ACCOUNT_ENDPOINT = 'https://api.remove.bg/v1.0/account';

function getConfiguredApiKey(): string | null {
  const raw = process.env.REMOVE_BG_API_KEY?.trim();
  if (!raw || raw === 'MY_REMOVE_BG_API_KEY' || raw === 'your_api_key_here') {
    return null;
  }
  return raw;
}

function hasValidImageMagicBytes(buffer: Buffer, mimetype: string): boolean {
  if (buffer.length < 12) return false;

  if (mimetype === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimetype === 'image/jpeg') {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimetype === 'image/webp') {
    // "RIFF" .... "WEBP"
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

function parseRemoveBgErrorMessage(status: number, bodyText: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText) as {
      errors?: Array<{ title?: string; detail?: string; code?: string }>;
    };
    const first = parsed?.errors?.[0];
    if (first?.title) {
      detail = first.detail ? `${first.title}: ${first.detail}` : first.title;
    }
  } catch {
    // Non-JSON response body
  }

  if (status === 402) {
    return detail || 'Insufficient remove.bg API credits. Please top up your account to continue.';
  }
  if (status === 403) {
    return 'Invalid remove.bg API key. Verify REMOVE_BG_API_KEY on the server.';
  }
  if (status === 400) {
    return detail || 'Invalid image file or unsupported parameters sent to remove.bg.';
  }
  if (status === 429) {
    return 'remove.bg rate limit exceeded. Please wait a few seconds and try again.';
  }
  return detail || `remove.bg API returned status ${status}. Please try again.`;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported file type. Please upload a JPG, PNG, or WEBP image.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  // GET /api/account — Fetch remaining remove.bg API credits
  app.get('/api/account', async (_req: Request, res: Response) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(200).json({
        configured: false,
        invalidKey: false,
        credits: null,
      });
      return;
    }

    try {
      const upstream = await fetch(REMOVE_BG_ACCOUNT_ENDPOINT, {
        method: 'GET',
        headers: {
          'X-Api-Key': apiKey,
        },
        signal: AbortSignal.timeout(10000),
      });

      if (upstream.status === 403) {
        res.status(200).json({
          configured: true,
          invalidKey: true,
          credits: null,
          error: 'Invalid remove.bg API key.',
        });
        return;
      }

      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({
          configured: true,
          invalidKey: false,
          credits: null,
          error: parseRemoveBgErrorMessage(upstream.status, text),
        });
        return;
      }

      const payload = (await upstream.json()) as {
        data?: {
          attributes?: {
            credits?: {
              total?: number;
              subscription?: number;
              payg?: number;
              enterprise?: number;
            };
            api?: {
              free_calls?: number;
              sizes?: string;
            };
          };
        };
      };

      const credits = payload?.data?.attributes?.credits;
      const apiMeta = payload?.data?.attributes?.api;

      res.status(200).json({
        configured: true,
        invalidKey: false,
        credits: {
          total: typeof credits?.total === 'number' ? credits.total : 0,
          subscription: typeof credits?.subscription === 'number' ? credits.subscription : 0,
          payg: typeof credits?.payg === 'number' ? credits.payg : 0,
          freeCalls: typeof apiMeta?.free_calls === 'number' ? apiMeta.free_calls : 0,
        },
      });
    } catch (err) {
      console.error('Error querying remove.bg account endpoint:', err);
      res.status(502).json({
        configured: true,
        invalidKey: false,
        credits: null,
        error: 'Unable to reach remove.bg account service right now.',
      });
    }
  });

  // POST /api/remove-bg — Proxy image upload securely to remove.bg
  app.post('/api/remove-bg', (req: Request, res: Response, next: NextFunction) => {
    upload.single('image_file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError) {
          if (uploadErr.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ error: 'File exceeds the 12 MB maximum upload limit.' });
            return;
          }
          res.status(400).json({ error: uploadErr.message });
          return;
        }
        const message = uploadErr instanceof Error ? uploadErr.message : 'Invalid file upload.';
        res.status(400).json({ error: message });
        return;
      }

      const apiKey = getConfiguredApiKey();
      if (!apiKey) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error:
            'REMOVE_BG_API_KEY is not configured on the server. Add your remove.bg API key to environment secrets (.env) to process images.',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No image file provided. Please upload a JPG, PNG, or WEBP image.' });
        return;
      }

      if (!hasValidImageMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          error: 'The uploaded file content does not match a valid JPG, PNG, or WEBP image.',
        });
        return;
      }

      try {
        const formData = new FormData();
        const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype });
        const safeFilename = path.basename(file.originalname || 'upload.png').replace(/[^a-zA-Z0-9._-]/g, '_');
        formData.append('image_file', blob, safeFilename);
        formData.append('size', 'auto');

        const upstream = await fetch(REMOVE_BG_ENDPOINT, {
          method: 'POST',
          headers: {
            'X-Api-Key': apiKey,
          },
          body: formData,
          signal: AbortSignal.timeout(45000),
        });

        if (!upstream.ok) {
          const errorBody = await upstream.text();
          const friendlyMessage = parseRemoveBgErrorMessage(upstream.status, errorBody);
          res.status(upstream.status).json({ error: friendlyMessage });
          return;
        }

        const resultArrayBuffer = await upstream.arrayBuffer();
        const resultBuffer = Buffer.from(resultArrayBuffer);

        const creditsCharged = upstream.headers.get('x-credits-charged');
        const outWidth = upstream.headers.get('x-width');
        const outHeight = upstream.headers.get('x-height');

        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'no-store');
        if (creditsCharged) res.setHeader('X-Credits-Charged', creditsCharged);
        if (outWidth) res.setHeader('X-Image-Width', outWidth);
        if (outHeight) res.setHeader('X-Image-Height', outHeight);

        res.status(200).send(resultBuffer);
      } catch (err) {
        console.error('remove.bg proxy failure:', err);
        next(err);
      }
    });
  });

  // Error fallback for unexpected API errors
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'The remove.bg API request timed out. Please try again.'
        : 'An unexpected server error occurred while processing the image.';
    res.status(502).json({ error: message });
  });

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClearCut studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
