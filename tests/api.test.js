import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
let app;
const ADMIN_PASS = 'SuperSecureHackForgeMaster!2026';

test.before(async () => {
  const hash = await bcrypt.hash(ADMIN_PASS, 8);
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_key_for_hackforge_integration_suite_64chars_long';
  process.env.ADMIN_USERNAME = 'mayank';
  process.env.ADMIN_PASSWORD_HASH = hash;
  process.env.COOKIE_SECURE = 'false';

  if (process.env.TEST_MONGODB_URI) {
    process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
  } else {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
  }

  const { connectDB } = await import('../server/config/db.js');
  const { createApp } = await import('../server/app.js');
  await connectDB(process.env.MONGODB_URI);
  app = createApp();
});

test.after(async () => {
  const { disconnectDB } = await import('../server/config/db.js');
  await disconnectDB();
  if (mongod) await mongod.stop();
});

test('1. Frontend code never exposes admin credentials or secrets', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const scanDir = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) scanDir(full);
      else if (/\.(js|html|css)$/i.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        assert.equal(content.includes(ADMIN_PASS), false, `Secret leaked in ${full}`);
        assert.equal(content.includes('ADMIN_PASSWORD_HASH'), false, `Env name leaked in ${full}`);
        assert.equal(content.includes('mongodb+srv://'), false, `Mongo URI leaked in ${full}`);
      }
    }
  };
  scanDir(publicDir);
});

