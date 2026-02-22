import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

// NOTE: This connects as the Postgres superuser, which bypasses RLS policies.
// Authorization is enforced at the application level in server actions (actions.ts),
// which verify the user via Supabase Auth and scope all queries with user.id.
// The RLS policies in 001_rls_policies.sql document intended access patterns
// but are not the primary security boundary.

const globalForDb = globalThis as unknown as { db: ReturnType<typeof drizzle> }

export const db = globalForDb.db ?? drizzle(postgres(process.env.DATABASE_URL!), { schema })

if (process.env.NODE_ENV !== 'production') globalForDb.db = db
