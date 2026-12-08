export type WorkspaceEnvironmentMode = 'demo' | 'production';

export type Role =
  | 'owner'
  | 'admin'
  | 'marketing_manager'
  | 'marketing_specialist'
  | 'analyst'
  | 'read_only';

export type PlanTier = 'free' | 'starter' | 'professional' | 'enterprise';

export type LifecycleStage =
  | 'subscriber'
  | 'lead'
  | 'mql'
  | 'sql'
  | 'opportunity'
  | 'customer';

export type LeadStatus =
  | 'new'
  | 'open'
  | 'in_progress'
  | 'qualified'
  | 'unqualified';

export type ConsentStatus = 'subscribed' | 'unsubscribed' | 'pending';

export type QualificationStatus = 'cold' | 'warm' | 'hot' | 'qualified';

export type CampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'queued'
  | 'sending'
  | 'sent'
  | 'paused'
  | 'cancelled'
  | 'failed';

export type DeliveryMode = 'live' | 'simulated';

export type EmailEventType =
  | 'queued'
  | 'accepted'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'complained'
  | 'unsubscribed'
  | 'failed'
  | 'simulated';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  activeOrgId?: string;
  createdAt?: string;
}

export interface UserMembership {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: Role;
  planTier: PlanTier;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  planTier: PlanTier;
  senderName?: string;
  senderEmail?: string;
  sendingDomain?: string;
  domainVerified?: boolean;
  dataRetentionDays?: number;
  createdAt?: string;
}

export interface OrganizationMember {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  invitationId?: string;
  createdAt?: string;
}

export interface Invitation {
  id: string;
  orgId: string;
  email: string;
  role: Exclude<Role, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  expiresAt: string;
  createdAt?: string;
}

export interface Company {
  id: string;
  orgId: string;
  name: string;
  domain?: string;
  industry?: string;
  country?: string;
  city?: string;
  size?: string;
  ownerUid?: string;
  createdAt?: string;
}

export interface Contact {
  id: string;
  orgId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  companyId?: string;
  companyName?: string;
  jobTitle?: string;
  country?: string;
  city?: string;
  lifecycleStage: LifecycleStage;
  leadStatus: LeadStatus;
  source?: string;
  ownerUid?: string;
  tags: string[];
  customProperties: Record<string, string | number | boolean>;
  consentStatus: ConsentStatus;
  consentSource?: string;
  leadScore: number;
  qualificationStatus: QualificationStatus;
  notes?: string;
  lastActivityAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PropertyDefinition {
  id: string;
  orgId: string;
  key: string;
  label: string;
  fieldType: 'text' | 'number' | 'date' | 'select' | 'boolean';
  options?: string[];
  required: boolean;
}

export type SegmentOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'greater_than'
  | 'less_than'
  | 'in_last_days'
  | 'has_tag'
  | 'opened_campaign'
  | 'submitted_form';

export interface SegmentCondition {
  id: string;
  field: string;
  operator: SegmentOperator;
  value: string;
  negate?: boolean;
}

export interface Segment {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  type: 'dynamic' | 'static';
  operator: 'AND' | 'OR';
  conditions: SegmentCondition[];
  staticContactIds?: string[];
  contactCount: number;
  createdBy: string;
  createdAt?: string;
}

export type EmailBlockType = 'header' | 'text' | 'image' | 'button' | 'divider' | 'spacer';

export interface EmailBlock {
  id: string;
  type: EmailBlockType;
  content: string;
  href?: string;
  imageUrl?: string;
  align?: 'left' | 'center' | 'right';
  backgroundColor?: string;
}

export interface EmailTemplate {
  id: string;
  orgId: string;
  name: string;
  category?: string;
  subject: string;
  previewText?: string;
  blocks: EmailBlock[];
  createdBy: string;
  createdAt?: string;
}

export interface CampaignStats {
  recipients: number;
  accepted: number;
  delivered: number;
  opened: number;
  uniqueOpens: number;
  clicked: number;
  uniqueClicks: number;
  bounced: number;
  unsubscribed: number;
  complained: number;
  conversions: number;
  simulatedCount: number;
}

export interface Campaign {
  id: string;
  orgId: string;
  name: string;
  subject: string;
  previewText?: string;
  senderName: string;
  senderEmail: string;
  replyTo?: string;
  segmentId?: string;
  segmentName?: string;
  blocks: EmailBlock[];
  status: CampaignStatus;
  deliveryMode: DeliveryMode;
  scheduledAt?: string;
  sentAt?: string;
  stats: CampaignStats;
  createdBy: string;
  createdAt?: string;
}

export interface EmailEvent {
  id: string;
  orgId: string;
  campaignId: string;
  contactId: string;
  contactEmail: string;
  eventType: EmailEventType;
  deliveryMode: DeliveryMode;
  providerMessageId?: string;
  reason?: string;
  createdAt: string;
}

export interface SuppressionRecord {
  id: string;
  orgId: string;
  email: string;
  reason: 'unsubscribed' | 'bounced' | 'complained' | 'manual';
  source?: string;
  createdAt: string;
}

export type WorkflowNodeCategory = 'trigger' | 'action' | 'condition' | 'delay';

export interface WorkflowNodeData {
  category: WorkflowNodeCategory;
  subtype: string;
  label: string;
  config: Record<string, string | number | boolean>;
}

export interface WorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: string;
}

