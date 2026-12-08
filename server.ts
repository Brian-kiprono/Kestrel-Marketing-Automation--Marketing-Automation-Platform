import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { compileEmailHtml } from './src/lib/emailCompiler.ts';
import {
  AiSuggestRequestSchema,
  CampaignSendRequestSchema,
  PublicFormSubmissionSchema,
} from './src/lib/validation.ts';
import {
  ResendEmailAdapter,
  SendGridEmailAdapter,
  resolveActiveEmailAdapter,
} from './src/server/emailProviders.ts';

dotenv.config();

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const adminAuth = getAuth();
const isProduction =
  process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

// Sliding-window rate limiter for public form endpoints
const rateLimitMap = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests = 20, windowMs = 5 * 60 * 1000): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateLimitMap.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitMap.set(key, timestamps);
  return true;
}

async function requireVerifiedAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7);
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email address required' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

function getProviderStatus() {
  const resendConfigured = new ResendEmailAdapter().isConfigured();
  const sendgridConfigured = new SendGridEmailAdapter().isConfigured();
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const geminiConfigured = geminiKey.trim().length > 0 && geminiKey !== 'MY_GEMINI_API_KEY';
  const webhookSecret = process.env.WEBHOOK_SIGNING_SECRET || '';
  const stripeKey = process.env.STRIPE_SECRET_KEY || '';

  let emailProvider: 'resend' | 'sendgrid' | 'simulation' = 'simulation';
  if (resendConfigured) emailProvider = 'resend';
  else if (sendgridConfigured) emailProvider = 'sendgrid';

  return {
    emailProvider,
    resendConfigured,
    sendgridConfigured,
    geminiConfigured,
    webhookSigningConfigured: webhookSecret.trim().length > 0,
    stripeConfigured: stripeKey.trim().length > 0 && !stripeKey.startsWith('MY_'),
  };
}

async function bootstrap() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      providers: getProviderStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/email/compile', (req, res) => {
    const parsed = CampaignSendRequestSchema.pick({
      subject: true,
      previewText: true,
      senderName: true,
      blocks: true,
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email template payload', details: parsed.error.flatten() });
      return;
    }

    const sampleContext =
      typeof req.body?.context === 'object' && req.body.context !== null
        ? req.body.context
        : {
            firstName: 'Amina',
            lastName: 'Ochieng',
            email: 'amina@savannapay.co.ke',
            companyName: 'SavannaPay',
          };

    const compiled = compileEmailHtml({
      subject: parsed.data.subject,
      previewText: parsed.data.previewText,
      senderName: parsed.data.senderName,
      blocks: parsed.data.blocks,
      context: sampleContext,
    });

    res.json(compiled);
  });

  app.post('/api/email/send', requireVerifiedAuth, async (req: AuthRequest, res) => {
    const parsed = CampaignSendRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid campaign send payload', details: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;
    const suppressedSet = new Set(payload.suppressedEmails.map((e) => e.toLowerCase()));
    const adapter = resolveActiveEmailAdapter(payload.forceSimulation);
    const results: Array<{
      contactId: string;
      email: string;
      status: 'accepted' | 'failed' | 'suppressed' | 'simulated';
      deliveryMode: 'live' | 'simulated';
      providerMessageId?: string;
      reason: string;
    }> = [];

    for (const recipient of payload.recipients) {
      if (suppressedSet.has(recipient.email.toLowerCase())) {
        results.push({
          contactId: recipient.id,
          email: recipient.email,
          status: 'suppressed',
          deliveryMode: adapter.name === 'simulation' ? 'simulated' : 'live',
          reason: 'Address is on organization suppression list',
        });
        continue;
      }

      const compiled = compileEmailHtml({
        subject: payload.subject,
        previewText: payload.previewText,
        senderName: payload.senderName,
        blocks: payload.blocks,
        context: {
          firstName: recipient.firstName,
          lastName: recipient.lastName,
          email: recipient.email,
          companyName: recipient.companyName,
          customProperties: recipient.customProperties,
        },
      });

      const sendOutcome = await adapter.send({
        to: recipient.email,
        fromName: payload.senderName,
        fromEmail: payload.senderEmail,
        replyTo: payload.replyTo,
        subject: compiled.subject,
        html: compiled.html,
        text: compiled.text,
      });

      results.push({
        contactId: recipient.id,
        email: recipient.email,
        status:
          sendOutcome.deliveryMode === 'simulated'
            ? 'simulated'
            : sendOutcome.accepted
            ? 'accepted'
            : 'failed',
        deliveryMode: sendOutcome.deliveryMode,
        providerMessageId: sendOutcome.providerMessageId,
        reason: sendOutcome.reason,
      });
    }

    res.json({
      campaignId: payload.campaignId,
      provider: adapter.name,
      deliveryMode: adapter.name === 'simulation' ? 'simulated' : 'live',
      results,
    });
  });

  app.post('/api/ai/suggest', requireVerifiedAuth, async (req: AuthRequest, res) => {
    const parsed = AiSuggestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI request payload' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY || '';
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.json({
        configured: false,
        message: 'GEMINI_API_KEY is not configured. Configure it in server secrets to enable AI copy suggestions.',
        suggestions: [],
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Generate 3 concise, professional B2B marketing email subject lines and a 2-sentence opening paragraph for goal: "${parsed.data.goal}", target audience: "${parsed.data.audience}", tone: "${parsed.data.tone}". Return JSON with keys "subjects" (array of 3 strings) and "openingCopy" (string).`,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const text = response.text || '{}';
      const json = JSON.parse(text) as { subjects?: string[]; openingCopy?: string };
      res.json({
        configured: true,
        subjects: Array.isArray(json.subjects) ? json.subjects.slice(0, 3) : [],
        openingCopy: typeof json.openingCopy === 'string' ? json.openingCopy : '',
      });
    } catch (error) {
      console.error('Gemini suggestion request failed:', error);
      res.status(502).json({
        configured: true,
        error: 'AI suggestion service temporarily unavailable',
      });
    }
  });

  app.post('/api/public/forms/:slug/submit', (req, res) => {
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown');
    if (!checkRateLimit(`form:${clientIp}`, 20, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many form submissions. Please try again later.' });
      return;
    }

    const parsed = PublicFormSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid form submission', details: parsed.error.flatten() });
      return;
    }

    res.json({
      accepted: true,
      slug: req.params.slug,
      receiptId: `sub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      submittedAt: new Date().toISOString(),
      email: parsed.data.email,
      consentGranted: parsed.data.consentGranted,
    });
  });

  app.post('/api/webhooks/email', (req, res) => {
    const secret = process.env.WEBHOOK_SIGNING_SECRET || '';
    if (!secret) {
      res.status(503).json({
        configured: false,
        error: 'WEBHOOK_SIGNING_SECRET is not configured',
      });
      return;
    }

    const signature = String(req.headers['x-kestrel-signature'] || '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body || {}))
      .digest('hex');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    res.json({ verified: true, receivedAt: new Date().toISOString() });
  });

  app.post('/api/worker/tick', (req, res) => {
    const cronSecret = process.env.WORKER_CRON_SECRET || '';
    const authHeader = String(req.headers.authorization || '');
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: 'Unauthorized worker invocation' });
      return;
    }

    res.json({
      ok: true,
      mode: 'serverless-bounded-tick',
      processedAt: new Date().toISOString(),
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kestrel server listening on http://localhost:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
