import { GoogleGenerativeAI } from '@google/generative-ai';
import { z } from 'zod';
import type { PdfParseResult } from '../pdf-parser';

// Timeouts & Config matching src/lib/ingest.ts
export const PROVIDER_TIMEOUT_MS = 25_000;
export const EXTRACTION_MAX_TOKENS = 4_096;

// ─── Helpers for lenient Zod coercion ──────────────────────────────────────

const stringOrNull = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s === 'n/a') return null;
  return s;
}, z.string().nullable().default(null));

const stringOrNumberOrNull = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return val;
  const s = String(val).trim();
  if (s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s === 'n/a') return null;
  const num = Number(s);
  return Number.isNaN(num) ? s : num;
}, z.union([z.string(), z.number()]).nullable().default(null));

const stringArray = z.preprocess((val) => {
  if (Array.isArray(val)) {
    return val
      .map((item) => (item === null || item === undefined ? '' : String(item).trim()))
      .filter((s) => s.length > 0);
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    return val
      .split(/[,;\n•|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}, z.array(z.string()).default([]));

// ─── Strict Zod Schemas ─────────────────────────────────────────────────────

export const PersonalInfoSchema = z.object({
  name: stringOrNull,
  headline: stringOrNull,
  email: stringOrNull,
  phone: stringOrNull,
  location: stringOrNull,
  linkedin: stringOrNull,
  github: stringOrNull,
  portfolio: stringOrNull,
}).default({});

export const EducationItemSchema = z.object({
  institution: stringOrNull,
  degree: stringOrNull,
  branch: stringOrNull,
  start_year: stringOrNumberOrNull,
  grad_year: stringOrNumberOrNull,
  current_year: stringOrNumberOrNull,
  cgpa: stringOrNumberOrNull,
  coursework: stringArray,
});

export const TechnicalSkillsSchema = z.object({
  languages: stringArray,
  frameworks: stringArray,
  databases: stringArray,
  tools: stringArray,
  cloud: stringArray,
  ai_ml: stringArray,
  other: stringArray,
}).default({});

export const ProjectItemSchema = z.object({
  title: stringOrNull,
  desc: stringOrNull,
  tech: stringArray,
  contributions: stringArray,
  github: stringOrNull,
  live_url: stringOrNull,
});

export const ExperienceItemSchema = z.object({
  org: stringOrNull,
  role: stringOrNull,
  type: stringOrNull,
  dates: stringOrNull,
  responsibilities: stringArray,
  achievements: stringArray,
});

export const AdditionalInfoSchema = z.object({
  certifications: stringArray,
  awards: stringArray,
  hackathons: stringArray,
  extracurriculars: stringArray,
  interests: stringArray,
}).default({});

export const ExtractedResumeSchema = z.object({
  personal_info: PersonalInfoSchema,
  education: z.array(EducationItemSchema).default([]),
  education_details: z.array(EducationItemSchema).optional(),
  skills: TechnicalSkillsSchema,
  skills_breakdown: TechnicalSkillsSchema.optional(),
  projects: z.array(ProjectItemSchema).default([]),
  experience: z.array(ExperienceItemSchema).default([]),
  additional: AdditionalInfoSchema,
  certifications: stringArray.optional(),
  awards: stringArray.optional(),
  hackathons: stringArray.optional(),
  extracurriculars: stringArray.optional(),
  interests: stringArray.optional(),
  raw_text_summary: stringOrNull,
});

export type PersonalInfo = z.infer<typeof PersonalInfoSchema>;
export type EducationItem = z.infer<typeof EducationItemSchema>;
export type TechnicalSkills = z.infer<typeof TechnicalSkillsSchema>;
export type ProjectItem = z.infer<typeof ProjectItemSchema>;
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;
export type AdditionalInfo = z.infer<typeof AdditionalInfoSchema>;
export type ExtractedResume = z.infer<typeof ExtractedResumeSchema>;

export interface ResumeExtractionResult {
  extracted: ExtractedResume;
  provider: 'gemini' | 'gemini-multimodal' | 'groq' | 'openrouter' | 'heuristic-fallback';
  model?: string;
  isScanned: boolean;
  pageCount: number;
  sectionsCount: number;
}

// ─── Network / Utility Functions ────────────────────────────────────────────

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function safeProviderError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/https?:\/\/\S+/gi, '[provider-url]')
    .replace(/(api[_-]?key|authorization|bearer|token|secret)\s*[:=]\s*\S+/gi, '$1: [redacted]')
    .slice(0, 600);
}

function parseProviderJson(text: string): Record<string, unknown> {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('AI provider returned invalid JSON (no JSON object found).');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

function chatCompletionText(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const value = message as { content?: unknown; refusal?: unknown };
  if (typeof value.content === 'string') return value.content.trim();
  if (Array.isArray(value.content)) {
    return value.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  if (typeof value.refusal === 'string') {
    throw new Error(`AI provider refused extraction: ${value.refusal.slice(0, 240)}`);
  }
  return '';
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

function getGeminiStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const status = (error as { status?: unknown; statusCode?: unknown }).status
    ?? (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' ? status : undefined;
}

function isTransientGeminiError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = getGeminiStatus(error);
  return [429, 500, 502, 503, 504].includes(status ?? -1)
    || /\b(429|500|502|503|504)\b|high demand|overloaded|temporarily unavailable|fetch failed|ECONNRESET|ETIMEDOUT/i.test(message);
}

function isModelUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return getGeminiStatus(error) === 404 || /model .* not found|model is not available|not supported for generatecontent/i.test(message);
}

// ─── Provider Implementations ───────────────────────────────────────────────

const RESUME_EXTRACTION_PROMPT = `Extract comprehensive structured student resume data into valid JSON matching this schema:
{
  "personal_info": {
    "name": "Full Name or null",
    "headline": "Target role or headline or null",
    "email": "email or null",
    "phone": "phone or null",
    "location": "City, State/Country or null",
    "linkedin": "LinkedIn profile URL or handle or null",
    "github": "GitHub profile URL or handle or null",
    "portfolio": "Portfolio/Website URL or null"
  },
  "education": [
    {
      "institution": "University/College/School name or null",
      "degree": "B.Tech, BS, MS, etc. or null",
      "branch": "Computer Science, Electrical, etc. or null",
      "start_year": 2020 or null,
      "grad_year": 2024 or null,
      "current_year": 3 or null,
      "cgpa": 8.8 or null,
      "coursework": ["Data Structures", "Algorithms"]
    }
  ],
  "skills": {
    "languages": ["Python", "TypeScript", "C++"],
    "frameworks": ["React", "Next.js", "Express"],
    "databases": ["PostgreSQL", "MongoDB", "Redis"],
    "tools": ["Git", "Docker", "VS Code"],
    "cloud": ["AWS", "Vercel", "GCP"],
    "ai_ml": ["PyTorch", "TensorFlow", "HuggingFace"],
    "other": ["System Design", "Agile"]
  },
  "projects": [
    {
      "title": "Project Title or null",
      "desc": "Short project description or null",
      "tech": ["React", "Node.js"],
      "contributions": ["Bullet point contribution 1"],
      "github": "Project GitHub URL or null",
      "live_url": "Live URL or null"
    }
  ],
  "experience": [
    {
      "org": "Organization / Company name or null",
      "role": "Job / Internship title or null",
      "type": "Internship | Full-time | Part-time | Freelance | Open Source | null",
      "dates": "Start - End dates or null",
      "responsibilities": ["Responsibility 1", "Responsibility 2"],
      "achievements": ["Achievement 1"]
    }
  ],
  "additional": {
    "certifications": ["AWS Certified Developer"],
    "awards": ["Hackathon Winner 2024"],
    "hackathons": ["HackMIT 2023"],
    "extracurriculars": ["Coding Club Lead"],
    "interests": ["Distributed Systems", "AI Agents"]
  }
}
Rules:
1. Return ONLY valid JSON.
2. Missing or unknown scalar fields MUST be null (never undefined).
3. Missing or empty list fields MUST be [] (empty array).
4. Do not invent facts not present in the document.
5. Extract accurately and categorize skills into the appropriate buckets.`;

async function callGemini(
  genAI: GoogleGenerativeAI,
  modelName: string,
  prompt: string,
  pdfBuffer?: Buffer,
  isScanned?: boolean,
): Promise<string> {
  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: EXTRACTION_MAX_TOKENS,
      temperature: 0.1,
    },
  });

  // Multimodal inline PDF for scanned OCR or when buffer is provided and scanned is flagged
  const contentParts: (string | { inlineData: { data: string; mimeType: string } })[] = [prompt];
  if (pdfBuffer && isScanned) {
    contentParts.push({
      inlineData: {
        data: pdfBuffer.toString('base64'),
        mimeType: 'application/pdf',
      },
    });
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await withTimeout(
        model.generateContent(contentParts),
        PROVIDER_TIMEOUT_MS,
        'Gemini request timed out',
      );
      const text = result.response.text();
      parseProviderJson(text);
      return text;
    } catch (error) {
      lastError = error;
      if (!isTransientGeminiError(error) || attempt === 2) break;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function callGroq(prompt: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not configured');

  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'You are an expert resume parsing engine. Return only valid JSON conforming strictly to the requested schema.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          max_tokens: EXTRACTION_MAX_TOKENS,
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = body?.error?.message || `HTTP ${response.status}`;
        const error = new Error(`Groq request failed (${response.status}): ${detail}`);
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw error;
        lastError = error;
      } else {
        const result = chatCompletionText(body?.choices?.[0]?.message);
        if (!result) throw new Error('Groq returned an empty response');
        parseProviderJson(result);
        return result;
      }
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const retryable = /\b(429|500|502|503|504)\b|fetch failed|ECONNRESET|ETIMEDOUT|timed out/i.test(err.message);
      if (!retryable || attempt === 2) throw err;
      lastError = err;
    }
    await sleep(1000 * 2 ** attempt);
  }
  throw lastError || new Error('Groq request failed after retries');
}

