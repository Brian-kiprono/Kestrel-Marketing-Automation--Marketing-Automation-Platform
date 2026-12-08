export interface OutboundEmailMessage {
  to: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  accepted: boolean;
  deliveryMode: 'live' | 'simulated';
  provider: 'resend' | 'sendgrid' | 'simulation';
  providerMessageId?: string;
  reason: string;
}

export interface EmailProviderAdapter {
  name: 'resend' | 'sendgrid' | 'simulation';
  isConfigured(): boolean;
  send(message: OutboundEmailMessage): Promise<EmailSendResult>;
}

export class ResendEmailAdapter implements EmailProviderAdapter {
  name: 'resend' = 'resend';

  isConfigured(): boolean {
    const key = process.env.RESEND_API_KEY || '';
    return key.trim().length > 0 && !key.startsWith('MY_');
  }

  async send(message: OutboundEmailMessage): Promise<EmailSendResult> {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      return {
        accepted: false,
        deliveryMode: 'simulated',
        provider: 'simulation',
        reason: 'RESEND_API_KEY is not configured',
      };
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${message.fromName} <${message.fromEmail}>`,
        to: [message.to],
        reply_to: message.replyTo || message.fromEmail,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => 'Provider rejected request');
      return {
        accepted: false,
        deliveryMode: 'live',
        provider: 'resend',
        reason: `Resend HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }

    const data = (await res.json()) as { id?: string };
    return {
      accepted: true,
      deliveryMode: 'live',
      provider: 'resend',
      providerMessageId: data.id || `resend_${Date.now()}`,
      reason: 'Accepted by Resend API (awaiting delivery webhook)',
    };
  }
}

export class SendGridEmailAdapter implements EmailProviderAdapter {
  name: 'sendgrid' = 'sendgrid';

  isConfigured(): boolean {
    const key = process.env.SENDGRID_API_KEY || '';
    return key.trim().length > 0 && !key.startsWith('MY_');
  }

  async send(message: OutboundEmailMessage): Promise<EmailSendResult> {
    const apiKey = process.env.SENDGRID_API_KEY;
    if (!apiKey) {
      return {
        accepted: false,
        deliveryMode: 'simulated',
        provider: 'simulation',
        reason: 'SENDGRID_API_KEY is not configured',
      };
    }

    const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: message.fromEmail, name: message.fromName },
        reply_to: { email: message.replyTo || message.fromEmail },
        subject: message.subject,
        content: [
          { type: 'text/plain', value: message.text },
          { type: 'text/html', value: message.html },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => 'SendGrid rejected request');
      return {
        accepted: false,
        deliveryMode: 'live',
        provider: 'sendgrid',
        reason: `SendGrid HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }

    return {
      accepted: true,
      deliveryMode: 'live',
      provider: 'sendgrid',
      providerMessageId: res.headers.get('x-message-id') || `sg_${Date.now()}`,
      reason: 'Accepted by SendGrid API (awaiting delivery webhook)',
    };
  }
}

export class SimulationEmailAdapter implements EmailProviderAdapter {
  name: 'simulation' = 'simulation';

  isConfigured(): boolean {
    return true;
  }

  async send(message: OutboundEmailMessage): Promise<EmailSendResult> {
    return {
      accepted: false,
      deliveryMode: 'simulated',
      provider: 'simulation',
      providerMessageId: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      reason: `Simulated dispatch to ${message.to} (no live email provider credentials configured)`,
    };
  }
}

export function resolveActiveEmailAdapter(forceSimulation = false): EmailProviderAdapter {
  if (forceSimulation) return new SimulationEmailAdapter();
  const preferred = (process.env.EMAIL_PROVIDER || '').toLowerCase();
  const resend = new ResendEmailAdapter();
  const sendgrid = new SendGridEmailAdapter();

  if (preferred === 'resend' && resend.isConfigured()) return resend;
  if (preferred === 'sendgrid' && sendgrid.isConfigured()) return sendgrid;
  if (resend.isConfigured()) return resend;
  if (sendgrid.isConfigured()) return sendgrid;
  return new SimulationEmailAdapter();
}
