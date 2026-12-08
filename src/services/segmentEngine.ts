import type {
  Contact,
  EmailEvent,
  FormSubmission,
  Segment,
  SegmentCondition,
} from '../types/domain';

export interface SegmentEvalContext {
  emailEvents: EmailEvent[];
  formSubmissions: FormSubmission[];
  nowMs?: number;
}

function getContactFieldValue(contact: Contact, field: string): unknown {
  switch (field) {
    case 'country':
      return contact.country || '';
    case 'city':
      return contact.city || '';
    case 'lifecycleStage':
      return contact.lifecycleStage;
    case 'leadStatus':
      return contact.leadStatus;
    case 'leadScore':
      return contact.leadScore;
    case 'companyName':
      return contact.companyName || '';
    case 'companyId':
      return contact.companyId || '';
    case 'consentStatus':
      return contact.consentStatus;
    case 'source':
      return contact.source || '';
    case 'jobTitle':
      return contact.jobTitle || '';
    case 'email':
      return contact.email;
    case 'lastActivityAt':
      return contact.lastActivityAt || contact.updatedAt || contact.createdAt || '';
    default:
      if (field.startsWith('custom.')) {
        const key = field.slice(7);
        return contact.customProperties?.[key] ?? '';
      }
      return contact.customProperties?.[field] ?? '';
  }
}

export function evaluateCondition(
  contact: Contact,
  condition: SegmentCondition,
  ctx: SegmentEvalContext
): boolean {
  const nowMs = ctx.nowMs ?? Date.now();
  let matched = false;

  switch (condition.operator) {
    case 'equals': {
      const raw = getContactFieldValue(contact, condition.field);
      matched = String(raw).toLowerCase() === condition.value.trim().toLowerCase();
      break;
    }
    case 'not_equals': {
      const raw = getContactFieldValue(contact, condition.field);
      matched = String(raw).toLowerCase() !== condition.value.trim().toLowerCase();
      break;
    }
    case 'contains': {
      const raw = getContactFieldValue(contact, condition.field);
      matched = String(raw).toLowerCase().includes(condition.value.trim().toLowerCase());
      break;
    }
    case 'greater_than': {
      const num = Number(getContactFieldValue(contact, condition.field));
      const target = Number(condition.value);
      matched = Number.isFinite(num) && Number.isFinite(target) && num > target;
      break;
    }
    case 'less_than': {
      const num = Number(getContactFieldValue(contact, condition.field));
      const target = Number(condition.value);
      matched = Number.isFinite(num) && Number.isFinite(target) && num < target;
      break;
    }
    case 'in_last_days': {
      const days = Number(condition.value);
      const rawDate = String(getContactFieldValue(contact, condition.field));
      const ts = Date.parse(rawDate);
      if (Number.isFinite(days) && Number.isFinite(ts)) {
        const diffDays = (nowMs - ts) / (1000 * 60 * 60 * 24);
        matched = diffDays <= days;
      } else {
        matched = false;
      }
      break;
    }
    case 'has_tag': {
      const needle = condition.value.trim().toLowerCase();
      matched = (contact.tags || []).some((t) => t.toLowerCase() === needle);
      break;
    }
    case 'opened_campaign': {
      const campaignId = condition.value.trim();
      matched = ctx.emailEvents.some(
        (ev) =>
          ev.contactId === contact.id &&
          ev.eventType === 'opened' &&
          (!campaignId || ev.campaignId === campaignId)
      );
      break;
    }
    case 'submitted_form': {
      const formId = condition.value.trim();
      matched = ctx.formSubmissions.some(
        (sub) =>
          (sub.contactId === contact.id ||
            sub.email.toLowerCase() === contact.email.toLowerCase()) &&
          (!formId || sub.formId === formId)
      );
      break;
    }
    default:
      matched = false;
  }

  return condition.negate ? !matched : matched;
}

export function evaluateSegmentMembers(
  segment: Segment,
  contacts: Contact[],
  ctx: SegmentEvalContext
): Contact[] {
  if (segment.type === 'static') {
    const idSet = new Set(segment.staticContactIds || []);
    return contacts.filter((c) => idSet.has(c.id));
  }

  if (!segment.conditions || segment.conditions.length === 0) {
    return contacts;
  }

  return contacts.filter((contact) => {
    if (segment.operator === 'OR') {
      return segment.conditions.some((cond) => evaluateCondition(contact, cond, ctx));
    }
    return segment.conditions.every((cond) => evaluateCondition(contact, cond, ctx));
  });
}
