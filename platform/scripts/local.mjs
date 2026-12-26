// npm run local: website, API and database on this computer, without Docker.
// Data is kept in ~/.tablebloom-local between runs. Stop with Ctrl+C.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const root = path.join(import.meta.dirname, '..');
const databaseDir = path.join(homedir(), '.tablebloom-local', 'postgres');
const PORT = 54330;
const api = path.join(root, 'apps/api'), web = path.join(root, 'apps/web');

const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: `postgres://tablebloom:tablebloom@127.0.0.1:${PORT}/tablebloom`,
  APP_SECRET: 'local-development-only-not-a-secret', WEB_ORIGINS: 'http://localhost:3000',
  API_ORIGIN: 'http://127.0.0.1:4000', NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
};
const db = new EmbeddedPostgres({ databaseDir, user: 'postgres', password: 'postgres', port: PORT, persistent: true, onLog: () => {}, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'] });
const run = (args, cwd, extra) => { const r = spawnSync(process.execPath, args, { cwd, env: { ...env, ...extra }, stdio: 'inherit' }); if (r.status) throw new Error(`Failed: ${args.join(' ')}`); };
const next = createRequire(path.join(web, 'x.js')).resolve('next/dist/bin/next');

const children = [];
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill();
  await db.stop().catch(() => {});
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

try {
  if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) await db.initialise();
  await db.start();
  const admin = new pg.Client(`postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`);
  await admin.connect();
  if (!(await admin.query(`SELECT 1 FROM pg_roles WHERE rolname='tablebloom'`)).rowCount) await admin.query(`CREATE ROLE tablebloom LOGIN PASSWORD 'tablebloom'`);
  if (!(await admin.query(`SELECT 1 FROM pg_database WHERE datname='tablebloom'`)).rowCount) await admin.query('CREATE DATABASE tablebloom OWNER tablebloom');
  await admin.end();
  const npm = spawnSync('npm run build', { cwd: api, env, shell: true, stdio: 'inherit' });
  if (npm.status) throw new Error('API build failed');
  run(['dist/cli.js', 'migrate'], api);
  run(['dist/cli.js', 'seed-demo'], api);
  run([next, 'build'], web, { NODE_ENV: 'production' });
  children.push(
    spawn(process.execPath, ['dist/server.js'], { cwd: api, env: { ...env, PORT: '4000' }, stdio: ['ignore', 'ignore', 'inherit'] }),
    spawn(process.execPath, [next, 'start', '-p', '3000', '-H', '127.0.0.1'], { cwd: web, env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', 'ignore', 'inherit'] }),
  );
  for (const c of children) c.on('exit', () => { if (!stopping) { console.error('A server stopped unexpectedly.'); stop(1); } });
  console.log('\nTableBloom is starting at http://localhost:3000\nDemo sign-in: owner@bloom.test / bloom-demo-1234\n');
} catch (e) {
  console.error(e);
  await stop(1);
}
