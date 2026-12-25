export async function up(db) {
  await db.schema.createTable('teams', table => {
    table.increments('id');
    table.integer('number').notNullable().unique().checkBetween([1, 7]);
    table.string('name', 80).notNullable();
  });
  await db.schema.createTable('photos', table => {
    table.increments('id');
    table.integer('team_id').notNullable().references('teams.id').onDelete('CASCADE');
    table.string('file_path').notNullable().unique();
    table.string('thumbnail_path').notNullable().unique();
    table.integer('sort_order').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(db.fn.now());
    table.index(['team_id', 'sort_order']);
  });
  await db.schema.createTable('votes', table => {
    table.increments('id');
    table.string('device_token', 36).notNullable().unique();
    table.timestamp('created_at').notNullable().defaultTo(db.fn.now());
    table.string('user_agent', 512);
  });
  await db.schema.createTable('vote_ratings', table => {
    table.increments('id');
    table.integer('vote_id').notNullable().references('votes.id').onDelete('CASCADE');
    table.integer('team_id').notNullable().references('teams.id').onDelete('CASCADE');
    table.integer('rating').notNullable().checkBetween([1, 5]);
    table.unique(['vote_id', 'team_id']);
    table.index('team_id');
  });
  await db.schema.createTable('settings', table => {
    table.integer('id').primary().checkPositive().checkBetween([1, 1]);
    table.boolean('voting_open').notNullable().defaultTo(false);
    table.timestamp('voting_deadline', { useTz: true });
    table.string('title', 120).notNullable();
  });
  // Seed once, atomically with the migration. Deploys never overwrite admin edits.
  await db('teams').insert(Array.from({ length: 7 }, (_, i) => ({ number: i + 1, name: `Group ${i + 1}` })));
  await db('settings').insert({ id: 1, title: 'Decoration Voting' });
}

export async function down(db) {
  for (const table of ['vote_ratings', 'votes', 'photos', 'teams', 'settings']) await db.schema.dropTable(table);
}