test('2-15. Full end-to-end security, isolation, intelligence, notifications, announcements & persistence', async () => {
  const adminAgent = request.agent(app);
  const sarthakAgent = request.agent(app);
  const rashiAgent = request.agent(app);
  const anonAgent = request.agent(app);

  // Unauthenticated admin access must fail with 401
  const unauthAdmin = await anonAgent.get('/api/admin/command-center');
  assert.equal(unauthAdmin.status, 401);

  // Invalid admin login fails
  const badAdmin = await adminAgent.post('/api/auth/admin/login').send({
    username: 'mayank',
    password: 'wrong-password',
  });
  assert.equal(badAdmin.status, 401);

  // Valid admin login succeeds
  const okAdmin = await adminAgent.post('/api/auth/admin/login').send({
    username: 'Mayank',
    password: ADMIN_PASS,
  });
  assert.equal(okAdmin.status, 200);
  assert.equal(okAdmin.body.data.role, 'admin');

  // Create Hackathon 1 (Tech Fiesta) with logo upload & 2 members
  // Valid minimal 1x1 PNG buffer
  const pngBuffer = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );

  const h1Res = await adminAgent
    .post('/api/admin/hackathons')
    .field('name', 'Tech Fiesta')
    .field('college', 'PICT Pune')
    .field('city', 'Pune')
    .field('teamName', 'Team Apex')
    .field('ideaTitle', 'SHIVAR')
    .field('startDate', new Date(Date.now() - 86400000).toISOString())
    .field('endDate', new Date(Date.now() + 7 * 86400000).toISOString())
    .field('mainDeadline', new Date(Date.now() + 5 * 86400000).toISOString())
    .field(
      'members',
      JSON.stringify([
        { firstName: 'Sarthak', fullName: 'Sarthak Patil', role: 'Backend' },
        { firstName: 'Sahil', fullName: 'Sahil Kulkarni', role: 'Frontend' },
      ])
    )
    .attach('logo', pngBuffer, 'logo.png');

  assert.equal(h1Res.status, 201);
  const h1 = h1Res.body.data.hackathon;
  const creds1 = h1Res.body.data.issuedCredentials;
  assert.equal(creds1.length, 2);
  assert.ok(h1.logoUrl.startsWith('/api/public/assets/'));

  // Logo image streams cleanly from MongoDB
  const logoRes = await anonAgent.get(h1.logoUrl);
  assert.equal(logoRes.status, 200);
  assert.equal(logoRes.headers['content-type'], 'image/png');

  // Create Hackathon 2 (CodeCraft) with member Rashi
  const h2Res = await adminAgent.post('/api/admin/hackathons').send({
    name: 'CodeCraft',
    college: 'COEP',
    teamName: 'Team Vector',
    ideaTitle: 'NIRDESH',
    startDate: new Date().toISOString(),
    endDate: new Date(Date.now() + 6 * 86400000).toISOString(),
    mainDeadline: new Date(Date.now() + 4 * 86400000).toISOString(),
    members: [{ firstName: 'Rashi', fullName: 'Rashi Verma', role: 'AI Lead' }],
  });
  assert.equal(h2Res.status, 201);
  const h2 = h2Res.body.data.hackathon;
  const rashiCred = h2Res.body.data.issuedCredentials[0];
  const sarthakCred = creds1.find((c) => c.firstName === 'sarthak');

  // Member login works repeatedly with same permanent code & normalized name
  const login1 = await sarthakAgent.post('/api/auth/member/login').send({
    hackathonId: h1._id,
    firstName: '  SARTHAK ',
    accessCode: sarthakCred.accessCode,
  });
  assert.equal(login1.status, 200);

  await sarthakAgent.post('/api/auth/member/logout');
  const login2 = await sarthakAgent.post('/api/auth/member/login').send({
    hackathonId: h1._id,
    firstName: 'sarthak',
    accessCode: sarthakCred.accessCode,
  });
  assert.equal(login2.status, 200);

  // Member CANNOT access Admin APIs
  const memberToAdmin = await sarthakAgent.get('/api/admin/command-center');
  assert.equal(memberToAdmin.status, 401);

  // Member CANNOT access ANOTHER hackathon's private workspace (strict isolation)
  const crossHack = await sarthakAgent.get(`/api/workspaces/${h2._id}/overview`);
  assert.equal(crossHack.status, 403);
  assert.equal(crossHack.body.error.code, 'HACKATHON_ISOLATION_FORBIDDEN');

  // Member from H1 CANNOT log into H2 with H1's code
  const crossLogin = await anonAgent.post('/api/auth/member/login').send({
    hackathonId: h2._id,
    firstName: 'sarthak',
    accessCode: sarthakCred.accessCode,
  });
  assert.equal(crossLogin.status, 401);

  // Admin creates projects in both hackathons
  const p1Res = await adminAgent.post(`/api/workspaces/${h1._id}/projects`).send({
    name: 'SHIVAR',
    category: 'AgriTech',
    deadline: new Date(Date.now() + 4 * 86400000).toISOString(),
  });
  assert.equal(p1Res.status, 201);
  const p1 = p1Res.body.data;

  const p2Res = await adminAgent.post(`/api/workspaces/${h2._id}/projects`).send({
    name: 'NIRDESH',
    category: 'Mobility',
    deadline: new Date(Date.now() + 3 * 86400000).toISOString(),
  });
  assert.equal(p2Res.status, 201);
  const p2 = p2Res.body.data;

  // Create Task A (critical, overdue) & Task B (depends on Task A)
  const tARes = await adminAgent.post(`/api/workspaces/${h1._id}/tasks`).send({
    projectId: p1._id,
    title: 'Implement buyer authentication',
    priority: 'critical',
    status: 'in_progress',
    estimatedHours: 6,
    assignees: [sarthakCred.memberId],
    deadline: new Date(Date.now() - 2 * 86400000).toISOString(), // 2 days overdue
  });
  assert.equal(tARes.status, 201);
  const tA = tARes.body.data;

  const tBRes = await adminAgent.post(`/api/workspaces/${h1._id}/tasks`).send({
    projectId: p1._id,
    title: 'Build buyer dashboard',
    priority: 'high',
    status: 'not_started',
    estimatedHours: 8,
    assignees: [sarthakCred.memberId],
    dependencies: [tA._id],
    deadline: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  assert.equal(tBRes.status, 201);
  const tB = tBRes.body.data;

  // Circular dependency prevention: Task A depending on Task B must fail!
  const circRes = await adminAgent.patch(`/api/workspaces/${h1._id}/tasks/${tA._id}`).send({
    dependencies: [tB._id],
  });
  assert.equal(circRes.status, 400);
  assert.equal(circRes.body.error.code, 'CIRCULAR_DEPENDENCY');

  // Create task in Hackathon 2 for Rashi
  const tCRes = await adminAgent.post(`/api/workspaces/${h2._id}/tasks`).send({
    projectId: p2._id,
    title: 'Road data integration',
    priority: 'medium',
    status: 'not_started',
    estimatedHours: 5,
    assignees: [rashiCred.memberId],
    deadline: new Date(Date.now() + 2 * 86400000).toISOString(),
  });
  assert.equal(tCRes.status, 201);

  // Verify Global Command Center aggregates both hackathons accurately
  const ccRes = await adminAgent.get('/api/admin/command-center');
  assert.equal(ccRes.status, 200);
  const cc = ccRes.body.data;
  assert.equal(cc.globalStats.totalHackathons, 2);
  assert.equal(cc.globalStats.totalTasks, 3);
  assert.equal(cc.globalStats.overdueTasks, 1);
  assert.equal(cc.pendingWork.length, 3);
  // Task A (critical + overdue + blocking Task B) must be #1 in Recommended Next Actions
  assert.equal(String(cc.recommendedActions[0]._id), String(tA._id));
  assert.ok(cc.recommendedActions[0].intelligence.reasons.some((r) => /Overdue/i.test(r)));

  // Announcements isolation: post in H1, verify absent in H2
  await adminAgent.post(`/api/workspaces/${h1._id}/announcements`).send({
    title: 'Final PPT review at 6 PM',
    message: 'All SHIVAR slides ready.',
    priority: 'urgent',
    isPinned: true,
  });
  await rashiAgent.post('/api/auth/member/login').send({
    hackathonId: h2._id,
    firstName: 'rashi',
    accessCode: rashiCred.accessCode,
  });
  const h2Overview = await rashiAgent.get(`/api/workspaces/${h2._id}/overview`);
  assert.equal(h2Overview.body.data.announcements.length, 0);

  // Notifications isolation & unread counts
  const sarthakNotifs = await sarthakAgent.get('/api/notifications');
  assert.equal(sarthakNotifs.status, 200);
  assert.ok(sarthakNotifs.body.data.unreadCount >= 2); // Task assignments + announcement
  assert.equal(
    sarthakNotifs.body.data.notifications.every((n) => String(n.hackathonId) === String(h1._id)),
    true
  );

  // Sarthak completes Task A -> unblocks Task B & notifies admin
  const completeRes = await sarthakAgent.patch(`/api/workspaces/${h1._id}/tasks/${tA._id}`).send({
    status: 'completed',
    actualHours: 6,
  });
  assert.equal(completeRes.status, 200);

  // Mark all notifications read for Sarthak
  const markAll = await sarthakAgent.post('/api/notifications/read-all').send({});
  assert.equal(markAll.body.data.unreadCount, 0);

  // Revoke Sarthak's credential -> subsequent login MUST fail with 403
  const revokeRes = await adminAgent.post(`/api/admin/members/${sarthakCred.memberId}/revoke`).send({});
  assert.equal(revokeRes.status, 200);
  const revokedLogin = await anonAgent.post('/api/auth/member/login').send({
    hackathonId: h1._id,
    firstName: 'sarthak',
    accessCode: sarthakCred.accessCode,
  });
  assert.equal(revokedLogin.status, 403);
  assert.equal(revokedLogin.body.error.code, 'ACCESS_REVOKED');

  // Credentials API never exposes accessCodeHash
  const credList = await adminAgent.get('/api/admin/credentials');
  assert.equal(credList.status, 200);
  for (const c of credList.body.data) {
    assert.equal(c.accessCodeHash, undefined);
    assert.equal(c.accessCode, undefined);
  }
});
