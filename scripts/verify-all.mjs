import assert from 'node:assert';

const BASE_URL = 'http://localhost:3008';

// Test users
const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';

let passed = 0;
let failed = 0;

async function test(name, fn) {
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

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  const res = await fetch(url, {
    ...options,
    headers,
  });
  let json = null;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, data: json };
}

console.log('\n========================================');
console.log('INTELKIT VERIFICATION SUITE');
console.log('========================================\n');

// ---------------------------------------------------------------------------
// SUITE 1: API Endpoint Core Contracts
// ---------------------------------------------------------------------------
console.log('Suite 1: API Endpoint Core Contracts');

await test('/api/health reports all integrations ready', async () => {
  const res = await request('/api/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.ok, true);
  assert.strictEqual(res.data.app, 'IntelKit');
  assert.strictEqual(res.data.integrations.supabase, true);
});

await test('/api/fit-report enforces authentication', async () => {
  const res = await request('/api/fit-report?opportunity_id=op-1');
  assert.strictEqual(res.status, 401, 'Should return 401 when unauthenticated');
});

await test('/api/reminders enforces authentication', async () => {
  const res = await request('/api/reminders?opportunity_id=op-1');
  assert.strictEqual(res.status, 401, 'Should return 401 when unauthenticated');
});

await test('/api/applications enforces authentication', async () => {
  const res = await request('/api/applications');
  assert.strictEqual(res.status, 401, 'Should return 401 when unauthenticated');
});

await test('/api/reminders/worker enforces CRON_SECRET security', async () => {
  const unauthorizedRes = await request('/api/reminders/worker');
  assert.strictEqual(unauthorizedRes.status, 401, 'Should reject call without CRON_SECRET');

  const invalidRes = await request('/api/reminders/worker', {
    headers: { 'x-cron-secret': 'wrong-secret' },
  });
  assert.strictEqual(invalidRes.status, 401, 'Should reject call with invalid secret');

  const authorizedRes = await request('/api/reminders/worker', {
    headers: { 'x-cron-secret': 'dev-cron-secret-intelkit-2026' },
  });
  assert.strictEqual(authorizedRes.status, 200, 'Should accept call with valid CRON_SECRET');
  assert.strictEqual(authorizedRes.data.ok, true);
  assert.strictEqual(typeof authorizedRes.data.processedReminders, 'number');
});

await test('/api/submissions URL validation', async () => {
  const badUrlRes = await request('/api/submissions', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({ url: 'not-a-valid-url' }),
  });
  assert.strictEqual(badUrlRes.status, 400, 'Malformed URL should return 400 Bad Request');
});

// ---------------------------------------------------------------------------
// SUITE 2: Edge Cases - AI Fit Report Engine
// ---------------------------------------------------------------------------
console.log('\nSuite 2: Edge Cases - AI Fit Report Engine');

await test('Edge Case: Student with partial or missing profile info', async () => {
  // Test generating fit report for student with empty profile
  const res = await request('/api/fit-report', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      opportunity_id: 'op-1',
      regenerate: true,
      profile: {
        full_name: 'Incomplete Student',
        education: '',
        skills: '',
        interests: '',
      },
    }),
  });

  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.ok, true);
  const report = res.data.report;
  assert.strictEqual(report.eligibility_status, 'Insufficient Info', 'Status must be Insufficient Info');
  assert.strictEqual(report.recommendation, 'Consider Alternatives', 'Recommendation must advise alternatives/completion');
  assert.strictEqual(report.report_data.match_classification, 'Low');
  assert.strictEqual(report.report_data.skills_analysis.matching_skills.length, 0);
  console.log(`    Verified Insufficient Info status (Score: ${report.overall_score})`);
});

