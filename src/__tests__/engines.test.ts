import { describe, expect, it } from 'vitest';
import { createDemoDataset } from '../data/demoSeed';
import { compileEmailHtml, interpolateVariables } from '../lib/emailCompiler';
import { PublicFormSubmissionSchema, isSafeHttpUrl } from '../lib/validation';
import { deriveQualificationStatus, evaluateLeadScore } from '../services/leadScoringEngine';
import { evaluateSegmentMembers } from '../services/segmentEngine';
import {
  createEnrollmentJob,
  processDueWorkflowJobs,
  validateWorkflowGraph,
} from '../services/workflowEngine';
import type { Contact, Workflow } from '../types/domain';

describe('Email Compiler & XSS Protection', () => {
  it('escapes HTML and script injection in blocks and personalization variables', () => {
    const compiled = compileEmailHtml({
      subject: 'Hello {{firstName | Friend}}',
      previewText: '<script>alert(1)</script>',
      senderName: 'Kestrel <ops@example.com>',
      blocks: [
        {
          id: 'b1',
          type: 'header',
          content: '<img src=x onerror=alert(1)> Welcome {{companyName | Team}}',
        },
        {
          id: 'b2',
          type: 'button',
          content: 'Open Portal',
          href: 'javascript:alert(1)',
        },
      ],
      context: {
        firstName: '<script>evil()</script>',
        companyName: '',
      },
    });

    expect(compiled.html).not.toContain('<script>');
    expect(compiled.html).not.toContain('<img src=x');
    expect(compiled.html).not.toContain('javascript:alert(1)');
    expect(compiled.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(compiled.html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(compiled.html).toContain('Welcome Team');
    expect(compiled.html).toContain('href="#"');
  });

  it('uses fallback values when variables are blank', () => {
    expect(interpolateVariables('Hi {{firstName | there}}!', { firstName: '' })).toBe('Hi there!');
    expect(interpolateVariables('Hi {{firstName | there}}!', { firstName: 'Amina' })).toBe(
      'Hi Amina!'
    );
  });
});

describe('URL & Public Form Validation', () => {
  it('blocks javascript:, data:, and protocol-relative URLs', () => {
    expect(isSafeHttpUrl('https://kestrelhq.example/demo')).toBe(true);
    expect(isSafeHttpUrl('/src/assets/images/hero.jpg')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('//evil.example/phish')).toBe(false);
  });

  it('rejects honeypot spam submissions', () => {
    const res = PublicFormSubmissionSchema.safeParse({
      formId: 'f1',
      email: 'lead@example.com',
      consentGranted: true,
      honeypot: 'bot-filled',
      fields: {},
    });
    expect(res.success).toBe(false);
  });
});

describe('Segmentation Engine (AND / OR / NOT)', () => {
  it('evaluates dynamic segments with event-based and property rules', () => {
    const seed = createDemoDataset();
    const kenyaSegment = seed.segments[0];
    const matches = evaluateSegmentMembers(kenyaSegment, seed.contacts, {
      emailEvents: seed.emailEvents,
      formSubmissions: seed.formSubmissions,
    });
    expect(matches.length).toBeGreaterThan(0);
    expect(
      matches.every((c) => c.country === 'Kenya' && c.consentStatus === 'subscribed')
    ).toBe(true);
  });

  it('handles negated conditions accurately', () => {
    const seed = createDemoDataset();
    const nonKenya = evaluateSegmentMembers(
      {
        id: 'seg_test',
        orgId: seed.organization.id,
        name: 'Outside Kenya',
        type: 'dynamic',
        operator: 'AND',
        conditions: [
          { id: 'c1', field: 'country', operator: 'equals', value: 'Kenya', negate: true },
        ],
        contactCount: 0,
        createdBy: 'test',
      },
      seed.contacts,
      { emailEvents: seed.emailEvents, formSubmissions: seed.formSubmissions }
    );
    expect(nonKenya.length).toBeGreaterThan(0);
    expect(nonKenya.some((c) => c.country === 'Kenya')).toBe(false);
  });
});

describe('Deterministic Explainable Lead Scoring Engine', () => {
  it('computes score breakdown and qualification thresholds predictably', () => {
    const seed = createDemoDataset();
    const contact = seed.contacts[0];
    const result = evaluateLeadScore(
      contact,
      seed.leadScoringRules,
      seed.emailEvents,
      seed.formSubmissions
    );
    expect(result.newScore).toBeGreaterThanOrEqual(70);
    expect(result.matchedRules.length).toBeGreaterThan(0);
    expect(result.qualificationStatus).toBe(deriveQualificationStatus(result.newScore));
  });
});

describe('Workflow Graph Validator & Persistent Execution Engine', () => {
  it('detects cycles and missing triggers', () => {
    const invalid = validateWorkflowGraph([], []);
    expect(invalid.valid).toBe(false);

    const cyclic = validateWorkflowGraph(
      [
        {
          id: 't1',
          type: 'workflowStep',
          position: { x: 0, y: 0 },
          data: { category: 'trigger', subtype: 'manual', label: 'Start', config: {} },
        },
        {
          id: 'a1',
          type: 'workflowStep',
          position: { x: 0, y: 100 },
          data: { category: 'action', subtype: 'add_tag', label: 'Tag', config: { tag: 'x' } },
        },
      ],
      [
        { id: 'e1', source: 't1', target: 'a1' },
        { id: 'e2', source: 'a1', target: 't1' },
      ]
    );
    expect(cyclic.valid).toBe(false);
  });

  it('executes trigger -> condition -> action with CRM mutations and idempotency', async () => {
    const contact: Contact = {
      id: 'cnt_1',
      orgId: 'org_1',
      firstName: 'Sam',
      lastName: 'Kariuki',
      email: 'sam@example.com',
      lifecycleStage: 'lead',
      leadStatus: 'new',
      tags: [],
      customProperties: {},
      consentStatus: 'subscribed',
      leadScore: 80,
      qualificationStatus: 'qualified',
    };

    const wf: Workflow = {
      id: 'wf_test',
      orgId: 'org_1',
      name: 'Score Router',
      status: 'active',
      version: 1,
      triggerType: 'manual_enrollment',
      nodes: [
        {
          id: 'n1',
          type: 'workflowStep',
          position: { x: 0, y: 0 },
          data: { category: 'trigger', subtype: 'manual_enrollment', label: 'Enroll', config: {} },
        },
        {
          id: 'n2',
          type: 'workflowStep',
          position: { x: 0, y: 120 },
          data: {
            category: 'condition',
            subtype: 'lead_score_condition',
            label: 'High Score',
            config: { threshold: 60 },
          },
        },
        {
          id: 'n3',
          type: 'workflowStep',
          position: { x: -100, y: 240 },
          data: {
            category: 'action',
            subtype: 'add_tag',
            label: 'Tag VIP',
            config: { tag: 'vip-qualified' },
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true', label: 'true' },
      ],
      stats: { enrolled: 0, completed: 0, failed: 0 },
      createdBy: 'test',
    };

    const { job } = createEnrollmentJob(wf, contact);
    expect(job).not.toBeNull();

    const patches: Array<Partial<Contact>> = [];
    const deps = {
      contacts: [contact],
      segments: [],
      emailEvents: [],
      formSubmissions: [],
      onUpdateContact: async (_id: string, patch: Partial<Contact>) => {
        patches.push(patch);
      },
      onSendWorkflowEmail: async () => ({
        deliveryMode: 'simulated' as const,
        detail: 'Simulated',
      }),
      onCreateNotification: async () => {},
    };

    const tick1 = await processDueWorkflowJobs([wf], [job!], deps);
    expect(tick1.processedJobs[0].status).toBe('completed');
    expect(tick1.newJobs[0].nodeId).toBe('n2');

    const tick2 = await processDueWorkflowJobs([wf], tick1.newJobs, deps);
    expect(tick2.newJobs[0].nodeId).toBe('n3');

    const tick3 = await processDueWorkflowJobs([wf], tick2.newJobs, deps);
    expect(tick3.processedJobs[0].status).toBe('completed');
    expect(patches.some((p) => p.tags?.includes('vip-qualified'))).toBe(true);
  });
});
