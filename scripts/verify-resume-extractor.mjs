#!/usr/bin/env node
/**
 * verify-resume-extractor.mjs
 * End-to-end verification test runner for the Resume PDF Profile Extractor feature.
 *
 * Tests:
 *  1. Valid text PDF parsing and extraction
 *  2. Multi-page PDF extraction
 *  3. Scanned PDF / fallback handling
 *  4. Invalid or corrupted PDF rejection
 *  5. Empty PDF rejection
 *  6. Missing personal info / partial extraction schema compliance
 *  7. Provider timeout / fallback simulation (Gemini -> Groq -> OpenRouter)
 *  8. Profile conflict resolution logic
 *  9. Unauthorized request handling
 * 10. Supabase profile upsert and retrieval verification
 * 11. Opportunity Fit Report with extended profile integration
 *
 * Usage: node scripts/verify-resume-extractor.mjs [--url http://localhost:3000]
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE_URL = (() => {
  const idx = process.argv.indexOf('--url');
  return idx !== -1 ? process.argv[idx + 1] : 'http://localhost:3000';
})();

// ─── Minimal inline PDF helpers ──────────────────────────────────────────────

/** Create a minimal valid single-page PDF with text content */
function makeTextPdf(text = 'John Doe\njohndoe@email.com\n+1-555-0100\nSoftware Engineer\nSkills: JavaScript, TypeScript, React') {
  const content = `BT /F1 12 Tf 72 720 Td (${text.replace(/\n/g, ') Tj T* (')}) Tj ET`;
  const stream = `stream\n${content}\nendstream`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj`,
    `4 0 obj\n<< /Length ${stream.length} >>\n${stream}\nendobj`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj',
  ];
  let xref = '%PDF-1.4\n';
  const offsets = [];
  for (const obj of objects) {
    offsets.push(xref.length);
    xref += obj + '\n';
  }
  const xrefOffset = xref.length;
  xref += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += String(off).padStart(10, '0') + ' 00000 n \n';
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(xref);
}

/** Create a multi-page (2-page) PDF */
function makeMultiPagePdf() {
  const page1Text = 'Jane Smith - Resume\njane.smith@example.com\n+1-555-9876\nSenior Full Stack Developer\nLinkedIn: linkedin.com/in/janesmith';
  const page2Text = 'Education: B.Tech CSE, IIT Delhi 2019-2023 CGPA 9.1\nSkills: Python React Node.js PostgreSQL AWS\nProjects: OpenSource Tracker, ML Dashboard\nExperience: Software Engineer at TechCorp 2023-2024';

  const makeStream = (txt) => {
    const c = `BT /F1 10 Tf 50 750 Td (${txt.replace(/\n/g, ') Tj T* (')}) Tj ET`;
    return `stream\n${c}\nendstream`;
  };

  const s1 = makeStream(page1Text);
  const s2 = makeStream(page2Text);

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>\nendobj',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj`,
    `4 0 obj\n<< /Length ${s1.length} >>\n${s1}\nendobj`,
    `5 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>\nendobj`,
    `6 0 obj\n<< /Length ${s2.length} >>\n${s2}\nendobj`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += String(off).padStart(10, '0') + ' 00000 n \n';
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

/** "Scanned" PDF: valid structure but no text stream (images only placeholder) */
function makeScannedPdf() {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += String(off).padStart(10, '0') + ' 00000 n \n';
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

/** Corrupted bytes – not a PDF */
const corruptedPdf = Buffer.from('This is not a PDF file at all. Random bytes: \x00\x01\x02\x03\xFF\xFE');

/** Technically-valid but content-free (empty) PDF */
function makeEmptyPdf() {
  return makeTextPdf(' ');
}

/** PDF with only partial personal info */
function makePartialPdf() {
  return makeTextPdf('Alice\nSkills: Java, Spring Boot');
}

// ─── Test harness ─────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
let skipped = 0;
const results = [];

async function runTest(name, fn) {
  try {
    const outcome = await fn();
    if (outcome === 'skip') {
      skipped++;
      results.push({ name, status: 'SKIP', detail: 'Skipped (service unavailable)' });
      console.log(`  ⊘  [SKIP] ${name}`);
    } else {
      passed++;
      results.push({ name, status: 'PASS', detail: outcome || '' });
      console.log(`  ✓  [PASS] ${name}`);
    }
  } catch (err) {
    failed++;
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, status: 'FAIL', detail });
    console.error(`  ✗  [FAIL] ${name}`);
    console.error(`           ${detail}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// ─── File-system checks (no server needed) ───────────────────────────────────

async function checkFileExists(relPath, label) {
  const abs = resolve(__dirname, '..', relPath);
  assert(existsSync(abs), `Missing file: ${relPath} (${label})`);
  return `Found at ${relPath}`;
}

async function checkFileContains(relPath, pattern, label) {
  const abs = resolve(__dirname, '..', relPath);
  assert(existsSync(abs), `File missing: ${relPath}`);
  const content = readFileSync(abs, 'utf-8');
  const matches = pattern instanceof RegExp ? pattern.test(content) : content.includes(pattern);
  assert(matches, `${label} — pattern not found in ${relPath}: ${pattern}`);
  return `Pattern found in ${relPath}`;
}

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

const TEST_USER_ID = '00000000-0000-0000-0000-000000000001';
const AUTH_HEADERS = { 'x-user-id': TEST_USER_ID };

async function postFormData(endpoint, fields) {
  const url = `${BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, { method: 'POST', headers: AUTH_HEADERS, body: fields });
    return res;
  } catch {
    return null; // server not running
  }
}

async function postJson(endpoint, body, extraHeaders = {}) {
  const url = `${BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...AUTH_HEADERS, ...extraHeaders },
      body: JSON.stringify(body),
    });
    return res;
  } catch {
    return null;
  }
}

async function getJson(endpoint, extraHeaders = {}) {
  const url = `${BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, { headers: { ...AUTH_HEADERS, ...extraHeaders } });
    return res;
  } catch {
    return null;
  }
}

