import assert from 'node:assert/strict';
import {
  computeColourSimilarity,
  computeDateTimeSimilarity,
  computeLocationSimilarity,
  computeTfIdfCosineBatch,
  computeTokenJaccard,
} from '../server/services/tfidf.ts';

function extractCookies(setCookieHeaders: string[]): Map<string, string> {
  const jar = new Map<string, string>();
  for (const raw of setCookieHeaders) {
    const firstPart = raw.split(';')[0];
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx > 0) {
      const k = firstPart.slice(0, eqIdx).trim();
      const v = firstPart.slice(eqIdx + 1).trim();
      if (v === '') jar.delete(k);
      else jar.set(k, v);
    }
  }
  return jar;
}

function cookieHeader(jar: Map<string, string>): string {
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function runTfIdfAndScoringTests() {
  console.log('1. Testing TF-IDF Cosine Similarity & Weighted Scoring...');

  const lostDesc =
    'Black leather bifold wallet with silver zipper pocket and campus transit card slot, dropped near library entrance.';
  const matchingFoundDesc =
    'Found a black leather wallet with a silver zipper near the main library entrance.';
  const unrelatedFoundDesc =
    'Bright yellow automatic folding umbrella with wooden handle left in the sports gym locker room.';

  const [matchDescScore, unrelatedDescScore] = computeTfIdfCosineBatch(lostDesc, [
    matchingFoundDesc,
    unrelatedFoundDesc,
  ]);

  assert.ok(matchDescScore > 0.45);
  assert.ok(unrelatedDescScore < 0.15);
  assert.ok(computeColourSimilarity('Black', 'Matte Black') >= 0.85);
  assert.equal(computeColourSimilarity('Black', 'Yellow'), 0);
  assert.equal(computeLocationSimilarity('Main Library', 'Main Library'), 1);

  const d1 = new Date('2026-11-20T10:00:00Z');
  const d2 = new Date('2026-11-20T14:00:00Z');
  const dtScore = computeDateTimeSimilarity(d1, d2, '2:00 PM', '2:30 PM');
  assert.ok(dtScore > 0.85);

  const nameJaccard = computeTokenJaccard('Black Leather Bifold Wallet', 'Black Wallet');
  const nameAndCat = 0.7 * nameJaccard + 0.3 * 1;
  const walletWeighted =
    (0.25 * nameAndCat +
      0.25 * (0.75 * matchDescScore + 0.25 * computeTokenJaccard(lostDesc, matchingFoundDesc)) +
      0.15 * computeColourSimilarity('Black', 'Black') +
      0.15 * computeLocationSimilarity('Main Library', 'Main Library') +
      0.1 * dtScore) /
    0.9;

  const walletPct = Math.round(walletWeighted * 100);
  assert.ok(walletPct >= 75);
  console.log(`   PASS: Matching Black Wallet Score = ${walletPct}%`);
}

async function runEndToEndFlowAndSecurityTests() {
  console.log('2. Running Full Two-Student + Admin End-to-End & Security Verification...');
  const { createApp } = await import('../server.ts');
  const app = await createApp({ sqlitePath: ':memory:' });
  const server = app.listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const apiCall = async (
    path: string,
    opts: { method?: string; body?: unknown; jar?: Map<string, string>; headers?: Record<string, string> } = {}
  ) => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'FINDIT-SPA',
      ...(opts.headers || {}),
    };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (opts.jar && opts.jar.size > 0) {
      headers['Cookie'] = cookieHeader(opts.jar);
      const csrf = opts.jar.get('findit_csrf');
      if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    if (opts.jar) {
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const [k, v] of extractCookies(setCookies).entries()) {
        opts.jar.set(k, v);
      }
    }

    const data = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, data };
  };

  try {
    // Health check
    const health = await apiCall('/api/health');
    assert.equal(health.status, 200);
    assert.equal((health.data as { services: { database: { connected: boolean } } }).services.database.connected, true);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), null);

    // Register Initial Admin (via one-time first-run setup)
    const adminJar = new Map<string, string>();
    const adminSetup = await apiCall('/api/auth/admin-setup', {
      method: 'POST',
      jar: adminJar,
      body: {
        name: 'Campus Admin',
        email: 'admin@campus.edu',
        password: 'AdminPassword123',
      },
    });
    assert.equal(adminSetup.status, 201);

    // Ensure second admin setup attempt is rejected
    const secondAdmin = await apiCall('/api/auth/admin-setup', {
      method: 'POST',
      body: { name: 'Rogue', email: 'rogue@campus.edu', password: 'RoguePassword123' },
    });
    assert.equal(secondAdmin.status, 403);

    // Student A Registers & Submits Lost Black Wallet
    const jarA = new Map<string, string>();
    const regA = await apiCall('/api/auth/register', {
      method: 'POST',
      jar: jarA,
      body: {
        name: 'Student A',
        email: 'student.a@campus.edu',
        password: 'Password123',
      },
    });
    assert.equal(regA.status, 201);

    const lostReportRes = await apiCall('/api/reports', {
      method: 'POST',
      jar: jarA,
      body: {
        reportType: 'LOST',
        itemName: 'Black Leather Bifold Wallet',
        category: 'Wallet & Cards',
        description: 'Black leather bifold wallet with silver zipper pocket lost near library entrance.',
        colour: 'Black',
        location: 'Main Library',
        date: '2026-11-20',
        approximateTime: '2:00 PM',
        privateDistinguishingFeatures: 'Contains blue metro transit pass and library receipt inside inner sleeve.',
      },
    });
    assert.equal(lostReportRes.status, 201);
    const lostReportId = (lostReportRes.data as { report: { id: string } }).report.id;

    // Student B Registers & Submits Found Black Wallet
    const jarB = new Map<string, string>();
    const regB = await apiCall('/api/auth/register', {
      method: 'POST',
      jar: jarB,
      body: {
        name: 'Student B',
        email: 'student.b@campus.edu',
        password: 'Password123',
      },
    });
    assert.equal(regB.status, 201);

    const foundReportRes = await apiCall('/api/reports', {
      method: 'POST',
      jar: jarB,
      body: {
        reportType: 'FOUND',
        itemName: 'Black Wallet',
        category: 'Wallet & Cards',
        description: 'Found a black leather wallet with a silver zipper near the main library entrance.',
        colour: 'Black',
        location: 'Main Library',
        date: '2026-11-20',
        approximateTime: '2:30 PM',
        privateDistinguishingFeatures: 'Has a blue metro transit pass tucked in the inner sleeve.',
      },
    });
    assert.equal(foundReportRes.status, 201);
    const foundReportId = (foundReportRes.data as { report: { id: string } }).report.id;

    // Unrelated report should NOT match
    const umbrellaRes = await apiCall('/api/reports', {
      method: 'POST',
      jar: jarB,
      body: {
        reportType: 'FOUND',
        itemName: 'Yellow Umbrella',
        category: 'Other',
        description: 'Bright yellow automatic folding umbrella left in gym.',
        colour: 'Yellow',
        location: 'Sports Complex & Gym',
        date: '2026-11-20',
        privateDistinguishingFeatures: 'Wooden handle with initials J.K.',
      },
    });
    assert.equal(umbrellaRes.status, 201);

    // Verify Student A & Student B both received exactly 1 private notification
    const notifA = await apiCall('/api/notifications', { jar: jarA });
    const notifB = await apiCall('/api/notifications', { jar: jarB });
    assert.equal((notifA.data as { notifications: unknown[] }).notifications.length, 1);
    assert.equal((notifB.data as { notifications: unknown[] }).notifications.length, 1);
    const notifBId = (notifB.data as { notifications: Array<{ id: string }> }).notifications[0].id;

    // Security checks:
    // 1. No public All Reports endpoint
    const allRep = await apiCall('/api/reports/all', { jar: jarA });
    assert.equal(allRep.status, 404);
    // 2. Student A cannot access Student B's report by ID
    const crossRep = await apiCall(`/api/reports/${foundReportId}`, { jar: jarA });
    assert.equal(crossRep.status, 404);
    // 3. Student B cannot access Student A's report by ID
    const crossRepB = await apiCall(`/api/reports/${lostReportId}`, { jar: jarB });
    assert.equal(crossRepB.status, 404);
    // 4. Student A cannot mark Student B's notification read
    const crossNotif = await apiCall(`/api/notifications/${notifBId}/read`, {
      method: 'PATCH',
      jar: jarA,
    });
    assert.equal(crossNotif.status, 404);
    // 5. Students cannot access Admin APIs
    const studentAdmin = await apiCall('/api/admin/stats', { jar: jarA });
    assert.equal(studentAdmin.status, 403);
    // 6. Cross-origin POST blocked
    const csrfBad = await apiCall('/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://evil.example.com' },
      body: { email: 'student.a@campus.edu', password: 'Password123' },
    });
    assert.equal(csrfBad.status, 403);

    // Verify Match exists for Student A and hides Student B's identity & private fields
    const matchesA = await apiCall('/api/matches', { jar: jarA });
    const matchListA = (matchesA.data as { matches: Array<{ id: string; similarityScore: number }> }).matches;
    assert.equal(matchListA.length, 1);
    const matchId = matchListA[0].id;
    assert.ok(matchListA[0].similarityScore >= 75);
    assert.equal(JSON.stringify(matchesA.data).includes('Student B'), false);
    assert.equal(JSON.stringify(matchesA.data).includes('student.b@campus.edu'), false);

    // Student A accepts participation and submits ownership verification claim
    const acceptA = await apiCall(`/api/matches/${matchId}/respond`, {
      method: 'POST',
      jar: jarA,
      body: { decision: 'ACCEPTED' },
    });
    assert.equal(acceptA.status, 200);

    const claimA = await apiCall(`/api/matches/${matchId}/claim`, {
      method: 'POST',
      jar: jarA,
      body: {
        verificationResponse: 'It has a blue metro transit pass and library receipt in the inner sleeve.',
      },
    });
    assert.equal(claimA.status, 200);
    assert.equal((claimA.data as { matchStatus: string }).matchStatus, 'UNDER_ADMIN_REVIEW');

    // Admin inspects match, approves (VERIFIED), then marks RETURNED
    const adminInspect = await apiCall(`/api/admin/matches/${matchId}`, { jar: adminJar });
    assert.equal(adminInspect.status, 200);
    const verifyRes = await apiCall(`/api/admin/matches/${matchId}/decision`, {
      method: 'POST',
      jar: adminJar,
      body: { decision: 'VERIFIED', reason: 'Private transit pass verification matched.' },
    });
    assert.equal(verifyRes.status, 200);

    const returnRes = await apiCall(`/api/admin/matches/${matchId}/decision`, {
      method: 'POST',
      jar: adminJar,
      body: { decision: 'RETURNED', reason: 'Item collected by owner at Campus Desk.' },
    });
    assert.equal(returnRes.status, 200);

    // Verify logout revokes session
    const logoutRes = await apiCall('/api/auth/logout', { method: 'POST', jar: jarA });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await apiCall('/api/reports', { jar: jarA });
    assert.equal(afterLogout.status, 401);

    console.log('   PASS: Full Two-Student + Admin verification, privacy isolation, and security checks passed.');
  } finally {
    server.close();
  }
}

async function main() {
  runTfIdfAndScoringTests();
  await runEndToEndFlowAndSecurityTests();
  console.log('All automated verification checks passed.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
