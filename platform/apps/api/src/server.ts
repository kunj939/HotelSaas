import { buildApp } from './app';
import { loadConfig } from './config';
import { createPool } from './db';

const cfg = loadConfig();
const db = createPool(cfg.DATABASE_URL, cfg.DATABASE_SSL);
const app = buildApp(cfg, db);
db.on('error', (e) => app.log.error(e, 'idle database connection failed'));

// Row-level security does nothing for these roles, so refuse to serve rather than run without it.
const role = (await db.query('SELECT rolsuper OR rolbypassrls AS bypass FROM pg_roles WHERE rolname=current_user')).rows[0];
if (role?.bypass && cfg.NODE_ENV === 'production') throw new Error('DATABASE_URL uses a role that bypasses row-level security. Use a normal role.');

await app.listen({ port: cfg.PORT, host: '0.0.0.0' });

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await app.close(); // finishes requests already in progress
    await db.end();
    process.exit(0);
  });
}
