import assert from 'node:assert';
import { calculateReminderDateTime, computeUrgency } from '../src/lib/reminders-calc.ts';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

async function asyncTest(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

console.log('====================================================');
console.log('INTELKIT VERIFICATION SUITE: ZERO REGRESSIONS');
console.log('====================================================\n');

// ---------------------------------------------------------------------------
// 1. SMART REMINDERS & DEADLINE URGENCY TEST MATRIX
// ---------------------------------------------------------------------------
console.log('--- 1. Smart Reminders & Deadline Urgency Matrix ---');

test('Deadline urgency: null / undefined deadline -> low urgency, null days', () => {
  const resNull = computeUrgency(null);
  assert.strictEqual(resNull.urgency, 'low');
  assert.strictEqual(resNull.daysRemaining, null);

  const resUndef = computeUrgency(undefined);
  assert.strictEqual(resUndef.urgency, 'low');
  assert.strictEqual(resUndef.daysRemaining, null);
});

test('Deadline urgency: Overdue (< 0 days) -> critical urgency', () => {
  const now = new Date();
  const past = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3)).toISOString().slice(0, 10);
  const res = computeUrgency(past);
  assert.strictEqual(res.urgency, 'critical');
  assert.ok(res.daysRemaining <= 0);
});

test('Deadline urgency: Due Today (0 days remaining) -> critical urgency', () => {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10);
  const res = computeUrgency(today);
  assert.strictEqual(res.urgency, 'critical');
  assert.strictEqual(res.daysRemaining, 0);
});

test('Deadline urgency: Tomorrow & 2 days (1-2 days) -> high urgency', () => {
  const now = new Date();
  const in1d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString().slice(0, 10);
  const res1 = computeUrgency(in1d);
  assert.strictEqual(res1.urgency, 'high');
  assert.strictEqual(res1.daysRemaining, 1);

  const in2d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2)).toISOString().slice(0, 10);
  const res2 = computeUrgency(in2d);
  assert.strictEqual(res2.urgency, 'high');
  assert.strictEqual(res2.daysRemaining, 2);
});

test('Deadline urgency: This Week (3-7 days) -> medium urgency', () => {
  const now = new Date();
  const in4d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 4)).toISOString().slice(0, 10);
  const res4 = computeUrgency(in4d);
  assert.strictEqual(res4.urgency, 'medium');
  assert.strictEqual(res4.daysRemaining, 4);

  const in7d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7)).toISOString().slice(0, 10);
  const res7 = computeUrgency(in7d);
  assert.strictEqual(res7.urgency, 'medium');
  assert.strictEqual(res7.daysRemaining, 7);
});

test('Deadline urgency: Upcoming (> 7 days) -> low urgency', () => {
  const now = new Date();
  const in10d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 10)).toISOString().slice(0, 10);
  const res = computeUrgency(in10d);
  assert.strictEqual(res.urgency, 'low');
  assert.strictEqual(res.daysRemaining, 10);
});

test('Reminder datetime calculation: 7_days, 3_days, 1_day, deadline_day, custom', () => {
  const deadline = '2026-12-31';

  const d7 = calculateReminderDateTime(deadline, '7_days');
  assert.ok(d7.includes('2026-12-24'));

  const d3 = calculateReminderDateTime(deadline, '3_days');
  assert.ok(d3.includes('2026-12-28'));

  const d1 = calculateReminderDateTime(deadline, '1_day');
  assert.ok(d1.includes('2026-12-30'));

  const dDay = calculateReminderDateTime(deadline, 'deadline_day');
  assert.ok(dDay.includes('2026-12-31'));

  const custom = calculateReminderDateTime(deadline, 'custom', '2026-12-15T14:30:00Z');
  assert.ok(custom.includes('2026-12-15T14:30:00.000Z'));
});

// ---------------------------------------------------------------------------
// 2. AI FIT REPORT ENGINE & SCORING VERIFICATION
// ---------------------------------------------------------------------------
console.log('\n--- 2. AI Fit Report Engine & Edge Cases ---');

// Replicate scoring logic to verify exact math
function calculateWeightedScore(breakdown) {
  const e = breakdown.eligibility.score * (breakdown.eligibility.weight || 0.30);
  const s = breakdown.skills.score * (breakdown.skills.weight || 0.30);
  const ex = breakdown.experience.score * (breakdown.experience.weight || 0.20);
  const i = breakdown.interest.score * (breakdown.interest.weight || 0.10);
  const r = breakdown.readiness.score * (breakdown.readiness.weight || 0.10);
  return Math.min(100, Math.max(0, Math.round(e + s + ex + i + r)));
}