async function callOpenRouter(prompt: string): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured');

  const model = process.env.OPENROUTER_MODEL || 'qwen/qwen3.6-flash';
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_BASE_URL || 'https://opportunity-kit-v2.vercel.app',
          'X-Title': 'IntelKit Resume Extractor',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'You are an expert resume parsing engine. Return only valid JSON conforming strictly to the requested schema.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          max_tokens: EXTRACTION_MAX_TOKENS,
          reasoning: { effort: 'none' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = body?.error?.message || `HTTP ${response.status}`;
        const error = new Error(`OpenRouter request failed (${response.status}): ${detail}`);
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw error;
        lastError = error;
      } else {
        const result = chatCompletionText(body?.choices?.[0]?.message);
        if (!result) throw new Error('OpenRouter returned an empty response');
        parseProviderJson(result);
        return result;
      }
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      const retryable = /\b(429|500|502|503|504)\b|fetch failed|ECONNRESET|ETIMEDOUT|timed out/i.test(err.message);
      if (!retryable || attempt === 2) throw err;
      lastError = err;
    }
    await sleep(1000 * 2 ** attempt);
  }
  throw lastError || new Error('OpenRouter request failed after retries');
}

// ─── Rule-based Heuristic Fallback (Offline / Zero-Config fallback) ───────────

