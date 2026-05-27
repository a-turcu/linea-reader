import { config } from 'dotenv';
config({ path: '.env.local' });
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL, { max: 1 });

console.log('1. Dropping translation_records...');
await sql`DROP TABLE IF EXISTS translation_records`;
console.log('   OK');

console.log('2. Removing translation_hidden from user_books...');
await sql`ALTER TABLE user_books DROP COLUMN IF EXISTS translation_hidden`;
console.log('   OK');

console.log('3. Dropping old word_encounters columns...');
const cols = ['encounter_timestamps','hover_count','hover_timestamps','lookup_timestamps','correction_count','frequency_tier','manual_adjustment','sightings'];
for (const col of cols) {
  await sql`ALTER TABLE word_encounters DROP COLUMN IF EXISTS ${sql(col)}`;
  console.log('   dropped', col);
}

console.log('\nVerification:');
const remaining = await sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'word_encounters' AND table_schema = 'public' ORDER BY ordinal_position`;
console.log('word_encounters:', remaining.map(c => c.column_name).join(', '));

const tbl = await sql`SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'translation_records')`;
console.log('translation_records exists:', tbl[0].exists);

const h = await sql`SELECT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'user_books' AND column_name = 'translation_hidden')`;
console.log('translation_hidden exists:', h[0].exists);

await sql.end();
