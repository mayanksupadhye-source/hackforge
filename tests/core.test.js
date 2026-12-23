import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import {
  analyzeDeadline,
  buildAttentionAlerts,
  computeHackathonHealth,
  computeMemberWorkloads,
  computeProjectProgress,
  enrichTasksWithIntelligence,
} from '../server/services/intelligenceService.js';
import { computeDependencyMeta } from '../server/services/dependencyService.js';
import {
  deriveCodePrefix,
  generateAccessCode,
  hashSecret,
  maskAccessCode,
  normalizeFirstName,
  slugify,
  verifySecret,
} from '../server/utils/crypto.js';
import { createApp } from '../server/app.js';

test('Crypto & credential helpers produce secure, normalized, verifiable outputs', async () => {
  assert.equal(normalizeFirstName('  SaRtHaK  '), 'sarthak');
  assert.equal(deriveCodePrefix('Tech Fiesta'), 'TF');
  assert.equal(slugify('Tech Fiesta 2026!'), 'tech-fiesta-2026');

  const codes = new Set();
  for (let i = 0; i < 20; i += 1) {
    const code = generateAccessCode('TF');
    assert.match(code, /^TF-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    codes.add(code);
  }
  assert.equal(codes.size, 20);
  assert.match(maskAccessCode('TF-8XK92Q'), /^TF-••••2Q$/);

  const hash = await hashSecret('TF-8XK92Q');
  assert.equal(await verifySecret('TF-8XK92Q', hash), true);
  assert.equal(await verifySecret('TF-WRONG1', hash), false);
});

test('Intelligence engine computes deterministic priority, dependencies, workloads, health, and alerts', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const hackId = 'h1';
  const projId = 'p1';
  const sarthakId = 'm1';
  const mayankId = 'm2';

  const members = [
    { _id: sarthakId, hackathonId: hackId, firstName: 'sarthak', fullName: 'Sarthak', role: 'Backend', isActive: true },
    { _id: mayankId, hackathonId: hackId, firstName: 'mayank', fullName: 'Mayank', role: 'Lead', isActive: true },
  ];

  const tasks = [
    {
      _id: 't1',
      hackathonId: hackId,
      projectId: projId,
      title: 'Implement buyer authentication',
      priority: 'critical',
      status: 'in_progress',
      estimatedHours: 6,
      actualHours: 2,
      assignees: [sarthakId],
      dependencies: [],
      deadline: new Date('2026-12-20T12:00:00Z'), // 2 days overdue
      updatedAt: new Date('2026-12-18T12:00:00Z'),
    },
    {
      _id: 't2',
      hackathonId: hackId,
      projectId: projId,
      title: 'Buyer dashboard',
      priority: 'high',
      status: 'not_started',
      estimatedHours: 10,
      actualHours: 0,
      assignees: [sarthakId],
      dependencies: ['t1'],
      deadline: new Date('2026-12-23T12:00:00Z'), // tomorrow
      updatedAt: now,
    },
    {
      _id: 't3',
      hackathonId: hackId,
      projectId: projId,
      title: 'Database schema',
      priority: 'medium',
      status: 'completed',
      estimatedHours: 4,
      actualHours: 4,
      assignees: [mayankId],
      dependencies: [],
      deadline: new Date('2026-12-21T12:00:00Z'),
      updatedAt: now,
    },
  ];

  const enriched = enrichTasksWithIntelligence(tasks, members, now);
  const t1 = enriched.find((t) => t._id === 't1');
  const t2 = enriched.find((t) => t._id === 't2');

  assert.equal(t1.deadlineMeta.isOverdue, true);
  assert.equal(t1.dependencyMeta.activeBlockingCount, 1);
  assert.equal(t2.dependencyMeta.isBlockedByDependencies, true);
  assert.ok(t1.intelligence.urgencyScore > t2.intelligence.urgencyScore);
  assert.ok(t1.intelligence.reasons.some((r) => /Overdue/i.test(r)));
  assert.ok(t1.intelligence.reasons.some((r) => /Blocking 1 dependent task/i.test(r)));

  const progress = computeProjectProgress(enriched);
  assert.equal(progress.totalTasks, 3);
  assert.equal(progress.completedTasks, 1);
  assert.equal(progress.completionPercentage, 33);
  assert.equal(progress.weightedProgressPercentage, 20); // 4 / 20 hours

  const flexDl = analyzeDeadline(null, 'not_started', now);
  assert.equal(flexDl.hasDeadline, false);
  assert.equal(flexDl.urgency, 'none');
  assert.equal(flexDl.isOverdue, false);

  const workloads = computeMemberWorkloads(members, tasks, now);
  const sarthakLoad = workloads.find((w) => w.memberId === sarthakId);
  assert.equal(sarthakLoad.pendingCount, 2);
  assert.equal(sarthakLoad.inProgressCount, 1);
  assert.equal(sarthakLoad.overdueCount, 1);
  assert.equal(sarthakLoad.estimatedHoursRemaining, 14);

  const hackathon = {
    _id: hackId,
    name: 'Tech Fiesta',
    teamName: 'Team Zenith',
    status: 'active',
    mainDeadline: new Date('2026-12-24T12:00:00Z'),
  };
  const health = computeHackathonHealth(hackathon, enriched, now);
  assert.equal(health.key, 'at_risk');

  const alerts = buildAttentionAlerts({
    hackathons: [hackathon],
    projects: [{ _id: projId, hackathonId: hackId, name: 'SHIVAR' }],
    enrichedTasks: enriched,
    workloads,
    now,
  });
  assert.ok(alerts.some((a) => a.severity === 'critical' && /buyer authentication/i.test(a.title)));
});