export function extractResumeHeuristically(text: string): ExtractedResume {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

  // Extract Email
  const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const email = emailMatch ? emailMatch[1] : null;

  // Extract Phone
  const phoneMatch = text.match(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
  const phone = phoneMatch ? phoneMatch[0] : null;

  // Extract LinkedIn
  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/([a-zA-Z0-9_-]+)/i);
  const linkedin = linkedinMatch ? linkedinMatch[0] : null;

  // Extract GitHub
  const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)/i);
  const github = githubMatch ? githubMatch[0] : null;

  // Extract Portfolio
  const portfolioMatch = text.match(/(?:https?:\/\/)(?!(?:www\.)?(?:linkedin|github)\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?/i);
  const portfolio = portfolioMatch ? portfolioMatch[0] : null;

  // Extract Name (typically first non-empty line before email/phone)
  let name: string | null = null;
  let headline: string | null = null;
  for (let i = 0; i < Math.min(lines.length, 5); i++) {
    const line = lines[i];
    if (
      line.includes('@') ||
      line.match(/\d{4}/) ||
      line.toLowerCase().startsWith('skills') ||
      line.toLowerCase().startsWith('education')
    ) {
      continue;
    }
    if (!name && line.length > 2 && line.length < 40 && !line.includes('http')) {
      // If line is like "John Doe - Software Engineer", split headline
      if (line.includes(' - ')) {
        const parts = line.split(' - ');
        name = parts[0].trim();
        headline = parts.slice(1).join(' - ').trim();
      } else {
        name = line;
      }
      continue;
    }
    if (name && !headline && line.length > 3 && line.length < 60 && !line.includes('http')) {
      headline = line;
      break;
    }
  }

  // Common Skills Dictionary
  const KNOWN_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C', 'C#', 'Go', 'Rust', 'Ruby', 'PHP', 'Swift', 'Kotlin', 'SQL', 'HTML', 'CSS'];
  const KNOWN_FRAMEWORKS = ['React', 'Next.js', 'Node.js', 'Express', 'Vue', 'Angular', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Tailwind', 'TailwindCSS'];
  const KNOWN_DATABASES = ['PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'Supabase', 'Firebase', 'Cassandra', 'DynamoDB'];
  const KNOWN_TOOLS = ['Git', 'GitHub', 'Docker', 'Kubernetes', 'Linux', 'Postman', 'Figma', 'Jira', 'Webpack', 'Vite'];
  const KNOWN_CLOUD = ['AWS', 'GCP', 'Azure', 'Vercel', 'Netlify', 'Cloudflare'];
  const KNOWN_AIML = ['PyTorch', 'TensorFlow', 'Scikit-Learn', 'Keras', 'OpenCV', 'HuggingFace', 'Pandas', 'NumPy', 'LLM'];

  const extractedSkills: TechnicalSkills = {
    languages: [],
    frameworks: [],
    databases: [],
    tools: [],
    cloud: [],
    ai_ml: [],
    other: [],
  };

  const lowerText = text.toLowerCase();
  const findSkills = (dict: string[]) =>
    dict.filter((skill) => new RegExp(`\\b${skill.replace(/[+.]/g, '\\$&')}\\b`, 'i').test(text));

  extractedSkills.languages = findSkills(KNOWN_LANGUAGES);
  extractedSkills.frameworks = findSkills(KNOWN_FRAMEWORKS);
  extractedSkills.databases = findSkills(KNOWN_DATABASES);
  extractedSkills.tools = findSkills(KNOWN_TOOLS);
  extractedSkills.cloud = findSkills(KNOWN_CLOUD);
  extractedSkills.ai_ml = findSkills(KNOWN_AIML);

  // Extract Education items
  const education: EducationItem[] = [];
  const eduMatch = text.match(/(?:education|academic background)[\s\S]*?(?=(?:skills|experience|projects|certifications|$))/i);
  if (eduMatch) {
    const eduText = eduMatch[0];
    const degreeMatch = eduText.match(/\b(B\.?Tech|B\.?E\.?|B\.?S\.?|Bachelor|M\.?Tech|M\.?S\.?|Master|Ph\.?D)\b[^\n,]*/i);
    const gradMatch = eduText.match(/\b(20\d{2})\b/);
    const cgpaMatch = eduText.match(/\b(?:cgpa|gpa|percentage)[:\s]*([0-9.]+)/i);

    education.push({
      institution: eduText.split('\n')[1]?.replace(/^education:?/i, '').trim() || null,
      degree: degreeMatch ? degreeMatch[0].trim() : null,
      branch: eduText.match(/\b(CSE|Computer Science|ECE|Mechanical|Civil|IT)\b/i)?.[0] || null,
      start_year: null,
      grad_year: gradMatch ? parseInt(gradMatch[1], 10) : null,
      current_year: null,
      cgpa: cgpaMatch ? parseFloat(cgpaMatch[1]) : null,
      coursework: [],
    });
  }

  // Extract Experience items
  const experience: ExperienceItem[] = [];
  const expMatch = text.match(/(?:work experience|professional experience|experience)[\s\S]*?(?=(?:skills|projects|education|certifications|$))/i);
  if (expMatch) {
    const expLines = expMatch[0].split('\n').filter((l) => l.trim().length > 0).slice(1);
    if (expLines.length > 0) {
      experience.push({
        org: expLines[0]?.slice(0, 100) || null,
        role: expLines[1]?.slice(0, 100) || null,
        type: 'Internship',
        dates: expLines.find((l) => /\b(20\d{2})\b/.test(l)) || null,
        responsibilities: expLines.slice(2, 6),
        achievements: [],
      });
    }
  }

  // Extract Projects items
  const projects: ProjectItem[] = [];
  const projMatch = text.match(/(?:projects|technical projects)[\s\S]*?(?=(?:skills|experience|education|certifications|$))/i);
  if (projMatch) {
    const projLines = projMatch[0].split('\n').filter((l) => l.trim().length > 0).slice(1);
    if (projLines.length > 0) {
      projects.push({
        title: projLines[0]?.slice(0, 100) || null,
        desc: projLines.slice(1, 3).join(' ') || null,
        tech: extractedSkills.languages.slice(0, 3),
        contributions: [],
        github: null,
        live_url: null,
      });
    }
  }

  const additional = {
    certifications: [],
    awards: [],
    hackathons: [],
    extracurriculars: [],
    interests: [],
  };

  return {
    personal_info: {
      name,
      headline,
      email,
      phone,
      location: null,
      linkedin,
      github,
      portfolio,
    },
    education,
    education_details: education,
    skills: extractedSkills,
    skills_breakdown: extractedSkills,
    projects,
    experience,
    additional,
    certifications: additional.certifications,
    awards: additional.awards,
    hackathons: additional.hackathons,
    extracurriculars: additional.extracurriculars,
    interests: additional.interests,
    raw_text_summary: text.slice(0, 300),
  };
}

// ─── Main Extraction Orchestrator ───────────────────────────────────────────

export async function extractResume(input: {
  parsedPdf: PdfParseResult;
  pdfBuffer?: Buffer;
}): Promise<ResumeExtractionResult> {
  const { parsedPdf, pdfBuffer } = input;
  const isScanned = parsedPdf.isScanned;
  const prompt = `${RESUME_EXTRACTION_PROMPT}

Document Text:
${parsedPdf.text.slice(0, 24000)}`;

  let responseJson: Record<string, unknown> | null = null;
  let activeProvider: ResumeExtractionResult['provider'] = 'gemini';
  let usedModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

  const geminiKey = process.env.GEMINI_API_KEY;
  const genAI = geminiKey ? new GoogleGenerativeAI(geminiKey) : null;
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.6-flash';

  let geminiError: unknown = new Error('GEMINI_API_KEY is not configured');

  // 1. Primary Gemini (supports inline PDF OCR if scanned)
  if (genAI) {
    try {
      const responseText = await callGemini(
        genAI,
        primaryModel,
        prompt,
        pdfBuffer,
        isScanned,
      );
      responseJson = parseProviderJson(responseText);
      activeProvider = isScanned && pdfBuffer ? 'gemini-multimodal' : 'gemini';
      usedModel = primaryModel;
    } catch (err) {
      geminiError = err;
    }

    // Secondary Gemini Model fallback
    if (
      !responseJson &&
      primaryModel !== fallbackModel &&
      (isTransientGeminiError(geminiError) || isModelUnavailableError(geminiError))
    ) {
      try {
        const responseText = await callGemini(
          genAI,
          fallbackModel,
          prompt,
          pdfBuffer,
          isScanned,
        );
        responseJson = parseProviderJson(responseText);
        activeProvider = isScanned && pdfBuffer ? 'gemini-multimodal' : 'gemini';
        usedModel = fallbackModel;
      } catch (err) {
        geminiError = err;
      }
    }
  }

  // 2. Groq Fallback (openai/gpt-oss-120b)
  if (!responseJson && process.env.GROQ_API_KEY) {
    try {
      const groqText = await callGroq(prompt);
      responseJson = parseProviderJson(groqText);
      activeProvider = 'groq';
      usedModel = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    } catch {
      // Groq failed, proceed to OpenRouter
    }
  }

  // 3. OpenRouter Fallback
  if (!responseJson && process.env.OPENROUTER_API_KEY) {
    try {
      const openRouterText = await callOpenRouter(prompt);
      responseJson = parseProviderJson(openRouterText);
      activeProvider = 'openrouter';
      usedModel = process.env.OPENROUTER_MODEL || 'qwen/qwen3.6-flash';
    } catch {
      // OpenRouter failed, proceed to heuristic
    }
  }

  // 4. Heuristic Fallback (deterministic fallback ensuring zero downtime)
  if (!responseJson) {
    const heuristic = extractResumeHeuristically(parsedPdf.text);
    return {
      extracted: heuristic,
      provider: 'heuristic-fallback',
      model: 'regex-heuristic-v1',
      isScanned: parsedPdf.isScanned,
      pageCount: parsedPdf.pageCount,
      sectionsCount: parsedPdf.sections.length,
    };
  }

  // Validate and coerce against Zod schema
  const parsed = ExtractedResumeSchema.safeParse(responseJson);
  if (!parsed.success) {
    // If provider gave slightly malformed schema, fall back to heuristic merged with raw
    const heuristic = extractResumeHeuristically(parsedPdf.text);
    return {
      extracted: heuristic,
      provider: 'heuristic-fallback',
      model: 'fallback-after-schema-failure',
      isScanned: parsedPdf.isScanned,
      pageCount: parsedPdf.pageCount,
      sectionsCount: parsedPdf.sections.length,
    };
  }

  const normalized: ExtractedResume = {
    ...parsed.data,
    education_details: parsed.data.education_details || parsed.data.education,
    skills_breakdown: parsed.data.skills_breakdown || parsed.data.skills,
    certifications: parsed.data.certifications?.length ? parsed.data.certifications : parsed.data.additional.certifications,
    awards: parsed.data.awards?.length ? parsed.data.awards : parsed.data.additional.awards,
    hackathons: parsed.data.hackathons?.length ? parsed.data.hackathons : parsed.data.additional.hackathons,
    extracurriculars: parsed.data.extracurriculars?.length ? parsed.data.extracurriculars : parsed.data.additional.extracurriculars,
    interests: parsed.data.interests?.length ? parsed.data.interests : parsed.data.additional.interests,
  };

  return {
    extracted: normalized,
    provider: activeProvider,
    model: usedModel,
    isScanned: parsedPdf.isScanned,
    pageCount: parsedPdf.pageCount,
    sectionsCount: parsedPdf.sections.length,
  };
}
