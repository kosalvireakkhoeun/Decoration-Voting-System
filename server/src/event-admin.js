import { z } from 'zod';
import QRCode from 'qrcode';
import { HttpError } from './http.js';
import { readSettings, settingsSnapshot, statsView } from './voting.js';

const patchSettings = z.strictObject({
  title: z.string().trim().min(1).max(120).optional(),
  votingOpen: z.boolean().optional(),
  votingDeadline: z.iso.datetime({ offset: true }).nullable().optional()
}).refine(body => Object.keys(body).length > 0, 'Provide a setting to update.');
const view = async db => {
  const row = await readSettings(db);
  return { ...settingsSnapshot(row), votingEnabled: Boolean(row.voting_open) };
};

export function addEventAdminRoutes(router, db, config, changed) {
  router.get('/settings', async (_req, res) => res.json(await view(db)));
  router.patch('/settings', async (req, res) => {
    const { title, votingOpen, votingDeadline } = patchSettings.parse(req.body);
    await db.transaction(async tx => {
      const row = await readSettings(tx, true);
      const deadline = votingDeadline === undefined ? row.voting_deadline : votingDeadline === null ? null : new Date(votingDeadline).toISOString();
      if (votingOpen === true && (!deadline || new Date(deadline).getTime() <= Date.now())) throw new HttpError(400, 'Set a future deadline before opening voting.');
      await tx('settings').where({ id: 1 }).update({
        ...(title !== undefined ? { title } : {}), ...(votingOpen !== undefined ? { voting_open: votingOpen } : {}),
        ...(votingDeadline !== undefined ? { voting_deadline: deadline } : {})
      });
    });
    changed('settings');
    res.json(await view(db));
  });
  router.get('/share', async (_req, res) => {
    const publicUrl = `${config.publicBaseUrl}/vote`;
    res.json({ publicUrl, qrDataUrl: await QRCode.toDataURL(publicUrl, { width: 384, margin: 3, errorCorrectionLevel: 'M' }) });
  });
  router.get('/stats', async (_req, res) => res.json(await statsView(db)));
}
