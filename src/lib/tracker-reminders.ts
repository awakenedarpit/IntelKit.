import type {
  Opportunity,
  UserApplication,
  OpportunityReminder,
  NotificationItem,
  ReminderType,
  ApplicationStatus,
  ActivityHistoryItem,
} from './types';

export {
  type Opportunity,
  type UserApplication,
  type OpportunityReminder,
  type NotificationItem,
  type ReminderType,
  type ApplicationStatus,
  type ActivityHistoryItem,
};

export interface ActivityItem {
  id: string;
  action: string;
  description?: string;
  timestamp: string;
  from_status?: ApplicationStatus | string;
  to_status?: ApplicationStatus | string;
  details?: string;
  previousStatus?: string;
  newStatus?: string;
}

// Application Tracker 2.0 Primary Summary & Kanban Stages
export type TrackerStage =
  | 'Interested'
  | 'Preparing'
  | 'Applied'
  | 'Under Review'
  | 'Shortlisted'
  | 'Selected'
  | 'Rejected'
  | 'Withdrawn';

export const TRACKER_STAGES: TrackerStage[] = [
  'Interested',
  'Preparing',
  'Applied',
  'Under Review',
  'Shortlisted',
  'Selected',
  'Rejected',
  'Withdrawn',
];

export const STAGE_CONFIG: Record<
  TrackerStage,
  { label: string; dotColor: string; bg: string; color: string; description: string }
> = {
  Interested: {
    label: 'Interested',
    dotColor: '#3B82F6', // Blue
    bg: '#EFF6FF',
    color: '#1D4ED8',
    description: 'Saved on radar, researching criteria',
  },
  Preparing: {
    label: 'Preparing',
    dotColor: '#8B5CF6', // Purple
    bg: '#F5F3FF',
    color: '#6D28D9',
    description: 'Drafting essays, updating CV, getting references',
  },
  Applied: {
    label: 'Applied',
    dotColor: '#20BF7A', // Mint
    bg: '#EAF7F1',
    color: '#063D2E',
    description: 'Application officially submitted',
  },
  'Under Review': {
    label: 'Under Review',
    dotColor: '#F59E0B', // Amber
    bg: '#FEF3C7',
    color: '#B45309',
    description: 'Assessment, screening, or review in progress',
  },
  Shortlisted: {
    label: 'Shortlisted',
    dotColor: '#06B6D4', // Cyan
    bg: '#ECFEFF',
    color: '#0E7490',
    description: 'Selected for interview or next competitive stage',
  },
  Selected: {
    label: 'Selected',
    dotColor: '#10B981', // Emerald
    bg: '#D1FAE5',
    color: '#047857',
    description: 'Offer received or chosen as winner/fellow',
  },
  Rejected: {
    label: 'Rejected',
    dotColor: '#EF4444', // Red
    bg: '#FEE2E2',
    color: '#B91C1C',
    description: 'Not selected for this cohort',
  },
  Withdrawn: {
    label: 'Withdrawn',
    dotColor: '#6B7280', // Gray
    bg: '#F3F4F6',
    color: '#4B5563',
    description: 'Application voluntarily cancelled',
  },
};

export type UrgencyLevel = 'red' | 'orange' | 'yellow' | 'green' | 'none';

export interface UrgencyInfo {
  level: UrgencyLevel;
  daysLeft: number | null;
  label: string;
  badgeText: string;
  color: string;
  bg: string;
  borderColor: string;
}

/**
 * Calculates urgency relative to a target deadline date string.
 * Criteria strictly matching IntelKit specification:
 *  - Green: > 7 days remaining
 *  - Yellow: 3–7 days remaining
 *  - Orange: 1–2 days remaining
 *  - Red: Deadline today or overdue
 */
