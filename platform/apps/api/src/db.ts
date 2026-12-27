import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { PLANS, planFeatures } from '@tablebloom/shared';

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(url: string, ssl = false): Db {
  return new pg.Pool({
    connectionString: url, max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000,
    ssl: ssl ? { rejectUnauthorized: true } : undefined,
  });
}

export async function tx<T>(db: Db, fn: (t: Tx) => Promise<T>): Promise<T> {
  const client = await db.connect();
  let broken = false;
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => { broken = true; });
    throw e;
  } finally {
    client.release(broken);
  }
}

/** Runs fn with row-level security limited to this user and, when given, this organization. */
export function scoped<T>(db: Db, scope: { userId: string; orgId?: string }, fn: (t: Tx) => Promise<T>): Promise<T> {
  return tx(db, async (t) => {
    // `true` makes these local to the transaction, so a pooled connection never carries a tenant over.
    await t.query(`SELECT set_config('app.user_id', $1, true), set_config('app.org_id', $2, true)`, [scope.userId, scope.orgId ?? '']);
    return fn(t);
  });
}

export async function migrate(db: Db, dir: string): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  return tx(db, async (t) => {
    // Two instances may start together; the second waits here and then finds nothing to do.
    await t.query('SELECT pg_advisory_xact_lock(727401)');
    await t.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await t.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const applied: string[] = [];
    for (const f of files) {
      if (done.has(f)) continue;
      await t.query(await readFile(path.join(dir, f), 'utf8'));
      await t.query('INSERT INTO schema_migrations(name) VALUES($1)', [f]);
      applied.push(f);
    }
    await syncPlans(t);
    return applied;
  });
}

/** Prices are written only when a plan is new. The team changes them in /admin, and a restart must not undo that. */
async function syncPlans(t: Tx) {
  for (const p of PLANS) {
    await t.query(
      `INSERT INTO plans(code,name,monthly_paise,annual_paise) VALUES($1,$2,$3,$4)
       ON CONFLICT (code) DO UPDATE SET name=excluded.name`,
      [p.code, p.name, p.monthlyPaise, p.annualPaise]);
    const features = planFeatures(p.code);
    await t.query('DELETE FROM plan_features WHERE plan_code=$1 AND NOT feature = ANY($2)', [p.code, features]);
    await t.query('INSERT INTO plan_features(plan_code,feature) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [p.code, features]);
  }
}
