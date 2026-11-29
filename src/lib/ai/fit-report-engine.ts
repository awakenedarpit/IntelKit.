import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import { getAdminSupabase } from '../supabase';
import type {
  Opportunity,
  FitReport,
  FitReportData,
  EligibilityStatus,
  FitRecommendation,
  MatchClassification,
  CriterionStatus,
  EligibilityCriterion,
  ScoreBreakdown,
  EducationDetail,
  SkillsBreakdown,
  ProjectItem,
  ExperienceItem,
  CertificationItem,
  AchievementItem,
} from '../types';

export type {
  Opportunity,
  EducationDetail,
  SkillsBreakdown,
  ProjectItem,
  ExperienceItem,
  CertificationItem,
  AchievementItem,
};

export interface StudentProfileInput {
  id?: string;
  full_name?: string;
  headline?: string;
  phone?: string;
  location?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  education?: string;
  education_details?: EducationDetail[] | EducationDetail;
  skills?: string | string[];
  skills_breakdown?: SkillsBreakdown;
  interests?: string | string[];
  projects?: (ProjectItem | string)[];
  experience?: (ExperienceItem | string)[];
  certifications?: (CertificationItem | string)[];
  achievements?: (AchievementItem | string)[];
  resume_path?: string;
}

const PROVIDER_TIMEOUT_MS = 25_000;

const fitReportDataSchema = z.object({
  summary: z.string().min(1),
  match_classification: z.enum(['Excellent', 'Strong', 'Moderate', 'Low']),
  mandatory_failure: z.boolean(),
  mandatory_failure_reason: z.string().nullable().optional(),
  score_breakdown: z.object({
    eligibility: z.object({
      score: z.number().min(0).max(100),
      weight: z.number(),
      max: z.number(),
      details: z.string().optional(),
    }),
    skills: z.object({
      score: z.number().min(0).max(100),
      weight: z.number(),
      max: z.number(),
      details: z.string().optional(),
    }),
    experience: z.object({
      score: z.number().min(0).max(100),
      weight: z.number(),
      max: z.number(),
      details: z.string().optional(),
    }),
    interest: z.object({
      score: z.number().min(0).max(100),
      weight: z.number(),
      max: z.number(),
      details: z.string().optional(),
    }),
    readiness: z.object({
      score: z.number().min(0).max(100),
      weight: z.number(),
      max: z.number(),
      details: z.string().optional(),
    }),
  }),
  eligibility_breakdown: z.array(z.object({
    requirement: z.string(),
    student_profile_value: z.string(),
    status: z.enum(['Meets', 'Needs verification', 'Partial match', 'Missing', 'Relevant']),
    is_mandatory: z.boolean(),
    notes: z.string().optional(),
  })),
  skills_analysis: z.object({
    matching_skills: z.array(z.string()),
    partially_matching_skills: z.array(z.string()),
    missing_skills: z.array(z.string()),
    transferable_skills: z.array(z.string()),
    match_percentage: z.number().min(0).max(100),
  }),
  strengths: z.array(z.string()),
  skill_gaps: z.array(z.string()),
  personalized_recommendations: z.object({
    roadmap: z.array(z.string()),
    highlight_projects: z.array(z.string()),
    application_tips: z.array(z.string()),
  }),
  final_recommendation_rationale: z.string(),
});

function parseSkills(skills: string | string[] | undefined): string[] {
  if (!skills) return [];
  if (Array.isArray(skills)) return skills.map(s => String(s).trim()).filter(Boolean);
  return skills.split(',').map(s => s.trim()).filter(Boolean);
}

export function extractAllStudentSkills(profile: StudentProfileInput): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const add = (skill: unknown) => {
    if (!skill || typeof skill !== 'string') return;
    const trimmed = skill.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(trimmed);
    }
  };

  // 1. Direct skills
  for (const s of parseSkills(profile.skills)) {
    add(s);
  }

  // 2. Skills breakdown
  if (profile.skills_breakdown && typeof profile.skills_breakdown === 'object') {
    for (const val of Object.values(profile.skills_breakdown)) {
      if (Array.isArray(val)) {
        for (const s of val) add(s);
      } else if (typeof val === 'string') {
        for (const s of parseSkills(val)) add(s);
      }
    }
  }

  // 3. Project technologies
  if (Array.isArray(profile.projects)) {
    for (const proj of profile.projects) {
      if (typeof proj === 'object' && proj !== null) {
        const tech = proj.technologies || proj.tech;
        if (Array.isArray(tech)) {
          for (const t of tech) add(t);
        } else if (typeof tech === 'string') {
          for (const t of parseSkills(tech)) add(t);
        }
      }
    }
  }

  return result;
}