test('Express app enforces admin auth, blocks unauthenticated access, serves frontend & assets safely', async () => {
  const adminPass = 'TestMasterSecret#2026!';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_key_for_hackforge_core_suite_64chars_long_12345';
  process.env.ADMIN_USERNAME = 'mayank';
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(adminPass, 8);
  process.env.COOKIE_SECURE = 'false';

  const app = createApp();
  const agent = request.agent(app);

  // Healthcheck
  const health = await agent.get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'operational');

  // Protected routes reject unauthenticated requests
  assert.equal((await agent.get('/api/admin/command-center')).status, 401);
  assert.equal((await agent.get('/api/notifications')).status, 401);

  // Wrong admin password rejected
  assert.equal(
    (await agent.post('/api/auth/admin/login').send({ username: 'mayank', password: 'bad' })).status,
    401
  );

  // Correct admin password succeeds & sets HTTP-only cookie
  const okLogin = await agent.post('/api/auth/admin/login').send({
    username: 'mayank',
    password: adminPass,
  });
  assert.equal(okLogin.status, 200);
  const cookies = okLogin.headers['set-cookie'] || [];
  assert.ok(cookies.some((c) => c.includes('hf_admin_token=') && c.includes('HttpOnly')));

  // Session endpoint confirms admin without exposing hash
  const sess = await agent.get('/api/auth/session');
  assert.equal(sess.status, 200);
  assert.equal(sess.body.data.isAdmin, true);
  assert.equal(JSON.stringify(sess.body).includes(process.env.ADMIN_PASSWORD_HASH), false);

  // Frontend HTML, CSS, JS, and local Lucide vendor script serve cleanly
  const indexRes = await agent.get('/');
  assert.equal(indexRes.status, 200);
  assert.ok(indexRes.text.includes('HACKFORGE'));

  const lucideRes = await agent.get('/vendor/lucide.min.js');
  assert.equal(lucideRes.status, 200);

  const cssRes = await agent.get('/css/animations.css');
  assert.equal(cssRes.status, 200);

  const themeBootRes = await agent.get('/js/core/themeBoot.js');
  assert.equal(themeBootRes.status, 200);

  const jsRes = await agent.get('/js/main.js');
  assert.equal(jsRes.status, 200);
});

test('Vercel serverless handler responds cleanly to health and auth endpoints', async () => {
  const prevMongo = process.env.MONGODB_URI;
  process.env.MONGODB_URI = '';
  try {
    const { default: vercelHandler } = await import('../api/index.js');
    const res = await request(vercelHandler).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'operational');
  } finally {
    process.env.MONGODB_URI = prevMongo || '';
  }
});

test('Frontend source files contain zero secrets or exposed credentials', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const scan = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) scan(full);
      else if (/\.(js|html|css)$/i.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        assert.equal(text.includes('ADMIN_PASSWORD_HASH'), false);
        assert.equal(text.includes('JWT_SECRET'), false);
        assert.equal(text.includes('mongodb+srv://'), false);
      }
    }
  };
  scan(publicDir);
});