export interface Workflow {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  status: 'draft' | 'active' | 'paused';
  version: number;
  triggerType: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  stats: {
    enrolled: number;
    completed: number;
    failed: number;
  };
  createdBy: string;
  createdAt?: string;
}

export interface AutomationJob {
  id: string;
  orgId: string;
  workflowId: string;
  workflowVersion: number;
  enrollmentId: string;
  contactId: string;
  nodeId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'delayed';
  scheduledFor: string;
  attempts: number;
  maxAttempts: number;
  idempotencyKey: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowExecution {
  id: string;
  orgId: string;
  workflowId: string;
  workflowName?: string;
  enrollmentId: string;
  contactId: string;
  contactName?: string;
  nodeId: string;
  nodeType: string;
  nodeLabel?: string;
  status: 'completed' | 'skipped' | 'failed' | 'delayed';
  detail: string;
  createdAt: string;
}

export interface LeadScoringRule {
  id: string;
  orgId: string;
  name: string;
  category: 'attribute' | 'behavior' | 'decay';
  field: string;
  operator: 'equals' | 'contains' | 'greater_than' | 'event_occurred';
  value: string;
  points: number;
  active: boolean;
}

export interface LeadScoreHistory {
  id: string;
  orgId: string;
  contactId: string;
  ruleId: string;
  ruleName: string;
  previousScore: number;
  pointsDelta: number;
  newScore: number;
  reason: string;
  createdAt: string;
}

export interface FormField {
  id: string;
  key: string;
  label: string;
  type: 'text' | 'email' | 'phone' | 'select' | 'checkbox' | 'radio' | 'consent';
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface MarketingForm {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  description?: string;
  fields: FormField[];
  submitLabel: string;
  successMessage: string;
  status: 'draft' | 'published';
  submissionCount: number;
  createdAt?: string;
}

export interface FormSubmission {
  id: string;
  orgId: string;
  formId: string;
  formName: string;
  contactId?: string;
  email: string;
  data: Record<string, string | boolean>;
  consentGranted: boolean;
  createdAt: string;
}

export interface LandingPage {
  id: string;
  orgId: string;
  title: string;
  slug: string;
  headline: string;
  subheadline?: string;
  heroImageUrl?: string;
  ctaLabel?: string;
  formId?: string;
  status: 'draft' | 'published';
  views: number;
  createdAt?: string;
}

export interface MediaAsset {
  id: string;
  orgId: string;
  name: string;
  fileType: string;
  sizeBytes: number;
  url: string;
  altText?: string;
  uploadedBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  orgId: string;
  title: string;
  message: string;
  category: 'campaign' | 'workflow' | 'crm' | 'security' | 'system';
  linkView?: string;
  read: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  orgId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  createdAt: string;
}

export interface ProviderStatus {
  emailProvider: 'resend' | 'sendgrid' | 'simulation';
  resendConfigured: boolean;
  sendgridConfigured: boolean;
  geminiConfigured: boolean;
  webhookSigningConfigured: boolean;
  stripeConfigured: boolean;
}