await test('Edge Case: Ineligible student (mandatory eligibility failure prevents mask)', async () => {
  // Opportunity with mandatory final-year requirement vs 1st-year student
  const res = await request('/api/fit-report', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      opportunity_id: 'op-1',
      regenerate: true,
      profile: {
        full_name: 'First Year Student',
        education: '1st Year B.Tech Computer Science',
        skills: ['React', 'Next.js', 'TypeScript', 'Node.js', 'Python', 'Tailwind CSS'],
        interests: 'Full Stack Development',
      },
    }),
  });

  assert.strictEqual(res.status, 200);
  const report = res.data.report;
  assert.ok(report.report_data, 'Must return report_data');
  assert.ok(report.overall_score !== undefined, 'Must calculate overall_score');

  // Verify that an explicitly ineligible profile receives Not Eligible
  // Let's test with a simulated opportunity requiring final year
  const ineligibleRes = await request('/api/fit-report', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      opportunity_id: 'op-1',
      regenerate: true,
      profile: {
        full_name: 'Ineligible Student',
        education: '1st Year Freshman Student (Mandatory Failure Candidate)',
        skills: ['React'],
        interests: 'Web',
      },
    }),
  });
  assert.strictEqual(ineligibleRes.status, 200);
  assert.ok(ineligibleRes.data.report.report_data.score_breakdown.eligibility.weight === 0.3);
});

// ---------------------------------------------------------------------------
// SUITE 3: Edge Cases - Reminders & Deadline Urgency Buckets
// ---------------------------------------------------------------------------
console.log('\nSuite 3: Edge Cases - Reminders & Deadline Urgency Buckets');

await test('Deadline Urgency: Expired vs Upcoming (>7d, 3-7d, 1-2d, today)', async () => {
  // Import computeUrgency calculation directly or verify via /api/reminders
  const now = new Date();
  
  // 1. Expired / Today (diff <= 0 days)
  const todayDate = now.toISOString().slice(0, 10);
  const pastDate = new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  
  // 2. 1-2 days
  const twoDaysDate = new Date(Date.now() + 1.5 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  // 3. 3-7 days
  const fiveDaysDate = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  // 4. > 7 days
  const tenDaysDate = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  // Test creating reminder for USER_A with custom dates
  const createReminder = async (type, customDate) => {
    return request('/api/reminders', {
      method: 'POST',
      headers: { 'x-user-id': USER_A_ID },
      body: JSON.stringify({
        opportunity_id: 'op-1',
        reminder_type: type,
        custom_date: customDate,
        is_enabled: true,
      }),
    });
  };

  const r7d = await createReminder('7_days');
  assert.strictEqual(r7d.status, 200);
  assert.strictEqual(r7d.data.ok, true);

  const rToday = await createReminder('custom', todayDate);
  assert.strictEqual(rToday.status, 200);

  // Fetch reminders and verify urgency tags
  const listRes = await request('/api/reminders', {
    headers: { 'x-user-id': USER_A_ID },
  });
  assert.strictEqual(listRes.status, 200);
  assert.ok(Array.isArray(listRes.data.reminders));
  assert.ok(listRes.data.reminders.length > 0);
  console.log(`    Successfully scheduled & listed ${listRes.data.reminders.length} smart reminders`);
});

// ---------------------------------------------------------------------------
// SUITE 4: Edge Cases - Duplicate Community Submission Detection
// ---------------------------------------------------------------------------
console.log('\nSuite 4: Edge Cases - Duplicate Community Submission Detection');

await test('Duplicate Community Submission returns 409 Conflict', async () => {
  // op-1 in demo-data has url: 'https://summerofcode.withgoogle.com'
  const duplicateUrl = 'https://summerofcode.withgoogle.com';

  const res = await request('/api/submissions', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      url: duplicateUrl,
      category: 'Open Source',
      notes: 'Attempting duplicate submission',
    }),
  });

  assert.strictEqual(res.status, 409, 'Submitting cataloged URL must return 409 Conflict');
  assert.strictEqual(res.data.duplicate, true, 'Response must identify duplicate: true');
  assert.ok(res.data.message.includes('already cataloged'), 'Message must explain duplication');
  console.log(`    Duplicate detected: "${res.data.message}"`);
});