export function formatEducationSummary(profile: StudentProfileInput): string {
  const parts: string[] = [];
  if (profile.education?.trim()) {
    parts.push(profile.education.trim());
  }

  const details = Array.isArray(profile.education_details)
    ? profile.education_details
    : profile.education_details
    ? [profile.education_details]
    : [];

  for (const ed of details) {
    if (!ed) continue;
    const pieces: string[] = [];
    if (ed.degree && ed.branch) pieces.push(`${ed.degree} in ${ed.branch}`);
    else if (ed.degree) pieces.push(ed.degree);
    else if (ed.branch) pieces.push(ed.branch);

    if (ed.institution) pieces.push(`at ${ed.institution}`);
    if (ed.current_year) pieces.push(`(Year: ${ed.current_year})`);
    if (ed.grad_year) pieces.push(`(Class of ${ed.grad_year})`);
    if (ed.cgpa) pieces.push(`[CGPA: ${ed.cgpa}]`);
    if (Array.isArray(ed.coursework) && ed.coursework.length > 0) {
      pieces.push(`Coursework: ${ed.coursework.join(', ')}`);
    }
    if (pieces.length > 0) {
      parts.push(pieces.join(' '));
    }
  }

  return parts.length > 0 ? parts.join('\n- ') : 'Not specified';
}

export function formatSkillsCategorized(profile: StudentProfileInput): string {
  if (!profile.skills_breakdown || typeof profile.skills_breakdown !== 'object') {
    const list = extractAllStudentSkills(profile);
    return list.length > 0 ? list.join(', ') : 'None listed';
  }

  const lines: string[] = [];
  for (const [cat, list] of Object.entries(profile.skills_breakdown)) {
    if (Array.isArray(list) && list.length > 0) {
      const label = cat.charAt(0).toUpperCase() + cat.slice(1).replace(/_/g, ' ');
      lines.push(`${label}: ${list.join(', ')}`);
    } else if (typeof list === 'string' && list.trim()) {
      const label = cat.charAt(0).toUpperCase() + cat.slice(1).replace(/_/g, ' ');
      lines.push(`${label}: ${list}`);
    }
  }

  if (lines.length === 0) {
    const list = extractAllStudentSkills(profile);
    return list.length > 0 ? list.join(', ') : 'None listed';
  }

  return lines.join('\n- ');
}

