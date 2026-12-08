import type { EmailBlock } from '../types/domain';
import { isSafeHttpUrl } from './validation';

export interface PersonalizationContext {
  firstName?: string;
  lastName?: string;
  email?: string;
  companyName?: string;
  customProperties?: Record<string, string | number | boolean>;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely interpolates {{variable | fallback}} tokens without executing code.
 */
export function interpolateVariables(template: string, context: PersonalizationContext): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)(?:\s*\|\s*([^}]+))?\s*\}\}/g, (_match, key, fallback) => {
    const cleanKey = String(key).trim();
    const defaultValue = fallback ? String(fallback).trim() : '';

    let resolved: unknown;
    if (cleanKey === 'firstName') resolved = context.firstName;
    else if (cleanKey === 'lastName') resolved = context.lastName;
    else if (cleanKey === 'email') resolved = context.email;
    else if (cleanKey === 'company' || cleanKey === 'companyName') resolved = context.companyName;
    else if (context.customProperties && cleanKey in context.customProperties) {
      resolved = context.customProperties[cleanKey];
    }

    const strVal = resolved !== undefined && resolved !== null ? String(resolved).trim() : '';
    return strVal.length > 0 ? strVal : defaultValue;
  });
}

export function compileEmailHtml(params: {
  subject: string;
  previewText?: string;
  senderName: string;
  blocks: EmailBlock[];
  context: PersonalizationContext;
  unsubscribeUrl?: string;
}): { subject: string; html: string; text: string } {
  const renderedSubject = interpolateVariables(params.subject, params.context);
  const renderedPreview = escapeHtml(interpolateVariables(params.previewText || '', params.context));
  const safeSender = escapeHtml(params.senderName);
  const unsubscribeHref =
    params.unsubscribeUrl && isSafeHttpUrl(params.unsubscribeUrl)
      ? escapeHtml(params.unsubscribeUrl)
      : '#unsubscribe';

  const textParts: string[] = [];
  const blockRows = params.blocks
    .map((block) => {
      const align = block.align === 'center' || block.align === 'right' ? block.align : 'left';
      const rawText = interpolateVariables(block.content, params.context);
      const safeText = escapeHtml(rawText).replace(/\n/g, '<br />');

      switch (block.type) {
        case 'header': {
          textParts.push(rawText);
          return `<tr><td align="${align}" style="padding:24px 32px 12px 32px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:22px;line-height:1.3;font-weight:700;color:#0f172a;">${safeText}</td></tr>`;
        }
        case 'text': {
          textParts.push(rawText);
          return `<tr><td align="${align}" style="padding:8px 32px 16px 32px;font-family:'DM Sans',Arial,sans-serif;font-size:15px;line-height:1.65;color:#334155;">${safeText}</td></tr>`;
        }
        case 'image': {
          const url = block.imageUrl && isSafeHttpUrl(block.imageUrl) ? escapeHtml(block.imageUrl) : '';
          if (!url) return '';
          textParts.push(`[Image: ${rawText || 'Media asset'}]`);
          return `<tr><td align="${align}" style="padding:12px 32px;"><img src="${url}" alt="${escapeHtml(rawText)}" style="display:block;max-width:100%;width:100%;height:auto;border-radius:8px;border:1px solid #e2e8f0;" /></td></tr>`;
        }
        case 'button': {
          const href = block.href && isSafeHttpUrl(block.href) ? escapeHtml(block.href) : '#';
          const bg = /^#[0-9a-fA-F]{6}$/.test(block.backgroundColor || '') ? block.backgroundColor : '#2563eb';
          textParts.push(`${rawText} (${href})`);
          return `<tr><td align="${align}" style="padding:16px 32px 24px 32px;"><a href="${href}" style="display:inline-block;background-color:${bg};color:#ffffff;font-family:'DM Sans',Arial,sans-serif;font-size:14px;font-weight:600;text-decoration:none;padding:12px 24px;border-radius:6px;">${safeText}</a></td></tr>`;
        }
        case 'divider': {
          return `<tr><td style="padding:12px 32px;"><hr style="border:none;border-top:1px solid #e2e8f0;margin:0;" /></td></tr>`;
        }
        case 'spacer': {
          return `<tr><td style="height:20px;line-height:20px;font-size:1px;">&nbsp;</td></tr>`;
        }
        default:
          return '';
      }
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(renderedSubject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${renderedPreview}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:24px 12px;">
  <tr>
    <td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        ${blockRows}
        <tr>
          <td style="padding:20px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-family:'DM Sans',Arial,sans-serif;font-size:12px;line-height:1.5;color:#64748b;">
            Sent by ${safeSender}. You received this message because you opted in to marketing updates.
            <br />
            <a href="${unsubscribeHref}" style="color:#2563eb;text-decoration:underline;">Unsubscribe from future emails</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return {
    subject: renderedSubject,
    html,
    text: textParts.join('\n\n'),
  };
}