export function getUrgencyInfo(deadlineStr: string | null | undefined): UrgencyInfo {
  if (!deadlineStr) {
    return {
      level: 'none',
      daysLeft: null,
      label: 'No deadline set',
      badgeText: 'Flexible',
      color: '#6B7280',
      bg: '#F3F4F6',
      borderColor: '#E5E7EB',
    };
  }

  const deadlineDate = new Date(deadlineStr.includes('T') ? deadlineStr : `${deadlineStr}T23:59:59`);
  if (isNaN(deadlineDate.getTime())) {
    return {
      level: 'none',
      daysLeft: null,
      label: 'Invalid deadline',
      badgeText: 'Unknown',
      color: '#6B7280',
      bg: '#F3F4F6',
      borderColor: '#E5E7EB',
    };
  }

  const now = new Date();
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDeadline = new Date(
    deadlineDate.getFullYear(),
    deadlineDate.getMonth(),
    deadlineDate.getDate()
  ).getTime();

  const diffMs = startOfDeadline - startOfNow;
  const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    return {
      level: 'red',
      daysLeft,
      label: `Overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'}`,
      badgeText: `Overdue (${overdueDays}d)`,
      color: '#B91C1C',
      bg: '#FEE2E2',
      borderColor: '#FCA5A5',
    };
  }

  if (daysLeft === 0) {
    return {
      level: 'red',
      daysLeft: 0,
      label: 'Deadline is today!',
      badgeText: 'Due Today',
      color: '#DC2626',
      bg: '#FEE2E2',
      borderColor: '#F87171',
    };
  }

  if (daysLeft === 1) {
    return {
      level: 'orange',
      daysLeft: 1,
      label: 'Due tomorrow (1 day remaining)',
      badgeText: '1 day left',
      color: '#EA580C',
      bg: '#FFEDD5',
      borderColor: '#FDBA74',
    };
  }

  if (daysLeft === 2) {
    return {
      level: 'orange',
      daysLeft: 2,
      label: '2 days remaining',
      badgeText: '2 days left',
      color: '#C2410C',
      bg: '#FFEDD5',
      borderColor: '#FDBA74',
    };
  }

  if (daysLeft >= 3 && daysLeft <= 7) {
    return {
      level: 'yellow',
      daysLeft,
      label: `${daysLeft} days remaining`,
      badgeText: `${daysLeft} days left`,
      color: '#B45309',
      bg: '#FEF3C7',
      borderColor: '#FCD34D',
    };
  }

  // > 7 days
  return {
    level: 'green',
    daysLeft,
    label: `${daysLeft} days remaining`,
    badgeText: `${daysLeft}d remaining`,
    color: '#065F46',
    bg: '#EAF7F1',
    borderColor: '#A7F3D0',
  };
}

/**
 * Standardizes legacy and new status representations into TrackerStage.
 */
export function normalizeStage(rawStatus: string | null | undefined): TrackerStage {
  if (!rawStatus) return 'Interested';
  const clean = rawStatus.trim().toLowerCase();
  if (clean === 'saved' || clean === 'interested') return 'Interested';
  if (clean === 'preparing' || clean === 'ready') return 'Preparing';
  if (clean === 'applied') return 'Applied';
  if (clean === 'under review' || clean === 'assessment' || clean === 'reviewing') return 'Under Review';
  if (clean === 'shortlisted' || clean === 'interview' || clean === 'interview round') return 'Shortlisted';
  if (clean === 'selected' || clean === 'offer') return 'Selected';
  if (clean === 'rejected') return 'Rejected';
  if (clean === 'withdrawn') return 'Withdrawn';
  return 'Interested';
}

/**
 * Calculates reminder datetime based on opportunity deadline and reminder type.
 */
export function calculateReminderDate(deadlineStr: string, type: ReminderType): string | null {
  const deadline = new Date(deadlineStr.includes('T') ? deadlineStr : `${deadlineStr}T23:59:59`);
  if (isNaN(deadline.getTime())) return null;

  const reminder = new Date(deadline);
  reminder.setHours(9, 0, 0, 0);

  if (type === '7_days') {
    reminder.setDate(reminder.getDate() - 7);
  } else if (type === '3_days') {
    reminder.setDate(reminder.getDate() - 3);
  } else if (type === '1_day') {
    reminder.setDate(reminder.getDate() - 1);
  } else if (type === 'deadline_day') {
    // 9 AM on deadline day
  }

  return reminder.toISOString();
}

export function formatFriendlyDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Not set';
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}
