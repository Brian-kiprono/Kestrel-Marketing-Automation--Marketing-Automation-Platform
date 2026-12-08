import type {
  AutomationJob,
  Contact,
  EmailEvent,
  FormSubmission,
  Segment,
  Workflow,
  WorkflowEdge,
  WorkflowExecution,
  WorkflowNode,
} from '../types/domain';
import { evaluateSegmentMembers } from './segmentEngine';

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateWorkflowGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowValidationResult {
  const errors: string[] = [];
  const triggers = nodes.filter((n) => n.data.category === 'trigger');
  if (triggers.length === 0) {
    errors.push('Workflow must include at least one Trigger node.');
  }
  if (triggers.length > 1) {
    errors.push('Workflow supports one entry Trigger node per journey.');
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      errors.push(`Edge ${edge.id} references a missing node.`);
    }
    if (edge.source === edge.target) {
      errors.push('Self-referencing edges are not allowed.');
    }
  }

  // Basic cycle detection using DFS from trigger
  if (triggers.length === 1) {
    const adj = new Map<string, string[]>();
    for (const edge of edges) {
      const list = adj.get(edge.source) || [];
      list.push(edge.target);
      adj.set(edge.source, list);
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();

    const hasCycle = (id: string): boolean => {
      if (visiting.has(id)) return true;
      if (visited.has(id)) return false;
      visiting.add(id);
      for (const next of adj.get(id) || []) {
        if (hasCycle(next)) return true;
      }
      visiting.delete(id);
      visited.add(id);
      return false;
    };

    if (hasCycle(triggers[0].id)) {
      errors.push('Workflow graph contains an infinite loop.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface ExecutionDependencies {
  contacts: Contact[];
  segments: Segment[];
  emailEvents: EmailEvent[];
  formSubmissions: FormSubmission[];
  onUpdateContact: (contactId: string, patch: Partial<Contact>) => Promise<void>;
  onSendWorkflowEmail: (contact: Contact, subject: string, body: string) => Promise<{ deliveryMode: 'live' | 'simulated'; detail: string }>;
  onCreateNotification: (title: string, message: string, category: 'workflow' | 'crm') => Promise<void>;
}

export interface BatchProcessResult {
  processedJobs: AutomationJob[];
  newJobs: AutomationJob[];
  executions: WorkflowExecution[];
}

export function createEnrollmentJob(
  workflow: Workflow,
  contact: Contact,
  nowIso: string = new Date().toISOString()
): { job: AutomationJob | null; enrollmentId: string } {
  const triggerNode = workflow.nodes.find((n) => n.data.category === 'trigger');
  const enrollmentId = `enr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (!triggerNode) {
    return { job: null, enrollmentId };
  }
  const job: AutomationJob = {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    orgId: workflow.orgId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    enrollmentId,
    contactId: contact.id,
    nodeId: triggerNode.id,
    status: 'pending',
    scheduledFor: nowIso,
    attempts: 0,
    maxAttempts: 3,
    idempotencyKey: `${workflow.id}:v${workflow.version}:${enrollmentId}:${triggerNode.id}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return { job, enrollmentId };
}

function evaluateConditionNode(
  node: WorkflowNode,
  contact: Contact,
  deps: ExecutionDependencies
): { branch: 'true' | 'false'; detail: string } {
  const cfg = node.data.config;
  const subtype = node.data.subtype;

  if (subtype === 'lead_score_condition') {
    const threshold = Number(cfg.threshold ?? 50);
    const passed = contact.leadScore >= threshold;
    return {
      branch: passed ? 'true' : 'false',
      detail: `Lead score ${contact.leadScore} ${passed ? '>=' : '<'} threshold ${threshold}`,
    };
  }

  if (subtype === 'segment_membership') {
    const segmentId = String(cfg.segmentId || '');
    const segment = deps.segments.find((s) => s.id === segmentId);
    if (!segment) {
      return { branch: 'false', detail: `Segment ${segmentId} not found` };
    }
    const members = evaluateSegmentMembers(segment, [contact], {
      emailEvents: deps.emailEvents,
      formSubmissions: deps.formSubmissions,
    });
    const inSeg = members.length > 0;
    return {
      branch: inSeg ? 'true' : 'false',
      detail: inSeg ? `Contact matches segment "${segment.name}"` : `Contact not in segment "${segment.name}"`,
    };
  }

  if (subtype === 'email_engagement') {
    const eventType = String(cfg.eventType || 'opened');
    const matched = deps.emailEvents.some(
      (ev) => ev.contactId === contact.id && ev.eventType === eventType
    );
    return {
      branch: matched ? 'true' : 'false',
      detail: matched ? `Found "${eventType}" engagement event` : `No "${eventType}" event recorded`,
    };
  }

  // Default property condition
  const field = String(cfg.field || 'country');
  const expected = String(cfg.value || '').toLowerCase();
  const actual = String(
    (contact as unknown as Record<string, unknown>)[field] ??
      contact.customProperties?.[field] ??
      ''
  ).toLowerCase();
  const passed = expected ? actual === expected : actual.length > 0;
  return {
    branch: passed ? 'true' : 'false',
    detail: `${field}="${actual}" ${passed ? 'matched' : 'did not match'} "${expected}"`,
  };
}

export async function processDueWorkflowJobs(
  workflows: Workflow[],
  jobs: AutomationJob[],
  deps: ExecutionDependencies,
  options?: { ignoreDelays?: boolean; maxBatchSize?: number }
): Promise<BatchProcessResult> {
  const now = new Date();
  const nowIso = now.toISOString();
  const maxBatch = options?.maxBatchSize ?? 25;

  const dueJobs = jobs
    .filter((j) => {
      if (j.status === 'pending') return true;
      if (j.status === 'delayed') {
        if (options?.ignoreDelays) return true;
        return Date.parse(j.scheduledFor) <= now.getTime();
      }
      return false;
    })
    .slice(0, maxBatch);

  const processedJobs: AutomationJob[] = [];
  const newJobs: AutomationJob[] = [];
  const executions: WorkflowExecution[] = [];
  const existingKeys = new Set(jobs.map((j) => j.idempotencyKey));

  for (const job of dueJobs) {
    const workflow = workflows.find((w) => w.id === job.workflowId);
    const contact = deps.contacts.find((c) => c.id === job.contactId);

    if (!workflow || !contact) {
      processedJobs.push({
        ...job,
        status: 'failed',
        attempts: job.attempts + 1,
        lastError: !workflow ? 'Workflow not found' : 'Contact not found',
        updatedAt: nowIso,
      });
      continue;
    }

    const node = workflow.nodes.find((n) => n.id === job.nodeId);
    if (!node) {
      processedJobs.push({
        ...job,
        status: 'failed',
        attempts: job.attempts + 1,
        lastError: `Node ${job.nodeId} missing in workflow version ${workflow.version}`,
        updatedAt: nowIso,
      });
      continue;
    }

    let nextEdges = workflow.edges.filter((e) => e.source === node.id);
    let execStatus: WorkflowExecution['status'] = 'completed';
    let detail = '';

    try {
      if (node.data.category === 'trigger') {
        detail = `Enrolled via trigger "${node.data.label}"`;
      } else if (node.data.category === 'condition') {
        const result = evaluateConditionNode(node, contact, deps);
        detail = result.detail;
        const matchingBranchEdges = nextEdges.filter(
          (e) =>
            e.sourceHandle === result.branch ||
            (e.label || '').toLowerCase() === result.branch
        );
        nextEdges = matchingBranchEdges.length > 0 ? matchingBranchEdges : [];
      } else if (node.data.category === 'delay') {
        const delayMinutes = Number(node.data.config.minutes ?? 60);
        const releaseAt = new Date(now.getTime() + delayMinutes * 60 * 1000).toISOString();
        if (job.status === 'pending' && !options?.ignoreDelays && delayMinutes > 0) {
          // Put current job into delayed wait state until releaseAt
          processedJobs.push({
            ...job,
            status: 'delayed',
            scheduledFor: releaseAt,
            updatedAt: nowIso,
          });
          executions.push({
            id: `exec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            orgId: workflow.orgId,
            workflowId: workflow.id,
            workflowName: workflow.name,
            enrollmentId: job.enrollmentId,
            contactId: contact.id,
            contactName: `${contact.firstName} ${contact.lastName}`,
            nodeId: node.id,
            nodeType: node.data.subtype,
            nodeLabel: node.data.label,
            status: 'delayed',
            detail: `Scheduled wait for ${delayMinutes} minute(s) until ${releaseAt}`,
            createdAt: nowIso,
          });
          continue;
        }
        detail = `Delay of ${delayMinutes} minute(s) elapsed`;
      } else if (node.data.category === 'action') {
        const cfg = node.data.config;
        switch (node.data.subtype) {
          case 'add_tag': {
            const tag = String(cfg.tag || 'automated').trim();
            const nextTags = Array.from(new Set([...(contact.tags || []), tag]));
            await deps.onUpdateContact(contact.id, { tags: nextTags });
            detail = `Added tag "${tag}"`;
            break;
          }
          case 'remove_tag': {
            const tag = String(cfg.tag || '').trim();
            const nextTags = (contact.tags || []).filter((t) => t !== tag);
            await deps.onUpdateContact(contact.id, { tags: nextTags });
            detail = `Removed tag "${tag}"`;
            break;
          }
          case 'update_lifecycle': {
            const stage = String(cfg.lifecycleStage || 'mql') as Contact['lifecycleStage'];
            await deps.onUpdateContact(contact.id, { lifecycleStage: stage });
            detail = `Updated lifecycle stage to "${stage}"`;
            break;
          }
          case 'update_property': {
            const field = String(cfg.field || 'leadStatus');
            const val = String(cfg.value || 'qualified');
            if (field === 'leadStatus') {
              await deps.onUpdateContact(contact.id, { leadStatus: val as Contact['leadStatus'] });
            } else {
              await deps.onUpdateContact(contact.id, {
                customProperties: { ...(contact.customProperties || {}), [field]: val },
              });
            }
            detail = `Updated ${field} to "${val}"`;
            break;
          }
          case 'send_email': {
            const subject = String(cfg.subject || 'Follow-up from our team');
            const body = String(cfg.body || 'Thank you for engaging with us.');
            const sendRes = await deps.onSendWorkflowEmail(contact, subject, body);
            detail = `${sendRes.deliveryMode === 'live' ? 'Live dispatch' : 'Simulated dispatch'}: ${sendRes.detail}`;
            break;
          }
          case 'create_notification': {
            const message = String(cfg.message || `Workflow "${workflow.name}" reached milestone for ${contact.email}`);
            await deps.onCreateNotification(`Workflow: ${workflow.name}`, message, 'workflow');
            detail = `Created internal team notification`;
            break;
          }
          default:
            detail = `Executed action ${node.data.subtype}`;
        }
      }

      processedJobs.push({
        ...job,
        status: 'completed',
        attempts: job.attempts + 1,
        updatedAt: nowIso,
      });

      executions.push({
        id: `exec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        orgId: workflow.orgId,
        workflowId: workflow.id,
        workflowName: workflow.name,
        enrollmentId: job.enrollmentId,
        contactId: contact.id,
        contactName: `${contact.firstName} ${contact.lastName}`,
        nodeId: node.id,
        nodeType: node.data.subtype,
        nodeLabel: node.data.label,
        status: execStatus,
        detail,
        createdAt: nowIso,
      });

      // Enqueue downstream nodes with idempotency keys
      for (const edge of nextEdges) {
        const key = `${workflow.id}:v${workflow.version}:${job.enrollmentId}:${edge.target}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        newJobs.push({
          id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          orgId: workflow.orgId,
          workflowId: workflow.id,
          workflowVersion: workflow.version,
          enrollmentId: job.enrollmentId,
          contactId: contact.id,
          nodeId: edge.target,
          status: 'pending',
          scheduledFor: nowIso,
          attempts: 0,
          maxAttempts: 3,
          idempotencyKey: key,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Execution error';
      const nextAttempts = job.attempts + 1;
      const exhausted = nextAttempts >= job.maxAttempts;
      processedJobs.push({
        ...job,
        status: exhausted ? 'failed' : 'pending',
        attempts: nextAttempts,
        lastError: message,
        scheduledFor: new Date(now.getTime() + 60000).toISOString(),
        updatedAt: nowIso,
      });
      executions.push({
        id: `exec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        orgId: workflow.orgId,
        workflowId: workflow.id,
        workflowName: workflow.name,
        enrollmentId: job.enrollmentId,
        contactId: contact.id,
        contactName: `${contact.firstName} ${contact.lastName}`,
        nodeId: node.id,
        nodeType: node.data.subtype,
        nodeLabel: node.data.label,
        status: 'failed',
        detail: message,
        createdAt: nowIso,
      });
    }
  }

  return { processedJobs, newJobs, executions };
}
