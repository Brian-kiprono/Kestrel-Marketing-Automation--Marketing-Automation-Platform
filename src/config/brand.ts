import type { PlanTier, Role } from '../types/domain';

export const BRAND = {
  name: 'Kestrel',
  fullName: 'Kestrel Marketing Automation',
  tagline: 'Multi-tenant CRM, campaign delivery, and lifecycle automation.',
  supportEmail: 'ops@kestrelhq.example',
  defaultFromName: 'Kestrel Team',
  defaultFromEmail: 'campaigns@kestrelhq.example',
} as const;

export interface PlanLimits {
  tier: PlanTier;
  label: string;
  targetAudience: string;
  monthlyPriceUsd: number | null;
  maxContacts: number;
  monthlyEmailVolume: number;
  maxTeamMembers: number;
  maxActiveWorkflows: number;
  maxStorageMb: number;
  maxForms: number;
}

export const PLAN_CONFIG: Record<PlanTier, PlanLimits> = {
  free: {
    tier: 'free',
    label: 'Free',
    targetAudience: 'For evaluation and early prototypes',
    monthlyPriceUsd: 0,
    maxContacts: 500,
    monthlyEmailVolume: 2000,
    maxTeamMembers: 2,
    maxActiveWorkflows: 3,
    maxStorageMb: 100,
    maxForms: 3,
  },
  starter: {
    tier: 'starter',
    label: 'Starter',
    targetAudience: 'For early-stage growth teams',
    monthlyPriceUsd: 49,
    maxContacts: 5000,
    monthlyEmailVolume: 25000,
    maxTeamMembers: 5,
    maxActiveWorkflows: 15,
    maxStorageMb: 1024,
    maxForms: 15,
  },
  professional: {
    tier: 'professional',
    label: 'Professional',
    targetAudience: 'For scaling marketing operations',
    monthlyPriceUsd: 149,
    maxContacts: 25000,
    monthlyEmailVolume: 150000,
    maxTeamMembers: 20,
    maxActiveWorkflows: 50,
    maxStorageMb: 5120,
    maxForms: 50,
  },
  enterprise: {
    tier: 'enterprise',
    label: 'Enterprise',
    targetAudience: 'For multi-brand revenue teams',
    monthlyPriceUsd: null,
    maxContacts: 250000,
    monthlyEmailVolume: 1500000,
    maxTeamMembers: 100,
    maxActiveWorkflows: 250,
    maxStorageMb: 51200,
    maxForms: 250,
  },
};

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  marketing_manager: 'Marketing Manager',
  marketing_specialist: 'Marketing Specialist',
  analyst: 'Analyst',
  read_only: 'Read-only Member',
};

export const ROLE_PERMISSIONS = {
  canWriteMarketing(role: Role): boolean {
    return ['owner', 'admin', 'marketing_manager', 'marketing_specialist'].includes(role);
  },
  canManageOrg(role: Role): boolean {
    return ['owner', 'admin'].includes(role);
  },
  canExportData(role: Role): boolean {
    return ['owner', 'admin', 'marketing_manager', 'analyst'].includes(role);
  },
};