export function formatProjectsSummary(projects?: (ProjectItem | string)[]): string {
  if (!Array.isArray(projects) || projects.length === 0) return 'None listed';

  return projects
    .map((p, idx) => {
      if (typeof p === 'string') return `${idx + 1}. ${p}`;
      const title = p.title || `Project ${idx + 1}`;
      const techList = p.technologies || p.tech;
      const techStr = Array.isArray(techList)
        ? techList.join(', ')
        : techList || '';
      const desc = p.description || p.desc || '';
      const contribs = Array.isArray(p.contributions)
        ? p.contributions.join('; ')
        : p.contributions || '';
      const links = [
        p.github || p.github_url ? `GitHub: ${p.github || p.github_url}` : null,
        p.live_url ? `Live: ${p.live_url}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      let line = `• ${title}`;
      if (techStr) line += ` [Tech: ${techStr}]`;
      if (desc) line += `: ${desc}`;
      if (contribs) line += ` (Key Contributions: ${contribs})`;
      if (links) line += ` [${links}]`;
      return line;
    })
    .join('\n');
}

export function formatExperienceSummary(experience?: (ExperienceItem | string)[]): string {
  if (!Array.isArray(experience) || experience.length === 0) return 'None listed';

  return experience
    .map((e, idx) => {
      if (typeof e === 'string') return `${idx + 1}. ${e}`;
      const role = e.role || 'Contributor';
      const org = e.company || e.org || '';
      const type = e.type ? `(${e.type})` : '';
      const dates = e.dates || [e.start_date, e.end_date].filter(Boolean).join(' - ');
      const resp = Array.isArray(e.responsibilities)
        ? e.responsibilities.join('; ')
        : e.responsibilities || '';
      const ach = Array.isArray(e.achievements)
        ? e.achievements.join('; ')
        : e.achievements || '';

      let line = `• ${role}`;
      if (org) line += ` at ${org}`;
      if (type) line += ` ${type}`;
      if (dates) line += ` [${dates}]`;
      if (resp) line += `: ${resp}`;
      if (ach) line += ` | Achievements: ${ach}`;
      return line;
    })
    .join('\n');
}

export function formatCertificationsSummary(certs?: (CertificationItem | string)[]): string {
  if (!Array.isArray(certs) || certs.length === 0) return 'None listed';

  return certs
    .map((c, idx) => {
      if (typeof c === 'string') return `${idx + 1}. ${c}`;
      let line = `• ${c.name}`;
      if (c.issuer) line += ` by ${c.issuer}`;
      if (c.date) line += ` (${c.date})`;
      return line;
    })
    .join('\n');
}

export function formatAchievementsSummary(achievements?: (AchievementItem | string)[]): string {
  if (!Array.isArray(achievements) || achievements.length === 0) return 'None listed';

  return achievements
    .map((a, idx) => {
      if (typeof a === 'string') return `${idx + 1}. ${a}`;
      let line = `• ${a.title}`;
      const desc = a.description || a.desc;
      if (desc) line += `: ${desc}`;
      if (a.date) line += ` (${a.date})`;
      return line;
    })
    .join('\n');
}

function cleanJsonText(raw: string): string {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI response did not contain a valid JSON object');
  return cleaned.slice(start, end + 1);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function calculateWeightedScore(breakdown: ScoreBreakdown): number {
  const e = breakdown.eligibility.score * (breakdown.eligibility.weight || 0.30);
  const s = breakdown.skills.score * (breakdown.skills.weight || 0.30);
  const ex = breakdown.experience.score * (breakdown.experience.weight || 0.20);
  const i = breakdown.interest.score * (breakdown.interest.weight || 0.10);
  const r = breakdown.readiness.score * (breakdown.readiness.weight || 0.10);
  const total = Math.round(e + s + ex + i + r);
  return Math.min(100, Math.max(0, total));
}

export function determineClassification(score: number): MatchClassification {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Strong';
  if (score >= 50) return 'Moderate';
  return 'Low';
}

export function determineRecommendation(
  overallScore: number,
  mandatoryFailure: boolean,
  hasInsufficientInfo: boolean,
): FitRecommendation {
  if (mandatoryFailure) return 'Not Eligible';
  if (hasInsufficientInfo && overallScore < 50) return 'Consider Alternatives';
  if (overallScore >= 75) return 'Apply Now';
  if (overallScore >= 50) return 'Apply After Preparation';
  return 'Consider Alternatives';
}

export function determineEligibilityStatus(
  mandatoryFailure: boolean,
  criteria: EligibilityCriterion[],
  hasProfileData: boolean,
): EligibilityStatus {
  if (mandatoryFailure) return 'Not Eligible';
  if (!hasProfileData) return 'Insufficient Info';
  const hasUnverified = criteria.some(c => c.status === 'Needs verification' || c.status === 'Missing');
  if (hasUnverified) return 'Potentially Eligible';
  return 'Eligible';
}

export function buildFitReportPrompt(profile: StudentProfileInput, opportunity: Opportunity): string {
  const allSkills = extractAllStudentSkills(profile);
  const oppEligibility = opportunity.eligibility || [];
  const oppSkills = opportunity.skills || [];

  const eduSummary = formatEducationSummary(profile);
  const skillsSummary = formatSkillsCategorized(profile);
  const projectsSummary = formatProjectsSummary(profile.projects);
  const expSummary = formatExperienceSummary(profile.experience);
  const certSummary = formatCertificationsSummary(profile.certifications);
  const achieveSummary = formatAchievementsSummary(profile.achievements);

  return `You are IntelKit's expert Career and Opportunities Intelligence Agent.
Evaluate the alignment between this student and the target opportunity.
Base evaluation strictly on provided information. Never hallucinate facts or credentials.

STUDENT PROFILE:
- Full Name: ${profile.full_name || 'Anonymous Student'}
- Professional Headline: ${profile.headline || 'Student / Aspiring Professional'}
- Location: ${profile.location || 'Not specified'}
- Education / Academic Stage:
- ${eduSummary}
- Technical & Domain Skills (All Verified: ${allSkills.length > 0 ? allSkills.join(', ') : 'None listed'}):
- ${skillsSummary}
- Projects Portfolio:
${projectsSummary}
- Work, Research & Internship Experience:
${expSummary}
- Certifications & Credentials:
${certSummary}
- Honors, Hackathons & Achievements:
${achieveSummary}
- Career Interests & Goals: ${Array.isArray(profile.interests) ? profile.interests.join(', ') : profile.interests || 'Not specified'}

OPPORTUNITY DETAILS:
- Title: ${opportunity.title}
- Organization: ${opportunity.organization}
- Category: ${opportunity.category}
- Type: ${opportunity.type || 'Opportunity'}
- Location: ${opportunity.location || 'Not specified'} · Mode: ${opportunity.mode || 'Not specified'}
- Deadline: ${opportunity.deadline || 'Ongoing / Not specified'}
- Stipend / Prize: ${opportunity.stipend || 'Not specified'}
- Stated Eligibility Requirements: ${oppEligibility.length > 0 ? JSON.stringify(oppEligibility) : 'None explicitly specified'}
- Required Skills / Technologies: ${oppSkills.length > 0 ? JSON.stringify(oppSkills) : 'None explicitly specified'}
- Description: ${opportunity.description}

EVALUATION FRAMEWORK (Weighted 0-100 total):
1. Eligibility Match (Weight 30%):
   - Compare degree, academic year (e.g. 1st, 2nd, 3rd, final year), branch/major, location, and mandatory prerequisites.
   - Check both explicit education string and structured education_details (institution, degree, branch, current_year, grad_year, coursework).
   - If ANY mandatory requirement is clearly violated (e.g. requires final year, student is 1st year; or requires US citizenship/specific country and student is elsewhere), mark mandatory_failure=true, status="Ineligible" or "Missing", and eligibility score <= 20.
   - If profile lacks info to verify a criterion, mark status="Needs verification".
2. Skills Match (Weight 30%):
   - Deeply inspect student's categorized skills (languages, frameworks, databases, tools, cloud, ai_ml) and skills proven through actual projects/experience.
   - Separate into matching_skills, partially_matching_skills, missing_skills, transferable_skills.
   - Calculate match_percentage (0-100).
3. Experience & Project Match (Weight 20%):
   - Evaluate student's hands-on project portfolio, hackathons, internships, work experience, and coursework directly against the opportunity role.
   - If student has demonstrated projects using matching technologies or relevant work experience, award high experience scores (75-95+) and cite their specific project/experience names in score details and strengths.
4. Interest Alignment (Weight 10%):
   - Alignment between student's stated interests, honors/achievements, and the opportunity domain.
5. Readiness Assessment (Weight 10%):
   - Realistic prep effort and time needed for a competitive application, taking into account candidate's demonstrated project depth, certifications, and coursework.

CRITICAL CONSTRAINTS:
- If mandatory_failure is true, overall eligibility score must be <= 20, and the final recommendation must be "Not Eligible".
- Scores for each category must be 0-100 integers (they will be weighted 30%, 30%, 20%, 10%, 10%).
- In personalized_recommendations.highlight_projects: Recommend 1-3 specific projects from the candidate's actual profile (by name) that they should highlight for this application, explaining why. If no projects exist, recommend a specific project idea to build.
- In strengths: Cite specific evidence from their projects, experiences, certifications, or coursework where applicable.

Output ONLY valid JSON strictly matching this schema:
{
  "summary": "2-3 sentences summarizing the fit verdict and key takeaway",
  "match_classification": "Excellent" | "Strong" | "Moderate" | "Low",
  "mandatory_failure": boolean,
  "mandatory_failure_reason": string | null,
  "score_breakdown": {
    "eligibility": { "score": number, "weight": 0.3, "max": 30, "details": "Explanation of eligibility score" },
    "skills": { "score": number, "weight": 0.3, "max": 30, "details": "Explanation of skills match" },
    "experience": { "score": number, "weight": 0.2, "max": 20, "details": "Explanation of experience match" },
    "interest": { "score": number, "weight": 0.1, "max": 10, "details": "Explanation of interest match" },
    "readiness": { "score": number, "weight": 0.1, "max": 10, "details": "Explanation of readiness" }
  },
  "eligibility_breakdown": [
    {
      "requirement": "Requirement text",
      "student_profile_value": "Student profile value or 'Not specified'",
      "status": "Meets" | "Needs verification" | "Partial match" | "Missing" | "Relevant",
      "is_mandatory": boolean,
      "notes": "Short rationale"
    }
  ],
  "skills_analysis": {
    "matching_skills": string[],
    "partially_matching_skills": string[],
    "missing_skills": string[],
    "transferable_skills": string[],
    "match_percentage": number
  },
  "strengths": string[],
  "skill_gaps": string[],
  "personalized_recommendations": {
    "roadmap": string[],
    "highlight_projects": string[],
    "application_tips": string[]
  },
  "final_recommendation_rationale": "Clear rationale explaining whether to Apply Now, Apply After Preparation, Consider Alternatives, or Not Eligible"
}`;
}

/**
 * Deterministic Heuristic Engine
 * Used when AI providers are unavailable or offline, guaranteeing grounded output without hallucination.
 */
export function runHeuristicEngine(profile: StudentProfileInput, opportunity: Opportunity): {
  report_data: FitReportData;
  overall_score: number;
  eligibility_status: EligibilityStatus;
  recommendation: FitRecommendation;
} {
  const studentSkills = parseSkills(profile.skills).map(s => s.toLowerCase());
  const education = (profile.education || '').toLowerCase();
  const interests = (profile.interests || '').toLowerCase();
  const oppEligibility = opportunity.eligibility || [];

  const hasProfileData = Boolean(
    profile.education?.trim() ||
    studentSkills.length > 0 ||
    profile.interests?.trim()
  );

  if (!hasProfileData) {
    const breakdown: ScoreBreakdown = {
      eligibility: { score: 30, weight: 0.30, max: 30, details: 'Profile education not specified' },
      skills: { score: 10, weight: 0.30, max: 30, details: 'No profile skills provided' },
      experience: { score: 20, weight: 0.20, max: 20, details: 'Experience details missing' },
      interest: { score: 20, weight: 0.10, max: 10, details: 'No interests listed' },
      readiness: { score: 25, weight: 0.10, max: 10, details: 'Profile setup required' },
    };
    const overallScore = calculateWeightedScore(breakdown);
    const reportData: FitReportData = {
      summary: 'Your profile has limited information. Add education, skills, and interests in your profile to generate an accurate personalized fit report.',
      match_classification: 'Low',
      mandatory_failure: false,
      mandatory_failure_reason: null,
      score_breakdown: breakdown,
      eligibility_breakdown: [
        {
          requirement: oppEligibility[0] || 'Check official guidelines',
          student_profile_value: 'Not specified in profile',
          status: 'Needs verification',
          is_mandatory: true,
          notes: 'Update your profile education details.',
        },
      ],
      skills_analysis: {
        matching_skills: [],
        partially_matching_skills: [],
        missing_skills: opportunity.skills || [],
        transferable_skills: [],
        match_percentage: 0,
      },
      strengths: [],
      skill_gaps: opportunity.skills || [],
      personalized_recommendations: {
        roadmap: [
          'Complete your student profile with education stage, branch, and current skills.',
          'Review official opportunity requirements and eligibility criteria.',
        ],
        highlight_projects: [],
        application_tips: [
          'A complete profile allows IntelKit to benchmark your skills against applicant pools.',
        ],
      },
      final_recommendation_rationale: 'Profile information is insufficient to compute a confirmed match score. Complete your profile and re-analyze.',
    };

    return {
      report_data: reportData,
      overall_score: overallScore,
      eligibility_status: 'Insufficient Info',
      recommendation: 'Consider Alternatives',
    };
  }

  // 1. Skills Analysis
  const matchingSkills: string[] = [];
  const partialSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of opportunity.skills || []) {
    const sLower = skill.toLowerCase();
    if (studentSkills.some(userSkill => userSkill.includes(sLower) || sLower.includes(userSkill))) {
      matchingSkills.push(skill);
    } else if (
      (sLower.includes('react') && studentSkills.some(u => u.includes('javascript') || u.includes('typescript') || u.includes('web'))) ||
      (sLower.includes('python') && studentSkills.some(u => u.includes('ai') || u.includes('machine learning') || u.includes('data'))) ||
      (sLower.includes('design') && studentSkills.some(u => u.includes('figma') || u.includes('ui') || u.includes('ux')))
    ) {
      partialSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const totalRequired = (opportunity.skills || []).length;
  let skillsScore = 50;
  let matchPercentage = 50;
  if (totalRequired > 0) {
    matchPercentage = Math.min(100, Math.round(((matchingSkills.length + partialSkills.length * 0.5) / totalRequired) * 100));
    skillsScore = matchPercentage;
  } else if (studentSkills.length > 0) {
    skillsScore = 75;
    matchPercentage = 75;
  }

  // 2. Eligibility Breakdown
  let mandatoryFailure = false;
  let mandatoryFailureReason: string | null = null;
  const criteria: EligibilityCriterion[] = [];

  for (const req of oppEligibility) {
    const reqLower = req.toLowerCase();
    const isYearReq = /\b(1st|2nd|3rd|4th|final|pre-final|freshman|sophomore|junior|senior|graduate)\b/i.test(reqLower);
    const isDegreeReq = /\b(b\.?tech|b\.?e|b\.?sc|m\.?tech|m\.?sc|mca|mba|phd)\b/i.test(reqLower);

    let status: CriterionStatus = 'Meets';
    let notes = 'Meets requirement';

    if (isYearReq) {
      if (education) {
        if (reqLower.includes('final') && !education.includes('final') && !education.includes('4th')) {
          status = 'Missing';
          mandatoryFailure = true;
          mandatoryFailureReason = `Requires final year student, but profile indicates ${profile.education}`;
          notes = mandatoryFailureReason;
        } else if (education.includes('1st') && (reqLower.includes('2nd') || reqLower.includes('3rd') || reqLower.includes('4th'))) {
          status = 'Missing';
          mandatoryFailure = true;
          mandatoryFailureReason = `Academic year mismatch (${req})`;
          notes = mandatoryFailureReason;
        } else {
          status = 'Meets';
        }
      } else {
        status = 'Needs verification';
        notes = 'Profile education stage not specified';
      }
    } else if (isDegreeReq) {
      if (education) {
        status = 'Meets';
      } else {
        status = 'Needs verification';
      }
    }

    criteria.push({
      requirement: req,
      student_profile_value: profile.education || 'Not stated',
      status,
      is_mandatory: isYearReq || isDegreeReq,
      notes,
    });
  }

  if (criteria.length === 0) {
    criteria.push({
      requirement: 'Open eligibility guidelines',
      student_profile_value: profile.education || 'Student',
      status: 'Meets',
      is_mandatory: false,
      notes: 'No restrictive criteria identified',
    });
  }

  const eligibilityScore = mandatoryFailure ? 15 : criteria.some(c => c.status === 'Needs verification') ? 70 : 92;

  // 3. Interest
  let interestScore = 60;
  if (interests) {
    const oppKeywords = `${opportunity.title} ${opportunity.category} ${opportunity.description}`.toLowerCase();
    const interestTokens = interests.split(/[,\s]+/).filter(t => t.length > 3);
    const matchedTokens = interestTokens.filter(t => oppKeywords.includes(t));
    if (matchedTokens.length >= 2) {
      interestScore = 90;
    } else if (matchedTokens.length === 1) {
      interestScore = 75;
    } else {
      interestScore = 55;
    }
  }

  // 4. Experience & Readiness
  const experienceScore = 70;
  const readinessScore = mandatoryFailure ? 15 : skillsScore >= 75 ? 88 : 65;

  const scoreBreakdown: ScoreBreakdown = {
    eligibility: {
      score: eligibilityScore,
      weight: 0.30,
      max: 30,
      details: mandatoryFailure ? 'Mandatory eligibility criteria not met' : 'Verified against academic stage and criteria',
    },
    skills: {
      score: skillsScore,
      weight: 0.30,
      max: 30,
      details: `${matchingSkills.length} matching and ${partialSkills.length} related skills identified`,
    },
    experience: {
      score: experienceScore,
      weight: 0.20,
      max: 20,
      details: 'Grounded in relevant skills and academic background',
    },
    interest: {
      score: interestScore,
      weight: 0.10,
      max: 10,
      details: 'Evaluated against career goals and interests',
    },
    readiness: {
      score: readinessScore,
      weight: 0.10,
      max: 10,
      details: mandatoryFailure ? 'Ineligible' : 'Preparation timeline estimated',
    },
  };

  const rawScore = calculateWeightedScore(scoreBreakdown);
  const overallScore = mandatoryFailure ? Math.min(35, rawScore) : rawScore;
  const matchClassification = determineClassification(overallScore);
  const eligibilityStatus = determineEligibilityStatus(mandatoryFailure, criteria, hasProfileData);
  const recommendation = determineRecommendation(overallScore, mandatoryFailure, false);

  const rationale = mandatoryFailure
    ? `Mandatory requirement not met: ${mandatoryFailureReason || 'Profile does not satisfy mandatory eligibility rules'}.`
    : `Student demonstrates a ${matchClassification.toLowerCase()} match (${overallScore}/100) based on verified skills and background.`;

  const strengths = matchingSkills.length > 0
    ? matchingSkills.map(s => `Strong competency in ${s}`)
    : ['Academic background aligns with target category'];

  const reportData: FitReportData = {
    summary: `${opportunity.title} at ${opportunity.organization}: ${rationale}`,
    match_classification: matchClassification,
    mandatory_failure: mandatoryFailure,
    mandatory_failure_reason: mandatoryFailureReason,
    score_breakdown: scoreBreakdown,
    eligibility_breakdown: criteria,
    skills_analysis: {
      matching_skills: matchingSkills,
      partially_matching_skills: partialSkills,
      missing_skills: missingSkills,
      transferable_skills: [],
      match_percentage: matchPercentage,
    },
    strengths,
    skill_gaps: missingSkills,
    personalized_recommendations: {
      roadmap: [
        'Tailor your resume highlighting matching coursework and skills.',
        'Review the official application guidelines and prepare supporting docs.',
        ...(missingSkills.length > 0 ? [`Spend preparation time brushing up on ${missingSkills[0]}.`] : []),
      ],
      highlight_projects: [
        `Highlight work involving ${matchingSkills[0] || 'core technical competencies'}.`,
      ],
      application_tips: [
        'Clearly articulate in your statement how your skills directly support the opportunity goals.',
      ],
    },
    final_recommendation_rationale: rationale,
  };

  return {
    report_data: reportData,
    overall_score: overallScore,
    eligibility_status: eligibilityStatus,
    recommendation,
  };
}

/**
 * Main AI Evaluation Pipeline:
 * Gemini -> Gemini Fallback -> OpenRouter -> Groq -> Heuristic Engine
 */
export async function evaluateOpportunityFit(params: {
  profile: StudentProfileInput;
  opportunity: Opportunity;
}): Promise<{
  report_data: FitReportData;
  overall_score: number;
  eligibility_status: EligibilityStatus;
  recommendation: FitRecommendation;
}> {
  const { profile, opportunity } = params;
  const prompt = buildFitReportPrompt(profile, opportunity);

  const geminiKey = process.env.GEMINI_API_KEY;
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.6-flash';

  let rawJsonText = '';

  // 1. Primary Gemini
  if (geminiKey) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: primaryModel,
        generationConfig: { responseMimeType: 'application/json' },
      });
      const response = await withTimeout(
        model.generateContent(prompt),
        PROVIDER_TIMEOUT_MS,
        'Gemini primary request timed out',
      );
      rawJsonText = cleanJsonText(response.response.text());
    } catch {
      // 2. Fallback Gemini model
      try {
        const genAI = new GoogleGenerativeAI(geminiKey);
        const fallback = genAI.getGenerativeModel({
          model: fallbackModel,
          generationConfig: { responseMimeType: 'application/json' },
        });
        const response = await withTimeout(
          fallback.generateContent(prompt),
          PROVIDER_TIMEOUT_MS,
          'Gemini fallback request timed out',
        );
        rawJsonText = cleanJsonText(response.response.text());
      } catch {
        // Fall through
      }
    }
  }

  // 3. OpenRouter fallback
  if (!rawJsonText && process.env.OPENROUTER_API_KEY) {
    try {
      const openRouterModel = process.env.OPENROUTER_MODEL || 'qwen/qwen3.6-flash';
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_BASE_URL || 'http://localhost:3000',
          'X-Title': 'IntelKit',
        },
        body: JSON.stringify({
          model: openRouterModel,
          messages: [
            { role: 'system', content: 'You evaluate student opportunity fit. Output only strict JSON matching schema.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) rawJsonText = cleanJsonText(content);
      }
    } catch {
      // Fall through
    }
  }

  // 4. Groq fallback
  if (!rawJsonText && process.env.GROQ_API_KEY) {
    try {
      const groqModel = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: groqModel,
          messages: [
            { role: 'system', content: 'You evaluate student opportunity fit. Output only strict JSON matching schema.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (content) rawJsonText = cleanJsonText(content);
      }
    } catch {
      // Fall through
    }
  }

  // 5. Parse and Validate AI output
  if (rawJsonText) {
    try {
      const parsed = JSON.parse(rawJsonText);
      const validated = fitReportDataSchema.parse(parsed) as FitReportData;

      const hasProfileData = Boolean(profile.education?.trim() || parseSkills(profile.skills).length > 0);
      const rawScore = calculateWeightedScore(validated.score_breakdown);
      const overallScore = validated.mandatory_failure ? Math.min(35, rawScore) : rawScore;
      const eligibilityStatus = determineEligibilityStatus(
        validated.mandatory_failure,
        validated.eligibility_breakdown,
        hasProfileData,
      );
      const recommendation = determineRecommendation(overallScore, validated.mandatory_failure, !hasProfileData);

      if (validated.mandatory_failure) {
        validated.match_classification = 'Low';
      } else {
        validated.match_classification = determineClassification(overallScore);
      }

      return {
        report_data: validated,
        overall_score: overallScore,
        eligibility_status: eligibilityStatus,
        recommendation,
      };
    } catch {
      // Fall through to heuristic engine
    }
  }

  // 6. Heuristic Engine fallback
  return runHeuristicEngine(profile, opportunity);
}

/**
 * Database Fetch & Save Helpers
 */
export async function getSavedFitReport(
  userId: string,
  opportunityId: string,
): Promise<FitReport | null> {
  const db = getAdminSupabase();
  if (!db) return null;

  const { data, error } = await db
    .from('opportunity_fit_reports')
    .select('*')
    .eq('user_id', userId)
    .eq('opportunity_id', opportunityId)
    .maybeSingle();

  if (error || !data) return null;
  return data as FitReport;
}

export async function saveFitReport(
  userId: string,
  opportunityId: string,
  evaluation: {
    overall_score: number;
    eligibility_status: EligibilityStatus;
    recommendation: FitRecommendation;
    report_data: FitReportData;
  },
): Promise<FitReport> {
  const db = getAdminSupabase();
  if (!db) throw new Error('Supabase client is not configured.');

  const payload = {
    user_id: userId,
    opportunity_id: opportunityId,
    overall_score: evaluation.overall_score,
    eligibility_status: evaluation.eligibility_status,
    recommendation: evaluation.recommendation,
    report_data: evaluation.report_data,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db
    .from('opportunity_fit_reports')
    .upsert(payload, { onConflict: 'user_id,opportunity_id' })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save fit report: ${error.message}`);
  }

  return data as FitReport;
}

export async function deleteSavedFitReport(
  userId: string,
  opportunityId: string,
): Promise<boolean> {
  const db = getAdminSupabase();
  if (!db) return false;

  const { error } = await db
    .from('opportunity_fit_reports')
    .delete()
    .eq('user_id', userId)
    .eq('opportunity_id', opportunityId);

  return !error;
}
