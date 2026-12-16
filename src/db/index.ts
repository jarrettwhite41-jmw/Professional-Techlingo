import path from "path";
import { Pool } from "pg";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { seedInitialData } from "./seed";

export type AppDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS user_profile (
  id SERIAL PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Learner',
  xp INTEGER NOT NULL DEFAULT 0,
  daily_xp INTEGER NOT NULL DEFAULT 0,
  daily_xp_goal INTEGER NOT NULL DEFAULT 50,
  streak_days INTEGER NOT NULL DEFAULT 1,
  last_active_date TEXT NOT NULL DEFAULT '',
  hearts INTEGER NOT NULL DEFAULT 5,
  max_hearts INTEGER NOT NULL DEFAULT 5,
  hearts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  tts_voice TEXT NOT NULL DEFAULT 'alloy',
  preferred_model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  domain TEXT NOT NULL,
  target_persona TEXT NOT NULL,
  target_audience TEXT NOT NULL,
  accent_token TEXT NOT NULL DEFAULT 'emerald',
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS course_sources (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  title TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT '',
  raw_text TEXT NOT NULL,
  chunks JSONB NOT NULL DEFAULT '[]'::jsonb,
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS units (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  layman_hook TEXT NOT NULL,
  technical_goal TEXT NOT NULL,
  source_excerpt TEXT NOT NULL DEFAULT '',
  is_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  stage1_completed BOOLEAN NOT NULL DEFAULT FALSE,
  stage2_completed BOOLEAN NOT NULL DEFAULT FALSE,
  stage3_completed BOOLEAN NOT NULL DEFAULT FALSE,
  checkpoint_passed BOOLEAN NOT NULL DEFAULT FALSE,
  mastery_score INTEGER NOT NULL DEFAULT 0,
  stage1_data JSONB,
  stage2_data JSONB,
  stage3_data JSONB,
  pimsleur_data JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lexicon_terms (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  term TEXT NOT NULL,
  phonetic_hint TEXT NOT NULL DEFAULT '',
  layman_equivalent TEXT NOT NULL,
  technical_definition TEXT NOT NULL,
  pro_usage_example TEXT NOT NULL,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days INTEGER NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  mastery_level INTEGER NOT NULL DEFAULT 0,
  next_review_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS practice_sessions (
  id SERIAL PRIMARY KEY,
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  mode TEXT NOT NULL,
  xp_earned INTEGER NOT NULL DEFAULT 0,
  accuracy_score INTEGER NOT NULL DEFAULT 0,
  terminology_score INTEGER NOT NULL DEFAULT 0,
  fluency_score INTEGER NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

declare global {
  var __techlingoDb: AppDb | undefined;
  var __techlingoInitPromise: Promise<AppDb> | undefined;
  var __techlingoPgPool: Pool | undefined;
  var __techlingoPglite: PGlite | undefined;
}

async function createAndInitDb(): Promise<AppDb> {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const isLocal =
      databaseUrl.includes("localhost") || databaseUrl.includes("127.0.0.1");

    const pool =
      globalThis.__techlingoPgPool ??
      new Pool({
        connectionString: databaseUrl,
        max: 3,
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 10_000,
        ssl: isLocal ? undefined : { rejectUnauthorized: false },
      });
    globalThis.__techlingoPgPool = pool;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(73241901)");
      await client.query(INIT_SQL);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    const db = drizzlePg(pool, { schema });
    await seedInitialData(db);
    return db;
  }

  // Zero-setup embedded PostgreSQL for local dev & immediate preview
  const dataDir = path.join(process.cwd(), ".pglite-data");
  const client = globalThis.__techlingoPglite ?? new PGlite(dataDir);
  globalThis.__techlingoPglite = client;
  await client.waitReady;
  await client.exec(INIT_SQL);
  const db = drizzlePglite(client, { schema });
  await seedInitialData(db);
  return db;
}

export async function getDb(): Promise<AppDb> {
  if (globalThis.__techlingoDb) {
    return globalThis.__techlingoDb;
  }
  if (!globalThis.__techlingoInitPromise) {
    globalThis.__techlingoInitPromise = createAndInitDb()
      .then((db) => {
        globalThis.__techlingoDb = db;
        return db;
      })
      .catch((err) => {
        globalThis.__techlingoInitPromise = undefined;
        throw err;
      });
  }
  return globalThis.__techlingoInitPromise;
}

export function isUsingRemotePostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}