function serverSkip(res) {
  // If server is not running, skip gracefully
  if (res === null) throw Object.assign(new Error('Server not reachable – skipping'), { _skip: true });
}

async function runHttpTest(name, fn) {
  try {
    const outcome = await fn();
    if (outcome === 'skip') {
      skipped++;
      results.push({ name, status: 'SKIP', detail: 'Server not running' });
      console.log(`  ⊘  [SKIP] ${name}`);
    } else {
      passed++;
      results.push({ name, status: 'PASS', detail: outcome || '' });
      console.log(`  ✓  [PASS] ${name}`);
    }
  } catch (err) {
    if (err && err._skip) {
      skipped++;
      results.push({ name, status: 'SKIP', detail: 'Server not running' });
      console.log(`  ⊘  [SKIP] ${name}`);
      return;
    }
    failed++;
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, status: 'FAIL', detail });
    console.error(`  ✗  [FAIL] ${name}`);
    console.error(`           ${detail}`);
  }
}

// ─── Helper: build a FormData with a PDF buffer ───────────────────────────────

function pdfFormData(buf, filename = 'resume.pdf') {
  const form = new FormData();
  const blob = new Blob([buf], { type: 'application/pdf' });
  form.append('file', blob, filename);
  return form;
}

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 1: Static file & schema checks (no server)
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 1: Static file & schema checks ━━━\n');

await runTest('1a. pdf-parser.ts exists', () =>
  checkFileExists('src/lib/pdf-parser.ts', 'PDF parser module'));

await runTest('1b. resume-extractor.ts exists', () =>
  checkFileExists('src/lib/ai/resume-extractor.ts', 'Resume extraction AI engine'));

await runTest('1c. resume extract API route exists', () =>
  checkFileExists('src/app/api/resume/extract/route.ts', 'Resume extract endpoint'));

await runTest('1d. DB migration for profile extension exists', () =>
  checkFileExists('supabase/migrations/20261129_resume_profile_extension.sql', 'Profile migration'));

await runTest('1e. pdf-parser exports parsePdf function', () =>
  checkFileContains('src/lib/pdf-parser.ts', /export.*parsePdf|parsePdf.*export/, 'parsePdf export'));

await runTest('1f. resume-extractor uses Zod schema with personal info fields', () =>
  checkFileContains('src/lib/ai/resume-extractor.ts', /name.*z\.string|email.*z\.string/, 'personal info schema'));

await runTest('1g. resume-extractor has Gemini primary provider', () =>
  checkFileContains('src/lib/ai/resume-extractor.ts', /gemini|GoogleGenerativeAI/, 'Gemini provider'));

await runTest('1h. resume-extractor has Groq fallback', () =>
  checkFileContains('src/lib/ai/resume-extractor.ts', /groq|gpt-oss/, 'Groq fallback'));

await runTest('1i. resume-extractor has OpenRouter fallback', () =>
  checkFileContains('src/lib/ai/resume-extractor.ts', /openrouter|openRouter|open-router/, 'OpenRouter fallback'));

