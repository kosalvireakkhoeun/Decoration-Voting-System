import express from 'express';
import { z } from 'zod';
import { limit } from './auth.js';
import { HttpError } from './http.js';
import { teamList } from './photos.js';

const deviceTokenSchema = z.uuid().transform(value => value.toLowerCase());
export const voteSchema = z.object({
  deviceToken: deviceTokenSchema,
  ratings: z.array(z.object({ teamId: z.number().int().positive().max(2147483647), rating: z.number().int().min(1).max(5) })).min(1).max(7)
    .refine(items => new Set(items.map(i => i.teamId)).size === items.length, 'Rate each team at most once.')
});
export const readSettings = (db, lock = false) => {
  const query = db('settings').where({ id: 1 }).first();
  return lock ? query.forUpdate() : query;
};
export const effectiveOpen = (row, now) => Boolean(row.voting_open && row.voting_deadline && now < new Date(row.voting_deadline).getTime());
export function settingsSnapshot(row) {
  const now = Date.now();
  const deadline = row.voting_deadline ? new Date(row.voting_deadline).toISOString() : null;
  const votingOpen = effectiveOpen(row, now);
  return { title: row.title, votingOpen, deadline, serverTime: new Date(now).toISOString(), state: votingOpen ? 'open' : deadline ? 'closed' : 'not-started' };
}
export async function eventView(db, storage) {
  const teams = await teamList(db, storage);
  const row = await readSettings(db);
  return { ...settingsSnapshot(row), votingEnabled: Boolean(row.voting_open), teams: teams.map(team => ({ ...team, photos: team.photos.map(p => p.url), thumbnails: team.photos.map(p => p.thumbnailUrl) })) };
}

export function rankTeams(rows) {
  const ordered = [...rows].sort((a, b) => b.totalScore - a.totalScore || a.number - b.number);
  let rank = 0;
  return ordered.map((row, index) => {
    if (index === 0 || ordered[index - 1].totalScore !== row.totalScore) rank = index + 1;
    return { ...row, rank };
  });
}
export async function standings(db) {
  const rows = await db('teams as t').leftJoin('vote_ratings as r', 'r.team_id', 't.id')
    .select('t.id as teamId', 't.number', 't.name').sum({ totalScore: 'r.rating' }).count({ ratingCount: 'r.id' }).groupBy('t.id', 't.number', 't.name');
  return rankTeams(rows.map(row => ({ ...row, totalScore: Number(row.totalScore), ratingCount: Number(row.ratingCount) })));
}
export async function statsView(db) {
  // A read-committed transaction would allow a commit between the two reads.
  return db.transaction(async tx => ({
    totalSubmissions: Number((await tx('votes').count({ count: 'id' }).first()).count),
    leaderboard: await standings(tx)
  }), { isolationLevel: 'repeatable read', readOnly: true });
}

export function publicRouter(db, storage, changed = () => {}) {
  const router = express.Router();
  router.get('/event', async (_req, res) => res.json(await eventView(db, storage)));
  router.get('/leaderboard', async (_req, res) => {
    const stats = await statsView(db);
    res.set('X-Total-Submissions', String(stats.totalSubmissions));
    res.json(stats.leaderboard);
  });
  router.post('/votes/status', async (req, res) => {
    const { deviceToken } = z.object({ deviceToken: deviceTokenSchema }).parse(req.body);
    const vote = await db('votes').where({ device_token: deviceToken }).first('id');
    res.set('Cache-Control', 'no-store').json({ submitted: Boolean(vote) });
  });
  router.post('/votes', limit({ max: 3000, windowMs: 60_000, message: 'Voting is busy. Try again in a minute.' }), async (req, res) => {
    const { deviceToken, ratings } = voteSchema.parse(req.body);
    const duplicate = () => new HttpError(409, 'A vote from this device has already been recorded. Thank you!', 'ALREADY_VOTED');
    await db.transaction(async tx => {
      // PostgreSQL serializes vote acceptance with lock/deadline changes on this row.
      const settings = await readSettings(tx, true);
      if (await tx('votes').where({ device_token: deviceToken }).first('id')) throw duplicate();
      const teams = await tx('teams').whereIn('id', ratings.map(rating => rating.teamId)).select('id');
      if (teams.length !== ratings.length) throw new HttpError(400, 'One or more teams do not exist.', 'INVALID_TEAM');
      if (!effectiveOpen(settings, Date.now())) throw new HttpError(403, 'Voting is not open right now.', 'VOTING_CLOSED');
      const [vote] = await tx('votes').insert({ device_token: deviceToken, user_agent: req.get('user-agent')?.slice(0, 512) || null })
        .onConflict('device_token').ignore().returning('id');
      if (!vote) throw duplicate();
      await tx('vote_ratings').insert(ratings.map(rating => ({ vote_id: vote.id, team_id: rating.teamId, rating: rating.rating })));
    });
    changed('leaderboard');
    res.status(201).json({ message: 'Thanks for voting!' });
  });
  return router;
}
