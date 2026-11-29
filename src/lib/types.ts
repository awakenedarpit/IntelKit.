// IntelKit Core Types and Supabase Entity Contracts

// ---------------------------------------------------------------------------
// 0. Resume Extraction Types (PDF Import)
// ---------------------------------------------------------------------------
export interface ResumeEducationDetail {
  institution: string;
  degree: string;
  branch?: string | null;
  start_year?: string | null;
  grad_year?: string | null;
  current_year?: string | null;
  cgpa?: string | null;
  coursework?: string[] | null;
}

export interface ResumeSkillsBreakdown {
  languages?: string[];
  frameworks?: string[];
  databases?: string[];
  tools?: string[];
  cloud?: string[];
  ai_ml?: string[];
  other?: string[];
  [key: string]: string[] | undefined;
}

export interface ResumeProject {
  title: string;
  desc?: string | null;
  tech?: string[] | null;
  contributions?: string[] | null;
  github?: string | null;
  live_url?: string | null;
}

export interface ResumeExperience {
  org: string;
  role: string;
  type?: string | null;
  dates?: string | null;
  responsibilities?: string[] | null;
  achievements?: string[] | null;
}

export interface ResumePersonalInfo {
  name?: string | null;
  headline?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedin?: string | null;
  github?: string | null;
  portfolio?: string | null;
}

export interface ExtractedResumeData {
  personal_info: ResumePersonalInfo;
  education_details: ResumeEducationDetail[];
  skills_breakdown: ResumeSkillsBreakdown;
  projects: ResumeProject[];
  experience: ResumeExperience[];
  certifications: string[];
  awards: string[];
  hackathons: string[];
  extracurriculars: string[];
  interests: string[];
}

export type ImportSection =
  | 'personal_info'
  | 'education_details'
  | 'skills_breakdown'
  | 'projects'
  | 'experience'
  | 'certifications'
  | 'achievements';

export interface ExtendedUserProfile extends UserProfile {
  headline?: string;
  phone?: string;
  location?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  education_details?: ResumeEducationDetail[];
  skills_breakdown?: ResumeSkillsBreakdown;
  projects?: ResumeProject[];
  experience?: ResumeExperience[];
  certifications?: string[];
  achievements?: string[];
}

// ---------------------------------------------------------------------------
// 1. Opportunity Contracts
// ---------------------------------------------------------------------------
export type OpportunityVisibility = 'approved' | 'pending' | 'rejected' | 'archived';

export type Opportunity = {
  id: string;
  title: string;
  organization: string;
  category: string;
  type: string;
  location: string;
  mode: string;
  deadline: string | null;
  url: string;
  description: string;
  eligibility: string[];
  skills: string[];
  source: string;
  created_at?: string;
  updated_at?: string;
  stipend?: string | null;
  featured?: boolean;
  tags?: string[];
  visibility_status?: OpportunityVisibility;
  submitted_by?: string | null;
  is_community?: boolean;
};

// ---------------------------------------------------------------------------
// 2. User Profile Contracts
// ---------------------------------------------------------------------------
export interface EducationDetail {
  institution?: string | null;
  degree?: string | null;
  branch?: string | null;
  start_year?: string | number | null;
  grad_year?: string | number | null;
  current_year?: string | number | null;
  cgpa?: string | number | null;
  coursework?: string[] | null;
}

export interface SkillsBreakdown {
  languages?: string[];
  frameworks?: string[];
  databases?: string[];
  tools?: string[];
  cloud?: string[];
  ai_ml?: string[];
  other?: string[];
  [key: string]: string[] | undefined;
}

export interface ProjectItem {
  title: string;
  description?: string | null;
  desc?: string | null;
  tech?: string[] | string | null;
  technologies?: string[] | string | null;
  contributions?: string[] | string | null;
  github?: string | null;
  github_url?: string | null;
  live_url?: string | null;
}

export interface ExperienceItem {
  org?: string | null;
  company?: string | null;
  role: string;
  type?: string | null;
  dates?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  responsibilities?: string[] | string | null;
  achievements?: string[] | string | null;
}

export interface CertificationItem {
  name: string;
  issuer?: string | null;
  date?: string | null;
  url?: string | null;
}

export interface AchievementItem {
  title: string;
  description?: string | null;
  desc?: string | null;
  date?: string | null;
  type?: string | null;
}

export interface UserProfile {
  id: string;
  full_name: string;
  display_name?: string;
  headline?: string;
  phone?: string;
  location?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  education: string;
  education_details?: EducationDetail[];
  skills: string | string[];
  skills_breakdown?: SkillsBreakdown;
  interests: string;
  projects?: ProjectItem[];
  experience?: ExperienceItem[];
  certifications?: (CertificationItem | string)[];
  achievements?: (AchievementItem | string)[];
  resume_path?: string;
  created_at?: string;
  updated_at?: string;
}