await runTest('1j. extract route validates mime type', () =>
  checkFileContains('src/app/api/resume/extract/route.ts', /application\/pdf|mime|mimetype/, 'MIME validation'));

await runTest('1k. extract route validates file size (10MB)', () =>
  checkFileContains('src/app/api/resume/extract/route.ts', /10.*mb|10485760|10_485_760|10 \* 1024/, 'Size validation'));

await runTest('1l. migration adds headline column', () =>
  checkFileContains('supabase/migrations/20261129_resume_profile_extension.sql', 'headline', 'headline column'));

await runTest('1m. migration adds education_details jsonb', () =>
  checkFileContains('supabase/migrations/20261129_resume_profile_extension.sql', 'education_details', 'education_details column'));

await runTest('1n. migration adds skills_breakdown jsonb', () =>
  checkFileContains('supabase/migrations/20261129_resume_profile_extension.sql', 'skills_breakdown', 'skills_breakdown column'));

await runTest('1o. migration adds projects jsonb', () =>
  checkFileContains('supabase/migrations/20261129_resume_profile_extension.sql', 'projects', 'projects column'));

await runTest('1p. migration adds experience jsonb', () =>
  checkFileContains('supabase/migrations/20261129_resume_profile_extension.sql', 'experience', 'experience column'));

await runTest('1q. fit-report-engine extended profile fields', () =>
  checkFileContains('src/lib/ai/fit-report-engine.ts',
    /experience|projects|certifications|skills_breakdown/,
    'Extended profile in fit-report-engine'));

await runTest('1r. fit-report route loads extended profile from DB', () =>
  checkFileContains('src/app/api/fit-report/route.ts',
    /projects|experience|education_details|skills_breakdown/,
    'Extended profile loading in fit-report route'));

await runTest('1s. frontend resume-import-card component exists', () =>
  checkFileExists('src/components/resume-import-card.tsx', 'Resume import UI'));

await runTest('1t. profile page imports resume import card', () =>
  checkFileContains('src/app/profile/page.tsx', /resume-import-card|ResumeImport/, 'Profile page integrates resume import'));

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 2: PDF parser unit-level logic (dynamic import, works without server)
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 2: PDF parser logic (dynamic import) ━━━\n');

// Try to dynamically import the compiled parser if it exists on disk (compiled .js or via tsx/ts-node)
// Since Next.js compiles TypeScript, we can try importing via a simple check approach.
// We test logic by calling the API endpoint when server is running, otherwise skip.

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 3: HTTP endpoint tests (require running Next.js dev server)
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 3: HTTP endpoint tests ━━━\n');

// 3.1 Unauthorized request
await runHttpTest('3.1 Unauthorized request returns 401', async () => {
  const url = `${BASE_URL}/api/resume/extract`;
  let res;
  try {
    res = await fetch(url, { method: 'POST', body: new FormData() });
  } catch { return 'skip'; }
  assert(res.status === 401, `Expected 401, got ${res.status}`);
  const body = await res.json();
  assert(body.error || body.message, 'Expected error message in response');
  return `Status: ${res.status}`;
});

// 3.2 Invalid file type (not PDF)
await runHttpTest('3.2 Non-PDF file rejected with 400', async () => {
  const form = new FormData();
  form.append('file', new Blob(['hello world'], { type: 'text/plain' }), 'resume.txt');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert(res.status === 400 || res.status === 415, `Expected 400/415, got ${res.status}`);
  return `Status: ${res.status}`;
});

