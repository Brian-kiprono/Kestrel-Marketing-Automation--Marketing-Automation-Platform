import { z } from 'zod';

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return !url.startsWith('//');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const SafeUrlSchema = z
  .string()
  .max(500)
  .refine((val) => val === '' || isSafeHttpUrl(val), {
    message: 'URL must start with https://, http://, or /',
  });

export const ContactInputSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().trim().email('Valid email address is required').max(254),
  phone: z.string().trim().max(40).optional().default(''),
  companyId: z.string().max(128).optional().default(''),
  companyName: z.string().trim().max(160).optional().default(''),
  jobTitle: z.string().trim().max(120).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  city: z.string().trim().max(80).optional().default(''),
  lifecycleStage: z.enum(['subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer']),
  leadStatus: z.enum(['new', 'open', 'in_progress', 'qualified', 'unqualified']),
  source: z.string().trim().max(80).optional().default('Manual'),
  consentStatus: z.enum(['subscribed', 'unsubscribed', 'pending']),
  consentSource: z.string().trim().max(120).optional().default('Manual Entry'),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  notes: z.string().max(4000).optional().default(''),
});

export const CompanyInputSchema = z.object({
  name: z.string().trim().min(1, 'Company name is required').max(160),
  domain: z.string().trim().max(160).optional().default(''),
  industry: z.string().trim().max(80).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  city: z.string().trim().max(80).optional().default(''),
  size: z.string().trim().max(40).optional().default(''),
});

export const EmailBlockSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(['header', 'text', 'image', 'button', 'divider', 'spacer']),
  content: z.string().max(4000),
  href: SafeUrlSchema.optional(),
  imageUrl: SafeUrlSchema.optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  backgroundColor: z.string().max(32).optional(),
});

export const CampaignSendRequestSchema = z.object({
  campaignId: z.string().min(1).max(128),
  subject: z.string().trim().min(1).max(200),
  previewText: z.string().max(240).optional().default(''),
  senderName: z.string().trim().min(1).max(120),
  senderEmail: z.string().trim().email().max(254),
  replyTo: z.string().trim().email().max(254).optional(),
  blocks: z.array(EmailBlockSchema).min(1).max(40),
  recipients: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        email: z.string().email().max(254),
        firstName: z.string().max(100),
        lastName: z.string().max(100),
        companyName: z.string().max(160).optional(),
        customProperties: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
      })
    )
    .max(500),
  suppressedEmails: z.array(z.string().email()).max(2000).optional().default([]),
  forceSimulation: z.boolean().optional().default(false),
});

export const PublicFormSubmissionSchema = z.object({
  formId: z.string().min(1).max(128),
  email: z.string().trim().email('Please provide a valid email address').max(254),
  consentGranted: z.boolean(),
  honeypot: z.string().max(0, 'Spam check failed').optional().default(''),
  fields: z.record(z.string(), z.union([z.string().max(1000), z.boolean()])),
});

export const AiSuggestRequestSchema = z.object({
  goal: z.string().trim().min(3).max(400),
  audience: z.string().trim().max(200).optional().default('B2B Marketing Leaders'),
  tone: z.enum(['executive', 'concise', 'consultative']).optional().default('concise'),
});