// ---------------------------------------------------------------------------
// 3. User Applications Contracts (Application Tracker 2.0)
// ---------------------------------------------------------------------------
export const APPLICATION_STATUSES = [
  'Interested',
  'Saved',
  'Preparing',
  'Ready',
  'Applied',
  'Under Review',
  'Shortlisted',
  'Interview Round',
  'Selected',
  'Rejected',
  'Withdrawn',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface ActivityHistoryItem {
  id: string;
  action: string;
  from_status?: ApplicationStatus | string;
  to_status?: ApplicationStatus | string;
  previousStatus?: string;
  description?: string;
  details?: string;
  timestamp: string;
}

export interface UserApplication {
  id: string;
  user_id: string;
  opportunity_id: string;
  application_status: ApplicationStatus;
  applied_at: string | null;
  personal_notes: string;
  activity_history: ActivityHistoryItem[];
  opportunity?: Opportunity | null;
  deadline?: string | null;
  created_at: string;
  updated_at: string;
}

// Backward-compatible alias
export type Application = UserApplication;

// ---------------------------------------------------------------------------
// 4. Opportunity Reminders Contracts
// ---------------------------------------------------------------------------
export const REMINDER_TYPES = [
  '7_days',
  '3_days',
  '1_day',
  'deadline_day',
  'custom',
] as const;

export type ReminderType = (typeof REMINDER_TYPES)[number];

export const REMINDER_DELIVERY_STATUSES = [
  'pending',
  'scheduled',
  'sent',
  'failed',
  'dismissed',
] as const;

export type ReminderDeliveryStatus = (typeof REMINDER_DELIVERY_STATUSES)[number];

export interface OpportunityReminder {
  id: string;
  user_id: string;
  opportunity_id: string;
  reminder_datetime: string;
  reminder_type: ReminderType;
  is_enabled: boolean;
  delivery_status: ReminderDeliveryStatus;
  created_at: string;
  updated_at?: string;
  opportunity?: Opportunity | null;
}

// ---------------------------------------------------------------------------
// 5. Notification History Contracts
// ---------------------------------------------------------------------------
export const NOTIFICATION_CHANNELS = [
  'in_app',
  'email',
  'telegram',
  'push',
] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_STATUSES = [
  'unread',
  'read',
  'sent',
  'delivered',
  'failed',
] as const;

export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

export interface NotificationItem {
  id: string;
  user_id: string;
  opportunity_id?: string | null;
  reminder_id?: string | null;
  notification_channel: NotificationChannel;
  title: string;
  message: string;
  delivery_status: NotificationDeliveryStatus;
  sent_at: string;
  created_at?: string;
  opportunity?: Opportunity | null;
}

// ---------------------------------------------------------------------------
// 6. Opportunity Submissions Contracts (Community Pool)
// ---------------------------------------------------------------------------
export const SUBMISSION_STATUSES = [
  'Pending',
  'Processing',
  'Approved',
  'Rejected',
  'Duplicate',
] as const;

export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export interface OpportunitySubmission {
  id: string;
  submitted_by?: string | null;
  submitted_url: string;
  opportunity_id?: string | null;
  category: string;
  submission_status: SubmissionStatus;
  moderation_notes?: string | null;
  created_at: string;
  updated_at: string;
  opportunity?: Opportunity | null;
}

// ---------------------------------------------------------------------------
// 7. AI Opportunity Fit Report Contracts
// ---------------------------------------------------------------------------
export const ELIGIBILITY_STATUSES = [
  'Eligible',
  'Potentially Eligible',
  'Not Eligible',
  'Insufficient Info',
] as const;

export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number];

export const FIT_RECOMMENDATIONS = [
  'Apply Now',
  'Apply After Preparation',
  'Consider Alternatives',
  'Not Eligible',
] as const;

export type FitRecommendation = (typeof FIT_RECOMMENDATIONS)[number];

export const MATCH_CLASSIFICATIONS = [
  'Excellent',
  'Strong',
  'Moderate',
  'Low',
] as const;

export type MatchClassification = (typeof MATCH_CLASSIFICATIONS)[number];

export const CRITERION_STATUSES = [
  'Meets',
  'Needs verification',
  'Partial match',
  'Missing',
  'Relevant',
] as const;

export type CriterionStatus = (typeof CRITERION_STATUSES)[number];

export interface EligibilityCriterion {
  requirement: string;
  student_profile_value: string;
  status: CriterionStatus;
  is_mandatory: boolean;
  notes?: string;
}

export interface SkillsMatchAnalysis {
  matching_skills: string[];
  partially_matching_skills: string[];
  missing_skills: string[];
  transferable_skills: string[];
  match_percentage: number;
}

export interface ScoreCategory {
  score: number; // 0-100 or weighted points
  weight: number; // e.g. 0.3 for 30%
  max: number; // max points in this category
  details?: string;
}

export interface ScoreBreakdown {
  eligibility: ScoreCategory; // Weight 30%
  skills: ScoreCategory;      // Weight 30%
  experience: ScoreCategory;  // Weight 20%
  interest: ScoreCategory;    // Weight 10%
  readiness: ScoreCategory;   // Weight 10%
}

export interface PersonalizedRecommendations {
  roadmap: string[];
  highlight_projects: string[];
  application_tips: string[];
}

export interface FitReportData {
  summary: string;
  match_classification: MatchClassification;
  mandatory_failure: boolean;
  mandatory_failure_reason?: string | null;
  score_breakdown: ScoreBreakdown;
  eligibility_breakdown: EligibilityCriterion[];
  skills_analysis: SkillsMatchAnalysis;
  strengths: string[];
  skill_gaps: string[];
  personalized_recommendations: PersonalizedRecommendations;
  final_recommendation_rationale: string;
}

export interface FitReport {
  id: string;
  user_id: string;
  opportunity_id: string;
  overall_score: number;
  eligibility_status: EligibilityStatus;
  recommendation: FitRecommendation;
  report_data: FitReportData;
  created_at: string;
  updated_at: string;
  opportunity?: Opportunity | null;
}