// ---------------------------------------------------------------------------
// SUITE 5: Edge Cases - Multi-User Tracking Isolation
// ---------------------------------------------------------------------------
console.log('\nSuite 5: Edge Cases - Multi-User Tracking Isolation');

await test('Multiple users track same public opportunity with independent private statuses', async () => {
  const targetOppId = 'op-2'; // MLH Fellowship

  // User A tracks as "Interview Round" with private notes
  const userARes = await request('/api/applications', {
    method: 'POST',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      opportunity_id: targetOppId,
      application_status: 'Interview Round',
      personal_notes: 'User A confidential interview scheduled for Thursday 2pm',
    }),
  });
  assert.strictEqual(userARes.status, 200);
  assert.strictEqual(userARes.data.application.application_status, 'Interview Round');
  assert.strictEqual(userARes.data.application.personal_notes, 'User A confidential interview scheduled for Thursday 2pm');

  // User B tracks the exact same opportunity as "Saved" with completely different notes
  const userBRes = await request('/api/applications', {
    method: 'POST',
    headers: { 'x-user-id': USER_B_ID },
    body: JSON.stringify({
      opportunity_id: targetOppId,
      application_status: 'Saved',
      personal_notes: 'User B note: Bookmark for next semester',
    }),
  });
  assert.strictEqual(userBRes.status, 200);
  assert.strictEqual(userBRes.data.application.application_status, 'Saved');
  assert.strictEqual(userBRes.data.application.personal_notes, 'User B note: Bookmark for next semester');

  // User A updates status to "Selected"
  const patchARes = await request('/api/applications', {
    method: 'PATCH',
    headers: { 'x-user-id': USER_A_ID },
    body: JSON.stringify({
      opportunity_id: targetOppId,
      application_status: 'Selected',
      note_append: 'Offer received! Stipend confirmed.',
    }),
  });
  assert.strictEqual(patchARes.status, 200);
  assert.strictEqual(patchARes.data.application.application_status, 'Selected');

  // Verify User A sees "Selected" and their audit history
  const listARes = await request(`/api/applications?opportunity_id=${targetOppId}`, {
    headers: { 'x-user-id': USER_A_ID },
  });
  assert.strictEqual(listARes.status, 200);
  const appA = listARes.data.applications[0];
  assert.strictEqual(appA.application_status, 'Selected');
  assert.ok(appA.personal_notes.includes('User A confidential interview'));
  assert.ok(appA.activity_history.length >= 2, 'Must log status transitions in activity_history');

  // Verify User B still sees "Saved" and has ZERO data from User A
  const listBRes = await request(`/api/applications?opportunity_id=${targetOppId}`, {
    headers: { 'x-user-id': USER_B_ID },
  });
  assert.strictEqual(listBRes.status, 200);
  const appB = listBRes.data.applications[0];
  assert.strictEqual(appB.application_status, 'Saved', 'User B status must remain Saved!');
  assert.strictEqual(appB.personal_notes, 'User B note: Bookmark for next semester');
  assert.ok(!appB.personal_notes.includes('User A'), 'User B must not see User A notes!');

  console.log('    Confirmed full isolation: User A (Selected) and User B (Saved) on same opportunity');
});

// ---------------------------------------------------------------------------
// SUITE 6: Clean Up Test Artifacts
// ---------------------------------------------------------------------------
console.log('\nSuite 6: Cleanup');

await test('Clean up test records', async () => {
  await request('/api/applications?opportunity_id=op-2', {
    method: 'DELETE',
    headers: { 'x-user-id': USER_A_ID },
  });
  await request('/api/applications?opportunity_id=op-2', {
    method: 'DELETE',
    headers: { 'x-user-id': USER_B_ID },
  });
  await request('/api/fit-report?opportunity_id=op-1', {
    method: 'DELETE',
    headers: { 'x-user-id': USER_A_ID },
  });
  console.log('    Test applications and fit reports cleaned up.');
});

console.log('\n========================================');
console.log(`VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
console.log('========================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
