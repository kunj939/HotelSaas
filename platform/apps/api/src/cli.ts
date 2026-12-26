// node dist/cli.js migrate
// ADMIN_EMAIL=.. ADMIN_NAME=.. ADMIN_PASSWORD=.. node dist/cli.js create-admin
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool, migrate } from './db';
import { ensureDemo } from './demo';
import { hashPassword } from './security';
import { seedDemo } from './seed';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const db = createPool(url, process.env.DATABASE_SSL === 'true');
try {
  const command = process.argv[2];
  if (command === 'migrate') {
    const applied = await migrate(db, path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations'));
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
    // The demo must never stop the real service from starting.
    const demo = process.env.DEMO_PASSWORD?.trim();
    if (demo) await ensureDemo(db, demo).then((made) => console.log(made ? 'Demo restaurant created.' : 'Demo restaurant already exists.'), (e: Error) => console.error('Demo restaurant was not created:', e.message));
  } else if (command === 'create-admin') {
    // Read from the environment so the password does not land in shell history or the process list.
    const { ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password } = process.env;
    if (!email || !name || !password || password.length < 14) throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (14+ characters)');
    await db.query('INSERT INTO users(email,full_name,password_hash,is_platform_admin) VALUES($1,$2,$3,true)', [email.toLowerCase(), name, await hashPassword(password)]);
    console.log('Platform admin created.');
  } else if (command === 'seed-demo') {
    if (process.env.NODE_ENV === 'production') throw new Error('Demo data is not allowed in production.');
    console.log((await seedDemo(db)) ? 'Demo restaurant created.' : 'Demo restaurant already exists.');
  } else {
    throw new Error('Use: migrate | create-admin | seed-demo');
  }
} finally {
  await db.end();
}