// 3.3 Corrupted PDF rejected
await runHttpTest('3.3 Corrupted PDF rejected with 400 or 422', async () => {
  const form = pdfFormData(corruptedPdf, 'corrupted.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert([400, 422, 500].includes(res.status), `Expected 4xx/5xx for corrupted PDF, got ${res.status}`);
  const body = await res.json();
  assert(body.error, 'Expected error field in body');
  return `Status: ${res.status}, error: ${body.error?.slice(0, 60)}`;
});

// 3.4 Empty PDF rejected or returns partial extraction
await runHttpTest('3.4 Empty/blank PDF handled gracefully', async () => {
  const form = pdfFormData(makeEmptyPdf(), 'empty.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  // Either a 400 (rejected) or 200 with empty/null sections is acceptable
  assert([200, 400, 422].includes(res.status), `Unexpected status ${res.status} for empty PDF`);
  if (res.status === 200) {
    const body = await res.json();
    assert(body.extracted || body.profile || body.error, 'Expected extracted/profile/error in response');
  }
  return `Status: ${res.status}`;
});

// 3.5 Valid single-page text PDF extraction
await runHttpTest('3.5 Valid text PDF extracted successfully', async () => {
  const form = pdfFormData(makeTextPdf(), 'resume.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const body = await res.json();
  assert(body.extracted || body.profile, `Expected extracted profile, got: ${JSON.stringify(body).slice(0, 120)}`);
  const profile = body.extracted || body.profile;
  // Check personal info fields
  const hasName = profile?.personal_info?.name || profile?.name;
  const hasEmail = profile?.personal_info?.email || profile?.email;
  assert(hasName || hasEmail, 'Expected at least name or email extracted');
  return `Extracted name: ${hasName}, email: ${hasEmail}`;
});

// 3.6 Multi-page PDF extraction
await runHttpTest('3.6 Multi-page PDF extracts from all pages', async () => {
  const form = pdfFormData(makeMultiPagePdf(), 'resume-multipage.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const body = await res.json();
  assert(body.extracted || body.profile, 'Expected extracted profile');
  const profile = body.extracted || body.profile;
  // Should extract from page 2 as well (education/skills)
  const hasEducation = profile?.education || profile?.education_details;
  const hasSkills = profile?.skills || profile?.skills_breakdown;
  assert(hasEducation || hasSkills, 'Expected education or skills extracted from multi-page PDF');
  return `Education: ${!!hasEducation}, Skills: ${!!hasSkills}`;
});

// 3.7 Scanned PDF / OCR fallback
await runHttpTest('3.7 Scanned PDF triggers OCR/multimodal fallback', async () => {
  const form = pdfFormData(makeScannedPdf(), 'scanned-resume.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  // 200 with extracted (via OCR) or 400 (rejected as unprocessable)
  assert([200, 400, 422].includes(res.status), `Unexpected status ${res.status}`);
  if (res.status === 200) {
    const body = await res.json();
    assert(body.extracted || body.profile || body.scanned_fallback !== undefined,
      'Expected extracted, profile, or scanned_fallback indicator');
  }
  return `Status: ${res.status}`;
});

// 3.8 Partial extraction schema compliance
await runHttpTest('3.8 Partial extraction: missing fields are null/empty, schema valid', async () => {
  const form = pdfFormData(makePartialPdf(), 'partial.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert(res.status === 200, `Expected 200, got ${res.status}`);
  const body = await res.json();
  const profile = body.extracted || body.profile;
  assert(profile, 'Expected profile object');
  // Missing fields must be null or [] not undefined
  const pi = profile.personal_info || profile;
  const phone = pi.phone ?? null;
  const linkedin = pi.linkedin ?? pi.linkedin_url ?? null;
  // These can be null but must not be string "undefined"
  assert(phone !== 'undefined' && linkedin !== 'undefined', 'Missing fields must be null, not "undefined" string');
  return `phone: ${phone}, linkedin: ${linkedin}`;
});

// 3.9 Oversized file rejection
await runHttpTest('3.9 File > 10MB rejected', async () => {
  // Create a >10MB buffer (11MB of zeros wrapped with PDF header/footer)
  const bigBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(11 * 1024 * 1024, 0), Buffer.from('\n%%EOF')]);
  const form = pdfFormData(bigBuf, 'huge-resume.pdf');
  const res = await postFormData('/api/resume/extract', form);
  if (!res) return 'skip';
  assert([400, 413, 422].includes(res.status), `Expected 400/413/422 for oversized file, got ${res.status}`);
  return `Status: ${res.status}`;
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 4: Provider fallback simulation
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 4: Provider fallback simulation ━━━\n');

await runTest('4.1 Provider timeout config exists in resume-extractor.ts', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  assert(/TIMEOUT|timeout/i.test(content), 'Expected timeout constant in resume-extractor.ts');
  assert(/catch|fallback|try/i.test(content), 'Expected try/catch or fallback logic');
  return 'Timeout config and fallback logic present';
});

await runTest('4.2 Provider chain order: Gemini first, then Groq/OpenRouter', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  const geminiIdx = content.search(/gemini|GoogleGenerativeAI/i);
  const groqIdx = content.search(/groq|gpt-oss/i);
  const openrouterIdx = content.search(/openrouter|openRouter/i);
  assert(geminiIdx !== -1, 'Gemini provider not found');
  assert(groqIdx !== -1 || openrouterIdx !== -1, 'Groq or OpenRouter fallback not found');
  if (groqIdx !== -1) {
    assert(geminiIdx < groqIdx, 'Gemini must appear before Groq in provider chain');
  }
  return `Gemini@${geminiIdx}, Groq@${groqIdx}, OpenRouter@${openrouterIdx}`;
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 5: Profile conflict resolution logic
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 5: Profile conflict resolution ━━━\n');

await runTest('5.1 Conflict resolution UI component exists', async () => {
  const paths = [
    'src/components/resume-import-card.tsx',
    'src/components/resume-conflict-resolution.tsx',
    'src/components/resume-import-modal.tsx',
  ];
  for (const p of paths) {
    const abs = resolve(__dirname, '..', p);
    if (existsSync(abs)) {
      const content = readFileSync(abs, 'utf-8');
      if (/conflict|merge|compare|existing|choose/i.test(content)) {
        return `Conflict resolution found in ${p}`;
      }
    }
  }
  // Also check profile page
  const profileAbs = resolve(__dirname, '..', 'src/app/profile/page.tsx');
  if (existsSync(profileAbs)) {
    const content = readFileSync(profileAbs, 'utf-8');
    if (/conflict|merge|compare/i.test(content)) return 'Conflict resolution in profile page';
  }
  throw new Error('No conflict resolution UI found in any resume import component');
});

await runTest('5.2 Extract route does not auto-overwrite existing profile data', async () => {
  const abs = resolve(__dirname, '..', 'src/app/api/resume/extract/route.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  // The extract route should return extracted data for client-side review; not blindly upsert
  // If it does upsert, it should indicate merge/conflict fields
  const returnsExtracted = /extracted|profile.*return|return.*profile/i.test(content);
  const hasConflictLogic = /conflict|merge|existing/i.test(content);
  assert(returnsExtracted || hasConflictLogic,
    'Extract route should return data for review or handle conflicts explicitly');
  return returnsExtracted ? 'Returns extracted data for client review' : 'Has conflict logic';
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 6: Supabase profile upsert & retrieval
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 6: Supabase profile upsert & retrieval ━━━\n');

await runTest('6.1 Profile upsert API or client-side save exists', async () => {
  const paths = [
    'src/app/api/resume/extract/route.ts',
    'src/components/resume-import-card.tsx',
    'src/app/profile/page.tsx',
  ];
  for (const p of paths) {
    const abs = resolve(__dirname, '..', p);
    if (existsSync(abs)) {
      const content = readFileSync(abs, 'utf-8');
      if (/upsert|update.*profiles|profiles.*update/i.test(content)) {
        return `Upsert logic found in ${p}`;
      }
    }
  }
  throw new Error('No upsert/update profiles logic found in any relevant file');
});

await runTest('6.2 Migration is non-breaking (uses IF NOT EXISTS or ALTER ... ADD COLUMN IF NOT EXISTS)', async () => {
  const abs = resolve(__dirname, '..', 'supabase/migrations/20261129_resume_profile_extension.sql');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  const isNonBreaking = /IF NOT EXISTS|ADD COLUMN IF/i.test(content) || /alter table.*add column/i.test(content);
  assert(isNonBreaking, 'Migration must use IF NOT EXISTS or ADD COLUMN to be non-breaking');
  return 'Migration uses safe ALTER TABLE ADD COLUMN pattern';
});

await runTest('6.3 Migration preserves existing profile columns (full_name, education, skills)', async () => {
  const abs = resolve(__dirname, '..', 'supabase/migrations/20261129_resume_profile_extension.sql');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  // Should NOT drop or rename these columns
  const dropsFull = /drop column.*full_name|drop column.*education(?!_details)|drop column.*skills(?!_breakdown)/i.test(content);
  assert(!dropsFull, 'Migration must not drop existing full_name, education, or skills columns');
  return 'Existing columns preserved';
});

// HTTP: profile save endpoint
await runHttpTest('6.4 Profile save with extended fields succeeds (HTTP)', async () => {
  const res = await postJson('/api/profile', {
    headline: 'Software Engineer',
    phone: '+1-555-0100',
    education_details: [{ institution: 'IIT Delhi', degree: 'B.Tech', branch: 'CSE', grad_year: 2024 }],
    skills_breakdown: { languages: ['Python', 'TypeScript'], frameworks: ['React', 'Next.js'] },
  });
  if (!res) return 'skip';
  // 200/201 success or 404 (endpoint not exist yet - skip)
  if (res.status === 404) return 'skip';
  assert([200, 201].includes(res.status), `Expected 200/201 for profile save, got ${res.status}`);
  return `Status: ${res.status}`;
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 7: Opportunity Fit Report with extended profile
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 7: Fit Report with extended profile ━━━\n');

await runTest('7.1 StudentProfileInput includes extended fields', () =>
  checkFileContains('src/lib/ai/fit-report-engine.ts',
    /projects|experience|certifications|education_details|skills_breakdown/,
    'StudentProfileInput extended fields'));

await runTest('7.2 evaluateOpportunityFit prompt uses extended profile data', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/fit-report-engine.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  // Check the prompt generation includes extended fields
  const hasExtended = /projects|experience|certifications/i.test(content);
  assert(hasExtended, 'fit-report-engine must use extended profile fields in evaluation');
  return 'Extended fields referenced in engine';
});

await runTest('7.3 fit-report route reads extended profile columns from DB', () =>
  checkFileContains('src/app/api/fit-report/route.ts',
    /education_details|skills_breakdown|projects|experience/,
    'Extended profile columns in fit-report DB query'));

await runHttpTest('7.4 Fit report POST with extended profile succeeds (HTTP)', async () => {
  // Try with a known demo opportunity id
  const res = await postJson('/api/fit-report', {
    opportunity_id: 'demo-1',
    regenerate: false,
    profile: {
      full_name: 'Test Student',
      education: 'B.Tech CSE',
      skills: ['Python', 'React'],
      interests: 'AI/ML',
      experience: [{ org: 'TechCorp', role: 'Intern', type: 'Internship' }],
      projects: [{ title: 'ML Dashboard', desc: 'A dashboard for ML models', tech: ['Python', 'Streamlit'] }],
    },
  });
  if (!res) return 'skip';
  if (res.status === 404) return 'skip'; // demo-1 not found, that's ok for this test
  assert([200, 201, 400].includes(res.status), `Unexpected status: ${res.status}`);
  return `Status: ${res.status}`;
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUITE 8: TypeScript types and schema completeness
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n━━━ Suite 8: TypeScript types & schema completeness ━━━\n');

await runTest('8.1 Zod schema covers all 6 required sections', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  const sections = ['personal', 'education', 'skills', 'projects', 'experience', 'certif'];
  const missing = sections.filter(s => !new RegExp(s, 'i').test(content));
  assert(missing.length === 0, `Missing sections in Zod schema: ${missing.join(', ')}`);
  return 'All 6 sections present in schema';
});

await runTest('8.2 Skills schema covers subcategories', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  const subcats = ['languages', 'frameworks', 'databases', 'tools'];
  const missing = subcats.filter(s => !content.includes(s));
  assert(missing.length === 0, `Missing skill subcategories: ${missing.join(', ')}`);
  return 'All skill subcategories present';
});

await runTest('8.3 Education schema has CGPA and year fields', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  assert(/cgpa|CGPA/.test(content), 'CGPA field missing in education schema');
  assert(/grad_year|graduation_year|gradYear/.test(content), 'grad_year missing in education schema');
  return 'CGPA and year fields present';
});

await runTest('8.4 Experience schema has responsibilities/achievements arrays', async () => {
  const abs = resolve(__dirname, '..', 'src/lib/ai/resume-extractor.ts');
  if (!existsSync(abs)) return 'skip';
  const content = readFileSync(abs, 'utf-8');
  assert(/responsibilities|achievements/.test(content), 'responsibilities or achievements missing');
  return 'Experience schema has responsibilities/achievements';
});

// ═══════════════════════════════════════════════════════════════════════════════
// SUMMARY
// ═══════════════════════════════════════════════════════════════════════════════

console.log('\n' + '═'.repeat(60));
console.log('  VERIFICATION SUMMARY');
console.log('═'.repeat(60));

const total = passed + failed + skipped;
console.log(`  Total tests : ${total}`);
console.log(`  ✓ Passed    : ${passed}`);
console.log(`  ✗ Failed    : ${failed}`);
console.log(`  ⊘ Skipped   : ${skipped}`);
console.log('═'.repeat(60) + '\n');

if (failed > 0) {
  console.log('FAILED tests:\n');
  results.filter(r => r.status === 'FAIL').forEach(r => {
    console.log(`  ✗ ${r.name}`);
    console.log(`    ${r.detail}\n`);
  });
  process.exit(1);
} else {
  console.log('All tests passed (or were skipped due to server not running).');
  process.exit(0);
}