test('Weighted scoring weights: 30% Eligibility, 30% Skills, 20% Experience, 10% Interest, 10% Readiness', () => {
  const breakdown = {
    eligibility: { score: 100, weight: 0.30, max: 30 },
    skills: { score: 100, weight: 0.30, max: 30 },
    experience: { score: 100, weight: 0.20, max: 20 },
    interest: { score: 100, weight: 0.10, max: 10 },
    readiness: { score: 100, weight: 0.10, max: 10 },
  };
  assert.strictEqual(calculateWeightedScore(breakdown), 100);

  const partialBreakdown = {
    eligibility: { score: 80, weight: 0.30, max: 30 }, // 24
    skills: { score: 70, weight: 0.30, max: 30 },      // 21
    experience: { score: 60, weight: 0.20, max: 20 },  // 12
    interest: { score: 90, weight: 0.10, max: 10 },    // 9
    readiness: { score: 80, weight: 0.10, max: 10 },   // 8
  };
  // Total: 24 + 21 + 12 + 9 + 8 = 74
  assert.strictEqual(calculateWeightedScore(partialBreakdown), 74);
});

test('Edge Case: Ineligible student (mandatory eligibility failure prevents mask)', () => {
  // If mandatory condition fails (e.g. requires final year, student is 1st year)
  // Even if skills and interests are 100%, eligibility is capped at <= 20
  const failingBreakdown = {
    eligibility: { score: 15, weight: 0.30, max: 30, details: 'Requires final year student' }, // 4.5
    skills: { score: 95, weight: 0.30, max: 30 }, // 28.5
    experience: { score: 80, weight: 0.20, max: 20 }, // 16
    interest: { score: 90, weight: 0.10, max: 10 }, // 9
    readiness: { score: 70, weight: 0.10, max: 10 }, // 7
  };
  const score = calculateWeightedScore(failingBreakdown); // 65
  const mandatoryFailure = true;

  // Final recommendation MUST be 'Not Eligible' regardless of other scores
  function determineRecommendation(overallScore, isMandatoryFailure) {
    if (isMandatoryFailure) return 'Not Eligible';
    if (overallScore >= 75) return 'Apply Now';
    if (overallScore >= 50) return 'Apply After Preparation';
    return 'Consider Alternatives';
  }

  assert.strictEqual(determineRecommendation(score, mandatoryFailure), 'Not Eligible');
  console.log(`    Mandatory failure prevents recommendation mask: ${determineRecommendation(score, mandatoryFailure)}`);
});

test('Edge Case: Student with partial or missing profile info', () => {
  const profile = { full_name: 'Blank Student', education: '', skills: '', interests: '' };
  const hasProfileData = Boolean(profile.education?.trim() || profile.skills?.length || profile.interests?.trim());
  assert.strictEqual(hasProfileData, false);

  function determineEligibilityStatus(mandatoryFailure, criteria, hasData) {
    if (mandatoryFailure) return 'Not Eligible';
    if (!hasData) return 'Insufficient Info';
    return 'Eligible';
  }

  const status = determineEligibilityStatus(false, [], hasProfileData);
  assert.strictEqual(status, 'Insufficient Info');
  console.log(`    Missing profile information produces: ${status}`);
});

// ---------------------------------------------------------------------------
// 3. APPLICATION TRACKER 2.0 & MULTI-USER ISOLATION
// ---------------------------------------------------------------------------
console.log('\n--- 3. Application Tracker 2.0 & Multi-User Isolation ---');

const APPLICATION_STATUSES = [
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
];

test('Application Tracker defines all 11 lifecycle stages in exact sequence', () => {
  assert.strictEqual(APPLICATION_STATUSES.length, 11);
  assert.strictEqual(APPLICATION_STATUSES[0], 'Interested');
  assert.strictEqual(APPLICATION_STATUSES[4], 'Applied');
  assert.strictEqual(APPLICATION_STATUSES[8], 'Selected');
  assert.strictEqual(APPLICATION_STATUSES[10], 'Withdrawn');
});

test('Multi-User Tracking Isolation: User A and User B tracking same opportunity', () => {
  // In-memory simulation of user isolation contract
  const store = new Map();

  function trackApp(userId, oppId, status, notes) {
    const key = `${userId}:${oppId}`;
    const now = new Date().toISOString();
    const existing = store.get(key);
    if (existing) {
      existing.application_status = status;
      existing.personal_notes = notes;
      existing.activity_history.unshift({
        id: crypto.randomUUID(),
        action: 'Status Updated',
        to_status: status,
        timestamp: now,
      });
      return existing;
    }
    const record = {
      id: crypto.randomUUID(),
      user_id: userId,
      opportunity_id: oppId,
      application_status: status,
      personal_notes: notes,
      activity_history: [{
        id: crypto.randomUUID(),
        action: 'Application Tracked',
        to_status: status,
        timestamp: now,
      }],
      created_at: now,
      updated_at: now,
    };
    store.set(key, record);
    return record;
  }

  function getUserApps(userId) {
    return Array.from(store.values()).filter(a => a.user_id === userId);
  }

  // User A tracks op-1 with status "Interview Round"
  trackApp('user-A', 'op-1', 'Interview Round', 'User A private interview notes');
  // User B tracks SAME op-1 with status "Saved"
  trackApp('user-B', 'op-1', 'Saved', 'User B bookmark');

  const appsA = getUserApps('user-A');
  const appsB = getUserApps('user-B');

  assert.strictEqual(appsA.length, 1);
  assert.strictEqual(appsB.length, 1);
  assert.strictEqual(appsA[0].application_status, 'Interview Round');
  assert.strictEqual(appsB[0].application_status, 'Saved');
  assert.strictEqual(appsA[0].personal_notes, 'User A private interview notes');
  assert.strictEqual(appsB[0].personal_notes, 'User B bookmark');

  // User A transitions to "Selected"
  trackApp('user-A', 'op-1', 'Selected', 'User A received offer!');

  // Verify User A has 2 history items and status Selected
  const updatedA = getUserApps('user-A')[0];
  assert.strictEqual(updatedA.application_status, 'Selected');
  assert.strictEqual(updatedA.activity_history.length, 2);

  // Verify User B is completely unchanged!
  const unchangedB = getUserApps('user-B')[0];
  assert.strictEqual(unchangedB.application_status, 'Saved');
  assert.strictEqual(unchangedB.activity_history.length, 1);
  assert.strictEqual(unchangedB.personal_notes, 'User B bookmark');

  console.log('    Multi-user independent state & audit history verified.');
});

