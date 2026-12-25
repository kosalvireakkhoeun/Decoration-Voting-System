export async function up(db) {
  await db.schema.alterTable('photos', table => {
    table.renameColumn('file_path', 'file_key');
    table.renameColumn('thumbnail_path', 'thumb_key');
  });
  // Existing PostgreSQL deployments keep photo IDs/order. Copy their objects to
  // these keys before switching traffic (see the README).
  await db.raw(`UPDATE photos AS p SET
    file_key = 'teams/' || t.number || '/' || p.file_key,
    thumb_key = 'teams/' || t.number || '/' || replace(p.thumb_key, '-thumb.webp', '_thumb.webp')
    FROM teams AS t WHERE t.id = p.team_id`);
}

export async function down(db) {
  await db.raw(`UPDATE photos SET
    file_key = regexp_replace(file_key, '^teams/[0-9]+/', ''),
    thumb_key = replace(regexp_replace(thumb_key, '^teams/[0-9]+/', ''), '_thumb.webp', '-thumb.webp')`);
  await db.schema.alterTable('photos', table => {
    table.renameColumn('file_key', 'file_path');
    table.renameColumn('thumb_key', 'thumbnail_path');
  });
}
