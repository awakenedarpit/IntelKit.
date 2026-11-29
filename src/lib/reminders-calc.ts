import type { ReminderType } from './types';

export function calculateReminderDateTime(
  deadline: string | null | undefined,
  type: ReminderType,
  customDate?: string,
): string {
  if (type === 'custom' && customDate) {
    const parsed = new Date(customDate.includes('T') ? customDate : `${customDate}T09:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  if (deadline) {
    const deadlineDate = new Date(deadline.includes('T') ? deadline : `${deadline}T09:00:00Z`);
    if (!Number.isNaN(deadlineDate.getTime())) {
      const copy = new Date(deadlineDate);
      if (type === '7_days') copy.setUTCDate(copy.getUTCDate() - 7);
      else if (type === '3_days') copy.setUTCDate(copy.getUTCDate() - 3);
      else if (type === '1_day') copy.setUTCDate(copy.getUTCDate() - 1);
      // 'deadline_day' keeps copy as deadline date
      return copy.toISOString();
    }
  }

  // Fallback: 3 days from now
  const fallback = new Date();
  fallback.setUTCDate(fallback.getUTCDate() + 3);
  fallback.setUTCHours(9, 0, 0, 0);
  return fallback.toISOString();
}

export function computeUrgency(deadlineStr: string | null | undefined): {
  urgency: 'low' | 'medium' | 'high' | 'critical';
  daysRemaining: number | null;
} {
  if (!deadlineStr) return { urgency: 'low', daysRemaining: null };

  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const dateMatch = deadlineStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let deadlineUtc: number;

  if (dateMatch) {
    deadlineUtc = Date.UTC(
      parseInt(dateMatch[1], 10),
      parseInt(dateMatch[2], 10) - 1,
      parseInt(dateMatch[3], 10),
    );
  } else {
    const d = new Date(deadlineStr);
    if (Number.isNaN(d.getTime())) return { urgency: 'low', daysRemaining: null };
    deadlineUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  const diffMs = deadlineUtc - todayUtc;
  const daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24));

  // Deadline today (0) or overdue (< 0) -> critical urgency
  if (daysRemaining <= 0) return { urgency: 'critical', daysRemaining };
  // 1-2 days remaining -> high urgency
  if (daysRemaining <= 2) return { urgency: 'high', daysRemaining };
  // 3-7 days remaining -> medium urgency
  if (daysRemaining <= 7) return { urgency: 'medium', daysRemaining };
  // > 7 days remaining -> low urgency
  return { urgency: 'low', daysRemaining };
}