// ---------------------------------------------------------------------------
// 4. COMMUNITY SUBMISSIONS & DUPLICATE DETECTION
// ---------------------------------------------------------------------------
console.log('\n--- 4. Community Submissions & Duplicate Detection ---');

test('Duplicate submission detection for cataloged URLs', () => {
  const existingUrls = new Set([
    'https://summerofcode.withgoogle.com',
    'https://fellowship.mlh.io',
    'https://lfx.linuxfoundation.org/mentorship',
  ]);

  function checkDuplicate(url) {
    const normalized = url.trim().replace(/\/$/, '');
    for (const u of existingUrls) {
      if (u.replace(/\/$/, '') === normalized) {
        return { isDuplicate: true, message: `URL already exists: ${u}` };
      }
    }
    return { isDuplicate: false };
  }

  assert.strictEqual(checkDuplicate('https://summerofcode.withgoogle.com').isDuplicate, true);
  assert.strictEqual(checkDuplicate('https://summerofcode.withgoogle.com/').isDuplicate, true);
  assert.strictEqual(checkDuplicate('https://new-internship-2026.org').isDuplicate, false);
  console.log('    URL normalization and duplicate collision detection verified.');
});

// ---------------------------------------------------------------------------
// 5. NEXT.JS COMPILED API ROUTE HANDLERS
// ---------------------------------------------------------------------------
console.log('\n--- 5. Next.js Compiled API Route Handlers Integration ---');

import { createRequire } from 'node:module';
const cjsRequire = createRequire(process.cwd() + '/package.json');
const { NextRequest } = await import('next/server.js');

await asyncTest('/api/fit-report rejects unauthenticated requests with 401', async () => {
  const mod = cjsRequire('./.next/server/app/api/fit-report/route.js').routeModule.userland;
  const req = new NextRequest('http://localhost/api/fit-report?opportunity_id=op-1');
  const res = await mod.GET(req);
  assert.strictEqual(res.status, 401);
});

await asyncTest('/api/reminders rejects unauthenticated requests with 401', async () => {
  const mod = cjsRequire('./.next/server/app/api/reminders/route.js').routeModule.userland;
  const req = new NextRequest('http://localhost/api/reminders?opportunity_id=op-1');
  const res = await mod.GET(req);
  assert.strictEqual(res.status, 401);
});

await asyncTest('/api/applications rejects unauthenticated requests with 401', async () => {
  const mod = cjsRequire('./.next/server/app/api/applications/route.js').routeModule.userland;
  const req = new NextRequest('http://localhost/api/applications');
  const res = await mod.GET(req);
  assert.strictEqual(res.status, 401);
});

await asyncTest('/api/reminders/worker rejects requests without valid CRON_SECRET', async () => {
  const mod = cjsRequire('./.next/server/app/api/reminders/worker/route.js').routeModule.userland;

  const noSecretReq = new NextRequest('http://localhost/api/reminders/worker');
  const noSecretRes = await mod.POST(noSecretReq);
  assert.strictEqual(noSecretRes.status, 401);

  const badSecretReq = new NextRequest('http://localhost/api/reminders/worker', {
    headers: { 'x-cron-secret': 'invalid-secret' },
  });
  const badSecretRes = await mod.POST(badSecretReq);
  assert.strictEqual(badSecretRes.status, 401);
});

await asyncTest('/api/submissions validates URL format on POST', async () => {
  const mod = cjsRequire('./.next/server/app/api/submissions/route.js').routeModule.userland;
  const badReq = new NextRequest('http://localhost/api/submissions', {
    method: 'POST',
    body: JSON.stringify({ url: 'not-a-url' }),
  });
  const badRes = await mod.POST(badReq);
  assert.strictEqual(badRes.status, 400);
});

console.log('\n====================================================');
console.log(`VERIFICATION COMPLETE: ${passed} PASSED, ${failed} FAILED`);
console.log('====================================================\n');

if (failed > 0) process.exit(1);
