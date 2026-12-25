import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Worker } from 'node:worker_threads';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { HttpError } from './http.js';

const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const heifExtension = /\.(heic|heif)$/i;
const heifTypes = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence', 'application/octet-stream']);
const maxPixels = 40_000_000;
let heifBusy = false;

async function convertHeif(bytes) {
  if (heifBusy) throw new HttpError(503, 'Another HEIC image is being processed. Please try again.', 'IMAGE_PROCESSING_BUSY');
  heifBusy = true;
  let worker, timer;
  try {
    const input = Uint8Array.from(bytes);
    worker = new Worker(new URL('./heif-worker.js', import.meta.url), {
      workerData: { bytes: input, maxPixels }, transferList: [input.buffer], execArgv: []
    });
    return await new Promise((resolve, reject) => {
      worker.once('message', result => resolve(Buffer.from(result)));
      worker.once('error', reject);
      worker.once('exit', () => reject(new Error('HEIF decoder exited')));
      timer = setTimeout(() => reject(new Error('HEIF decode timed out')), 20_000);
    });
  } finally {
    clearTimeout(timer);
    try { await worker?.terminate(); } finally { heifBusy = false; }
  }
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 8, fields: 0 },
  fileFilter(_req, file, cb) {
    const valid = heifExtension.test(file.originalname) ? heifTypes.has(file.mimetype) : mime[extname(file.originalname).toLowerCase()] === file.mimetype;
    cb(valid ? null : new HttpError(415, 'Use JPG, PNG, WebP, HEIC, or HEIF images.'), valid);
  }
}).array('photos', 8);
const id = z.coerce.number().int().positive().max(2147483647);
const name = z.object({ name: z.string().trim().min(1).max(80) });
const order = z.object({ orderedPhotoIds: z.array(z.number().int().positive()).max(50) });
const photoList = (db, teamId) => db('photos').where('team_id', teamId).orderBy(['sort_order', 'id']);
const photoView = (row, storage) => ({ id: row.id, url: storage.getPublicUrl(row.file_key), thumbnailUrl: storage.getPublicUrl(row.thumb_key) });

export async function teamList(db, storage) {
  const teams = await db('teams').orderBy('number');
  const photos = await db('photos').orderBy(['sort_order', 'id']);
  return teams.map(team => ({ ...team, photos: photos.filter(photo => photo.team_id === team.id).map(photo => photoView(photo, storage)) }));
}

export function addPhotoRoutes(router, db, storage, changed = () => {}) {
  const remove = async keys => {
    await Promise.all(keys.map(async key => {
      try { await storage.deleteObject(key); }
      catch (error) { console.error('Could not remove R2 object:', key, error.name); }
    }));
  };
  const lockTeam = async (tx, teamId) => {
    const team = await tx('teams').where({ id: teamId }).forUpdate().first();
    if (!team) throw new HttpError(404, 'Team not found.');
  };
  router.get('/teams', async (_req, res) => res.json(await teamList(db, storage)));
  router.patch('/teams/:id', async (req, res) => {
    const [team] = await db('teams').where({ id: id.parse(req.params.id) }).update(name.parse(req.body)).returning('*');
    if (!team) throw new HttpError(404, 'Team not found.');
    changed('settings', 'leaderboard');
    res.json(team);
  });
  router.post('/teams/:id/photos', upload, async (req, res) => {
    const teamId = id.parse(req.params.id);
    if (!req.files?.length) throw new HttpError(400, 'Choose at least one photo.');
    const team = await db('teams').where({ id: teamId }).first('number');
    if (!team) throw new HttpError(404, 'Team not found.');
    const attemptedKeys = [];
    let rows;
    try {
      for (const file of req.files) {
        const key = `teams/${team.number}/${randomUUID()}`;
        const pair = [`${key}.webp`, `${key}_thumb.webp`];
        let full, thumb;
        try {
          if (heifExtension.test(file.originalname)) full = await convertHeif(file.buffer);
          else {
            const image = sharp(file.buffer, { limitInputPixels: maxPixels });
            const metadata = await image.metadata();
            if (`image/${metadata.format}` !== file.mimetype) throw new Error('Image format mismatch');
            full = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
          }
          thumb = await sharp(full).resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        } catch (error) {
          if (error instanceof HttpError) throw error;
          throw new HttpError(415, 'One photo could not be decoded. Choose a valid JPG, PNG, WebP, HEIC, or HEIF up to 40 megapixels.');
        }
        attemptedKeys.push(...pair);
        try {
          await storage.uploadImage(full, pair[0], 'image/webp');
          await storage.uploadImage(thumb, pair[1], 'image/webp');
        } catch (error) {
          console.error('R2 upload failed:', error.name);
          throw new HttpError(503, 'Image storage is unavailable. Please try again.', 'STORAGE_UNAVAILABLE');
        }
      }
      rows = await db.transaction(async tx => {
        await lockTeam(tx, teamId);
        const existing = await photoList(tx, teamId);
        if (existing.length + req.files.length > 50) throw new HttpError(400, 'A team can have up to 50 photos.');
        const next = (existing.at(-1)?.sort_order ?? -1) + 1;
        return tx('photos').insert(req.files.map((_, i) => ({ team_id: teamId, file_key: attemptedKeys[2 * i], thumb_key: attemptedKeys[2 * i + 1], sort_order: next + i }))).returning('*');
      });
    } catch (error) { await remove(attemptedKeys); throw error; }
    changed('settings');
    res.status(201).json(rows.map(photo => photoView(photo, storage)));
  });
  router.delete('/photos/:id', async (req, res) => {
    const photoId = id.parse(req.params.id);
    const photo = await db('photos').where({ id: photoId }).first();
    if (!photo) throw new HttpError(404, 'Photo not found.');
    // Keys are immutable; don't hold a database connection while waiting for R2.
    await remove([photo.file_key, photo.thumb_key]);
    await db.transaction(async tx => {
      await lockTeam(tx, photo.team_id);
      const deleted = await tx('photos').where({ id: photoId }).del();
      if (!deleted) throw new HttpError(404, 'Photo not found.');
    });
    changed('settings');
    res.status(204).end();
  });
  router.delete('/teams/:id/photos', async (req, res) => {
    const teamId = id.parse(req.params.id);
    const photos = await db.transaction(async tx => {
      await lockTeam(tx, teamId);
      return tx('photos').where({ team_id: teamId }).del().returning(['file_key', 'thumb_key']);
    });
    changed('settings');
    await remove(photos.flatMap(photo => [photo.file_key, photo.thumb_key]));
    res.status(204).end();
  });
  router.patch('/teams/:id/photos/reorder', async (req, res) => {
    const teamId = id.parse(req.params.id);
    const { orderedPhotoIds } = order.parse(req.body);
    const photos = await db.transaction(async tx => {
      await lockTeam(tx, teamId);
      const existing = await photoList(tx, teamId);
      const set = new Set(orderedPhotoIds);
      if (existing.length !== orderedPhotoIds.length || set.size !== existing.length || existing.some(photo => !set.has(photo.id))) {
        throw new HttpError(400, 'Include each current photo once. Refresh if the team changed.');
      }
      for (const [sortOrder, photoId] of orderedPhotoIds.entries()) await tx('photos').where({ id: photoId }).update({ sort_order: sortOrder });
      return photoList(tx, teamId);
    });
    changed('settings');
    res.json(photos.map(photo => photoView(photo, storage)));
  });
}
