import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDb, migrate } from '../src/db.js';
import { effectiveOpen, rankTeams, voteSchema } from '../src/voting.js';

test('competition ranks share a place and skip the places occupied by a tie', () => {
  const teams = [{ number: 4, totalScore: 0 }, { number: 2, totalScore: 12 }, { number: 3, totalScore: 4 }, { number: 1, totalScore: 12 }];
  assert.deepEqual(rankTeams(teams).map(({ number, rank }) => [number, rank]), [[1, 1], [2, 1], [3, 3], [4, 4]]);
  assert.equal(teams[0].number, 4);
});

test('one team is enough; ratings must be distinct and integer 1–5', () => {
  const valid = rating => ({ deviceToken: randomUUID(), ratings: [{ teamId: 1, rating }] });
  for (const rating of [1, 5]) assert(voteSchema.safeParse(valid(rating)).success);
  for (const rating of [0, 6, 1.5, '5', null]) assert(!voteSchema.safeParse(valid(rating)).success);
  const entry = valid(5);
  for (const ratings of [[], [...entry.ratings, ...entry.ratings]]) assert(!voteSchema.safeParse({ ...entry, ratings }).success);
});

test('voting stops at the exact deadline and requires a deadline', () => {
  const deadline = '2026-12-25T10:00:00.000Z';
  const row = { voting_open: true, voting_deadline: deadline };
  const at = Date.parse(deadline);
  assert(effectiveOpen(row, at - 1));
  assert(!effectiveOpen(row, at));
  assert(!effectiveOpen({ ...row, voting_open: false }, at - 1));
  assert(!effectiveOpen({ ...row, voting_deadline: null }, at - 1));
});

test('SQLite HTTP workflow: auth, validation, concurrent votes, ranking, deadline and lock', async t => {
  const config = loadConfig({ DATABASE_URL: 'sqlite::memory:', ADMIN_PASSWORD: 'test-admin-password' });
  const db = openDb(config.databaseUrl);
  t.after(() => db.destroy());
  await migrate(db);
  const app = await createApp(db, config);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = (route, method = 'GET', body, token) => fetch(base + route, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body)
  });
  const ballot = (teamId, rating, deviceToken = randomUUID()) => ({ deviceToken, ratings: [{ teamId, rating }] });
  const vote = payload => request('/public/votes', 'POST', payload);
  const event = await (await request('/public/event')).json();
  assert.deepEqual(event.teams.map(team => team.number), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(event.state, 'not-started');
  assert.equal((await vote(ballot(1, 5))).status, 403);
  assert.equal((await request('/admin/settings')).status, 401);
  const login = await request('/admin/login', 'POST', { username: 'admin', password: 'test-admin-password' });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const patch = body => request('/admin/settings', 'PATCH', body, token);
  assert.equal((await patch({ votingOpen: true })).status, 400);
  assert.equal((await patch({ votingOpen: true, votingDeadline: new Date(Date.now() + 60_000).toISOString() })).status, 200);
  assert.equal((await vote(ballot(1, 1.5))).status, 400);
  assert.equal((await vote(ballot(99, 5))).status, 400);
  const one = ballot(1, 3);
  const results = await Promise.all([vote(one), vote(one), vote(ballot(1, 2)), vote(ballot(2, 5)), vote(ballot(3, 1))]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 201, 201, 201, 409]);
  assert.equal((await results.find(r => r.status === 409).json()).code, 'ALREADY_VOTED');
  const scores = await request('/public/leaderboard');
  assert.equal(scores.headers.get('x-total-submissions'), '4');
  assert.deepEqual((await scores.json()).slice(0, 4).map(r => [r.teamId, r.totalScore, r.ratingCount, r.rank]), [[1, 5, 2, 1], [2, 5, 1, 1], [3, 1, 1, 3], [4, 0, 0, 4]]);
  assert.equal((await patch({ votingDeadline: new Date(Date.now() - 1).toISOString() })).status, 200);
  assert.equal((await vote(ballot(1, 5))).status, 403);
  assert.equal((await vote(one)).status, 409, 'retry of a recorded ballot is identifiable after close');
  assert.equal((await patch({ votingDeadline: new Date(Date.now() + 60_000).toISOString() })).status, 200);
  assert.equal((await vote(ballot(1, 5))).status, 201);
  assert.equal((await patch({ votingOpen: false })).status, 200);
  assert.equal((await vote(ballot(1, 5))).status, 403);
});
