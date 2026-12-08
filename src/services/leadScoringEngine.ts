import type {
  Contact,
  EmailEvent,
  FormSubmission,
  LeadScoreHistory,
  LeadScoringRule,
  QualificationStatus,
} from '../types/domain';

export function deriveQualificationStatus(score: number): QualificationStatus {
  if (score >= 80) return 'qualified';
  if (score >= 50) return 'hot';
  if (score >= 25) return 'warm';
  return 'cold';
}

export interface ScoreEvaluationResult {
  newScore: number;
  qualificationStatus: QualificationStatus;
  matchedRules: Array<{
    rule: LeadScoringRule;
    reason: string;
  }>;
  historyEntries: Array<Omit<LeadScoreHistory, 'id' | 'createdAt'>>;
}

export function evaluateLeadScore(
  contact: Contact,
  rules: LeadScoringRule[],
  events: EmailEvent[],
  submissions: FormSubmission[]
): ScoreEvaluationResult {
  const activeRules = rules.filter((r) => r.active);
  const matchedRules: Array<{ rule: LeadScoringRule; reason: string }> = [];

  for (const rule of activeRules) {
    let isMatch = false;
    let reason = '';

    if (rule.operator === 'event_occurred') {
      if (rule.field === 'email_opened') {
        const count = events.filter(
          (e) => e.contactId === contact.id && e.eventType === 'opened'
        ).length;
        if (count > 0) {
          isMatch = true;
          reason = `Opened ${count} campaign email${count > 1 ? 's' : ''}`;
        }
      } else if (rule.field === 'link_clicked') {
        const count = events.filter(
          (e) => e.contactId === contact.id && e.eventType === 'clicked'
        ).length;
        if (count > 0) {
          isMatch = true;
          reason = `Clicked ${count} campaign link${count > 1 ? 's' : ''}`;
        }
      } else if (rule.field === 'form_submitted') {
        const count = submissions.filter(
          (s) =>
            s.contactId === contact.id ||
            s.email.toLowerCase() === contact.email.toLowerCase()
        ).length;
        if (count > 0) {
          isMatch = true;
          reason = `Submitted ${count} marketing form${count > 1 ? 's' : ''}`;
        }
      } else if (rule.field === 'unsubscribed') {
        if (contact.consentStatus === 'unsubscribed') {
          isMatch = true;
          reason = 'Contact unsubscribed from marketing communications';
        }
      }
    } else {
      const rawValue =
        rule.field in contact
          ? (contact as unknown as Record<string, unknown>)[rule.field]
          : contact.customProperties?.[rule.field];
      const strVal = String(rawValue ?? '').toLowerCase();
      const targetVal = rule.value.trim().toLowerCase();

      if (rule.operator === 'equals' && strVal === targetVal) {
        isMatch = true;
        reason = `${rule.field} matches "${rule.value}"`;
      } else if (rule.operator === 'contains' && targetVal && strVal.includes(targetVal)) {
        isMatch = true;
        reason = `${rule.field} contains "${rule.value}"`;
      } else if (rule.operator === 'greater_than') {
        const num = Number(rawValue);
        const target = Number(rule.value);
        if (Number.isFinite(num) && Number.isFinite(target) && num > target) {
          isMatch = true;
          reason = `${rule.field} (${num}) > ${target}`;
        }
      }
    }

    if (isMatch) {
      matchedRules.push({ rule, reason });
    }
  }

  let runningScore = 0;
  const historyEntries: Array<Omit<LeadScoreHistory, 'id' | 'createdAt'>> = [];

  for (const { rule, reason } of matchedRules) {
    const previousScore = runningScore;
    runningScore = Math.max(-100, Math.min(1000, runningScore + rule.points));
    historyEntries.push({
      orgId: contact.orgId,
      contactId: contact.id,
      ruleId: rule.id,
      ruleName: rule.name,
      previousScore,
      pointsDelta: rule.points,
      newScore: runningScore,
      reason,
    });
  }

  return {
    newScore: runningScore,
    qualificationStatus: deriveQualificationStatus(runningScore),
    matchedRules,
    historyEntries,
  };
}
