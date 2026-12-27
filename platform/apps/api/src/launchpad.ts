// Restaurant Launchpad: profile, menu drafts from photos, PDF or CSV, pictures, design, practice orders and launch.
import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { CONFIRMS, csvDraft, designSchema, type DraftRow, draftProblems, draftRow, RESTAURANT_TYPES } from '@tablebloom/shared';
import type { Config } from './config';
import { type Db, scoped } from './db';
import { isDemo } from './demo';
import { canRead, ReadError, readMenuFile } from './extract';
import { allows, audit, type Ctx, event, outletRoutes, parse, type Scope, text, uuid } from './http';
import { ApiError } from './security';
import { addTable } from './setup';

const FILE_LIMIT = 4 * 1024 * 1024, OUTLET_LIMIT = 80 * 1024 * 1024, FILES = 20, ROWS = 1000;
const UPLOADS = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv'];
/** A file is what its first bytes say, not what its name or sender says. */
export function fileType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).includes('\0') ? null : 'text/csv'; } catch { return null; }
}

export function launchpadRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const on = outletRoutes(app, db);
  app.addContentTypeParser(UPLOADS, { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  function owner(c: Ctx, what: string) { if (c.role !== 'owner') throw new ApiError(403, `Only the owner can ${what}.`); }
  /** The uploaded bytes, checked for type and for the outlet's total space. */
  async function upload(c: Ctx, allowed: string[]): Promise<{ data: Buffer; mime: string }> {
    const data = c.body;
    if (!Buffer.isBuffer(data) || !data.length) throw new ApiError(400, 'Choose a file.');
    const mime = fileType(data);
    if (!mime || !allowed.includes(mime)) throw new ApiError(400, allowed.includes('application/pdf') ? 'Use a JPG, PNG or WebP photo, a PDF, or a CSV file saved as UTF-8.' : 'Use a JPG, PNG or WebP picture.');
    await c.t.query('SELECT 1 FROM outlets WHERE id=$1 FOR UPDATE', [c.outlet.id]); // uploads at the same time are counted one after the other
    const used = (await c.t.query(`SELECT ((SELECT coalesce(sum(octet_length(data)),0) FROM media WHERE outlet_id=$1)+(SELECT coalesce(sum(octet_length(data)),0) FROM menu_import_files WHERE outlet_id=$1))::float8 AS n`, [c.outlet.id])).rows[0].n;
    if (used + data.length > OUTLET_LIMIT) throw new ApiError(413, 'This restaurant’s picture space is full. Remove some photos first.');
    return { data, mime };
  }

  // Overview
  on('GET', '/launchpad', 'manage', null, async (c) => {
    const o = c.outlet as Ctx['outlet'] & { restaurant_type: string; opening_hours: string; about: string; launch_checks: Record<string, { at: string; by: string }>; launched_at: string | null; slug: string };
    const one = async (sql: string) => (await c.t.query(sql, [o.id])).rows[0];
    const practice = await one(`SELECT k.id,k.status,k.table_id AS "tableId",t.name AS "table",q.token,k.opened_at AS "startedAt",k.closed_at AS "endedAt",
        coalesce(bool_or(r.source='qr'),false) AS ordered,coalesce(bool_or(r.source='qr' AND r.status='accepted'),false) AS accepted,
        coalesce(bool_and(i.status IN ('ready','served')) FILTER (WHERE r.status='accepted' AND i.status<>'cancelled'),false) AS cooked
      FROM checks k JOIN restaurant_tables t ON t.id=k.table_id LEFT JOIN qr_codes q ON q.table_id=t.id LEFT JOIN orders r ON r.check_id=k.id LEFT JOIN order_items i ON i.order_id=r.id
      WHERE k.outlet_id=$1 AND k.practice AND k.status<>'void' GROUP BY k.id,t.id,q.token ORDER BY k.status='open' DESC,k.opened_at DESC LIMIT 1`);
    return {
      profile: { name: o.name, city: o.city ?? '', address: o.address ?? '', phone: o.phone ?? '', hours: o.opening_hours, type: o.restaurant_type, about: o.about },
      design: o.design, slug: o.slug, launchedAt: o.launched_at, checks: o.launch_checks, isOwner: c.role === 'owner',
      menu: await one(`SELECT count(*)::int AS dishes,count(DISTINCT category_id)::int AS categories,count(photo_id)::int AS photos,count(*) FILTER (WHERE price_paise=0 AND variants='[]')::int AS free FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL`),
      draft: (await one(`SELECT jsonb_array_length(rows) AS dishes FROM menu_imports WHERE outlet_id=$1 AND status='open'`)) ?? null,
      tables: (await c.t.query(`SELECT t.id,t.name,t.floor,q.token,q.opened_at AS "openedAt",EXISTS (SELECT 1 FROM checks k WHERE k.table_id=t.id AND k.status='open') AS busy FROM restaurant_tables t JOIN qr_codes q ON q.table_id=t.id WHERE t.outlet_id=$1 AND t.archived_at IS NULL ORDER BY t.floor,length(t.name),t.name`, [o.id])).rows,
      site: { allowed: allows(o, 'restaurant_website'), published: !!(await one('SELECT 1 FROM public_sites WHERE outlet_id=$1')) },
      ordering: o.qr_ordering, practice: practice ?? null,
    };
  });
  on('POST', '/launchpad/profile', 'manage', z.object({
    name: text('a restaurant name', 120), city: text('a city', 80), address: text('the address', 300), phone: text('a phone number', 30), hours: text('your opening hours', 300),
    type: z.enum(RESTAURANT_TYPES, 'Choose a restaurant type'), about: z.string().trim().max(1000).optional(), tables: z.number('Enter the number of tables').int('Enter a whole number').min(0).max(200, 'Add up to 200 tables'),
  }), async (c) => {
    const b = c.body;
    await c.t.query('UPDATE outlets SET name=$2,city=$3,address=$4,phone=$5,opening_hours=$6,restaurant_type=$7,about=coalesce($8,about) WHERE id=$1', [c.outlet.id, b.name, b.city, b.address, b.phone, b.hours, b.type, b.about ?? null]);
    // Only adds. Tables with printed codes and open bills are removed one by one, under Tables and QR.
    const names = new Set((await c.t.query('SELECT name FROM restaurant_tables WHERE outlet_id=$1 AND archived_at IS NULL', [c.outlet.id])).rows.map((r) => r.name as string));
    let added = 0;
    for (let n = 1, have = names.size; have < b.tables; n++) if (!names.has(String(n))) { await addTable(c, String(n), 'Main floor', 4); have++; added++; }
    await audit(c, 'launchpad.profile', { added });
    if (added) await event(c, 'tables');
    return { added };
  });

  // Pictures
  on('POST', '/media', 'manage', z.unknown(), async (c) => {
    const { kind } = parse(z.object({ kind: z.enum(['logo', 'hero', 'dish']) }), c.query);
    const f = await upload(c, ['image/jpeg', 'image/png', 'image/webp']);
    // Pictures uploaded but never used in a saved design or dish.
    await c.t.query(`DELETE FROM media m WHERE m.outlet_id=$1 AND m.created_at<now()-interval '1 day' AND NOT EXISTS (SELECT 1 FROM menu_items i WHERE i.photo_id=m.id)
      AND NOT EXISTS (SELECT 1 FROM outlets o WHERE o.id=$1 AND m.id::text IN (o.design->>'logo',o.design->>'hero'))`, [c.outlet.id]);
    const { id } = (await c.t.query('INSERT INTO media(organization_id,outlet_id,kind,mime,data) VALUES($1,$2,$3,$4,$5) RETURNING id', [c.org, c.outlet.id, kind, f.mime, f.data])).rows[0];
    await c.t.query('INSERT INTO public_media(id,organization_id) VALUES($1,$2)', [id, c.org]);
    return { id };
  }, undefined, { bodyLimit: FILE_LIMIT });
  app.get('/v1/public/media/:id', async (req, reply) => {
    const id = parse(uuid, (req.params as { id: string }).id);
    const at = (await db.query('SELECT organization_id FROM public_media WHERE id=$1', [id])).rows[0];
    const m = at && (await scoped(db, { userId: '', orgId: at.organization_id }, async (t) => (await t.query('SELECT mime,data FROM media WHERE id=$1', [id])).rows[0]));
    if (!m) throw new ApiError(404, 'Not found');
    // A changed picture gets a new address, so this one can be kept by browsers for good.
    return reply.header('cache-control', 'public, max-age=31536000, immutable').header('content-security-policy', "default-src 'none'; sandbox").type(m.mime).send(m.data);
  });
  on('POST', '/menu/items/:id/photo', 'manage', z.object({ photoId: uuid.nullable() }), async (c) => {
    if (c.body.photoId && !(await c.t.query(`SELECT 1 FROM media WHERE id=$1 AND outlet_id=$2 AND kind='dish'`, [c.body.photoId, c.outlet.id])).rowCount) throw new ApiError(404, 'Photo not found');
    const old = (await c.t.query('SELECT photo_id FROM menu_items WHERE id=$1 AND outlet_id=$2 AND archived_at IS NULL FOR UPDATE', [c.params.id, c.outlet.id])).rows[0];
    if (!old) throw new ApiError(404, 'Dish not found');
    await c.t.query('UPDATE menu_items SET photo_id=$2 WHERE id=$1', [c.params.id, c.body.photoId]);
    if (old.photo_id && old.photo_id !== c.body.photoId) await c.t.query('DELETE FROM media WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM menu_items WHERE photo_id=$1)', [old.photo_id]);
    await event(c, 'menu.changed', c.params.id); return { ok: true };
  });
  on('POST', '/design', 'manage', designSchema, async (c) => {
    for (const kind of ['logo', 'hero'] as const) if (c.body[kind] && !(await c.t.query('SELECT 1 FROM media WHERE id=$1 AND outlet_id=$2 AND kind=$3', [c.body[kind], c.outlet.id, kind])).rowCount) throw new ApiError(404, 'Upload that picture again.');
    await c.t.query('UPDATE outlets SET design=$2 WHERE id=$1', [c.outlet.id, JSON.stringify(c.body)]);
    await c.t.query(`DELETE FROM media WHERE outlet_id=$1 AND kind IN ('logo','hero') AND NOT (id=ANY($2::uuid[]))`, [c.outlet.id, [c.body.logo, c.body.hero].filter(Boolean)]);
    await audit(c, 'design.save', { template: c.body.template }); return { ok: true };
  });

  // Menu drafts. Files are read one by one in the background, so progress, retries and failures belong to each file.
  const open = async (c: Scope, lock = false) => (await c.t.query(`SELECT * FROM menu_imports WHERE outlet_id=$1 AND status='open' ${lock ? 'FOR UPDATE' : ''}`, [c.outlet.id])).rows[0] as { id: string; rows: DraftRow[]; updated_at: string } | undefined;
  const needOpen = async (c: Scope) => (await open(c, true)) ?? (() => { throw new ApiError(409, 'This draft is already closed. Open the page again.'); })();
  const onMenu = async (c: Scope) => (await c.t.query('SELECT name FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL', [c.outlet.id])).rows.map((r) => r.name as string);
  const saveRows = (c: Scope, id: string, rows: DraftRow[]) => c.t.query('UPDATE menu_imports SET rows=$2,updated_at=now() WHERE id=$1', [id, JSON.stringify(rows)]);
  // A file left "reading" by a restarted server is picked up again after this long.
  const DUE = `(status='waiting' OR (status='reading' AND started_at<now()-interval '12 minutes'))`;

  const stop = new AbortController(), working = new Set<Promise<void>>();
  app.addHook('onClose', async () => { stop.abort(); await Promise.allSettled(working); });
  let active = 0;
  /** Starts readers for this restaurant, at most two at a time on this server. Which file each takes is decided in the database. */
  function wake(org: string, outlet: string) {
    while (active < 2 && !stop.signal.aborted) {
      active++;
      const job: Promise<void> = work(org, outlet).catch((e: Error) => { app.log.error({ reason: e.message }, 'menu reader stopped'); }).finally(() => { active--; working.delete(job); });
      working.add(job);
    }
  }
  async function work(org: string, outlet: string) {
    const inside = <T>(fn: Parameters<typeof scoped<T>>[2]) => scoped(db, { userId: '', orgId: org }, fn);
    while (!stop.signal.aborted) {
      const f = await inside(async (t) => (await t.query(`UPDATE menu_import_files SET status='reading',started_at=now(),attempt=attempt+1,error=NULL WHERE id=(
        SELECT f.id FROM menu_import_files f JOIN menu_imports m ON m.id=f.import_id AND m.status='open' WHERE f.outlet_id=$1 AND ${DUE.replaceAll('status', 'f.status').replace('started_at', 'f.started_at')} ORDER BY f.created_at,f.id LIMIT 1 FOR UPDATE OF f SKIP LOCKED) RETURNING id,import_id,mime,data,attempt`, [outlet])).rows[0]);
      if (!f) return;
      let got: Awaited<ReturnType<typeof readMenuFile>> | undefined, error = '';
      try { got = await readMenuFile(db, cfg, { id: f.id, outlet, mime: f.mime, data: f.data }, stop.signal); } catch (e) {
        if (!(e instanceof ReadError)) app.log.error({ reason: (e as Error).message }, 'menu file was not read');
        error = e instanceof ReadError ? e.message : 'This file could not be read just now. Try again.';
      }
      await inside(async (t) => {
        // The server is closing, for a new version perhaps. The next one reads this file.
        if (stop.signal.aborted && !got) { await t.query(`UPDATE menu_import_files SET status='waiting' WHERE id=$1 AND attempt=$2 AND status='reading'`, [f.id, f.attempt]); return; }
        const draft = (await t.query(`SELECT id,rows FROM menu_imports WHERE id=$1 AND status='open' FOR UPDATE`, [f.import_id])).rows[0];
        if (!draft) return;
        const room = got && draft.rows.length + got.rows.length <= ROWS;
        if (got && !room) error = `A draft can hold ${ROWS} dishes. Publish this one first.`;
        // The attempt number stops a slow reader from adding its dishes after someone retried the file.
        const mine = (await t.query(`UPDATE menu_import_files SET status=$3,error=$4,dishes=$5,tax_note=$6 WHERE id=$1 AND attempt=$2 AND status='reading'`, [f.id, f.attempt, room ? 'done' : 'failed', error || null, room ? got!.rows.length : null, got?.taxNote ?? null])).rowCount;
        if (mine && room) await t.query('UPDATE menu_imports SET rows=$2,updated_at=now() WHERE id=$1', [draft.id, JSON.stringify([...draft.rows, ...got!.rows])]);
      });
    }
  }
  const ai = async (c: Scope) => canRead(cfg) && !(await isDemo(c.t, c.org));

  on('GET', '/menu-import', 'manage', null, async (c) => {
    const draft = await open(c), reading = await ai(c);
    if (!draft) return { ai: reading, draft: null };
    const files = (await c.t.query(`SELECT id,name,mime,status,error,dishes,tax_note AS "taxNote",${DUE} AS due FROM menu_import_files WHERE import_id=$1 ORDER BY created_at,id`, [draft.id])).rows;
    if (reading && files.some((f) => f.due)) c.after(() => wake(c.org, c.outlet.id));
    return { ai: reading, draft: { id: draft.id, updatedAt: draft.updated_at, rows: draft.rows, files: files.map(({ due: _, ...f }) => f) }, onMenu: await onMenu(c) };
  });
  on('POST', '/menu-import/files', 'manage', z.unknown(), async (c) => {
    const { name } = parse(z.object({ name: z.string().trim().max(200).default('').transform((v) => v || 'Menu') }), c.query);
    const f = await upload(c, UPLOADS), sha = createHash('sha256').update(f.data).digest('hex'), csv = f.mime === 'text/csv';
    if (!csv && !(await ai(c))) throw new ApiError(503, 'Reading photos and PDFs is not switched on. Use a CSV file, or add dishes by hand.');
    await c.t.query(`INSERT INTO menu_imports(organization_id,outlet_id,created_by) VALUES($1,$2,$3) ON CONFLICT (outlet_id) WHERE status='open' DO NOTHING`, [c.org, c.outlet.id, c.userId]);
    const draft = await needOpen(c);
    // Sending the same file again, after a lost reply for example, changes nothing.
    const same = (await c.t.query('SELECT id FROM menu_import_files WHERE import_id=$1 AND sha256=$2', [draft.id, sha])).rows[0];
    if (same) return { id: same.id, duplicate: true };
    if ((await c.t.query('SELECT 1 FROM menu_import_files WHERE import_id=$1', [draft.id])).rowCount! >= FILES) throw new ApiError(409, `Add up to ${FILES} files to one draft.`);
    const id = randomUUID(), rows = csv ? csvDraft(f.data.toString('utf8'), id, randomUUID) : [];
    if (csv && !rows.some((r) => r.name)) throw new ApiError(400, 'No dishes were found. The first line must name the columns: category, name, price, type.');
    if (draft.rows.length + rows.length > ROWS) throw new ApiError(409, `A draft can hold ${ROWS} dishes. Publish this one first.`);
    await c.t.query('INSERT INTO menu_import_files(id,organization_id,outlet_id,import_id,name,mime,sha256,data,status,dishes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, c.org, c.outlet.id, draft.id, name, f.mime, sha, f.data, csv ? 'done' : 'waiting', csv ? rows.length : null]);
    if (csv) await saveRows(c, draft.id, [...draft.rows, ...rows]); else c.after(() => wake(c.org, c.outlet.id));
    await audit(c, 'menu-import.file', { file: id, type: f.mime });
    return { id };
  }, undefined, { bodyLimit: FILE_LIMIT });
  on('GET', '/menu-import/files/:id', 'manage', null, async (c) => {
    const f = (await c.t.query('SELECT mime,data FROM menu_import_files WHERE id=$1 AND outlet_id=$2', [c.params.id, c.outlet.id])).rows[0];
    if (!f) throw new ApiError(404, 'Not found');
    c.reply.header('content-disposition', 'inline').header('cache-control', 'private, max-age=600').type(f.mime === 'text/csv' ? 'text/plain; charset=utf-8' : f.mime);
    return f.data;
  });
  on('POST', '/menu-import/files/:id/retry', 'manage', null, async (c) => {
    if (!(await ai(c))) throw new ApiError(503, 'Reading photos and PDFs is not switched on. Use a CSV file, or add dishes by hand.');
    await c.t.query(`UPDATE menu_import_files SET status='waiting',error=NULL WHERE id=$1 AND outlet_id=$2 AND status='failed'`, [c.params.id, c.outlet.id]);
    c.after(() => wake(c.org, c.outlet.id)); return { ok: true };
  });
  on('POST', '/menu-import/files/:id/remove', 'manage', null, async (c) => {
    const draft = await needOpen(c);
    await c.t.query('DELETE FROM menu_import_files WHERE id=$1 AND import_id=$2', [c.params.id, draft.id]);
    await saveRows(c, draft.id, draft.rows.filter((r) => r.fileId !== c.params.id)); return { ok: true };
  });
  // Changes are sent dish by dish, so edits never overwrite dishes that are still arriving, and sending one twice is harmless.
  on('POST', '/menu-import/rows', 'manage', z.object({ importId: uuid, save: z.array(draftRow).max(200), remove: z.array(uuid).max(ROWS) }), async (c) => {
    const draft = await needOpen(c), b = c.body;
    if (draft.id !== b.importId) throw new ApiError(409, 'This draft is already closed. Open the page again.');
    const files = new Set((await c.t.query('SELECT id FROM menu_import_files WHERE import_id=$1', [draft.id])).rows.map((r) => r.id)), gone = new Set(b.remove), changed = new Map(b.save.map((r) => [r.id, { ...r, fileId: r.fileId && files.has(r.fileId) ? r.fileId : null }]));
    const rows = draft.rows.filter((r) => !gone.has(r.id)).map((r) => { const n = changed.get(r.id); changed.delete(r.id); return n ?? r; });
    rows.push(...[...changed.values()].filter((r) => !gone.has(r.id)));
    if (rows.length > ROWS) throw new ApiError(409, `A draft can hold ${ROWS} dishes. Publish this one first.`);
    await saveRows(c, draft.id, rows); return { dishes: rows.length };
  }, undefined, { bodyLimit: 1024 * 1024 });
  /** Starts an empty draft, for typing a menu in the same review screen. */
  on('POST', '/menu-import/start', 'manage', null, async (c) => {
    await c.t.query(`INSERT INTO menu_imports(organization_id,outlet_id,created_by) VALUES($1,$2,$3) ON CONFLICT (outlet_id) WHERE status='open' DO NOTHING`, [c.org, c.outlet.id, c.userId]);
    return { id: (await needOpen(c)).id };
  });
  on('POST', '/menu-import/publish', 'manage', z.object({ importId: uuid, approved: z.literal(true, 'Confirm that you checked the menu') }), async (c) => {
    owner(c, 'publish the menu');
    const draft = (await c.t.query('SELECT * FROM menu_imports WHERE id=$1 AND outlet_id=$2 FOR UPDATE', [c.body.importId, c.outlet.id])).rows[0] as { id: string; status: string; rows: DraftRow[]; published_count: number } | undefined;
    if (!draft || draft.status === 'discarded') throw new ApiError(404, 'This draft no longer exists.');
    if (draft.status === 'published') return { published: draft.published_count, duplicate: true };
    if (!draft.rows.length) throw new ApiError(400, 'This draft has no dishes yet.');
    if ((await c.t.query(`SELECT 1 FROM menu_import_files WHERE import_id=$1 AND status IN ('waiting','reading')`, [draft.id])).rowCount) throw new ApiError(409, 'Some files are still being read. Wait for them, or remove them.');
    const left = draftProblems(draft.rows, await onMenu(c)).size;
    if (left) throw new ApiError(409, `${left} ${left === 1 ? 'dish still needs' : 'dishes still need'} your attention. Nothing was published.`);
    const ids = new Map<string, string>();
    for (const name of new Set(draft.rows.map((r) => r.category))) ids.set(name, (await c.t.query(`INSERT INTO menu_categories(organization_id,outlet_id,name,position) SELECT $1,$2,$3,coalesce(max(position),0)+1 FROM menu_categories WHERE outlet_id=$2 ON CONFLICT (outlet_id,name) DO UPDATE SET name=excluded.name RETURNING id`, [c.org, c.outlet.id, name])).rows[0].id);
    for (const r of draft.rows) await c.t.query('INSERT INTO menu_items(organization_id,outlet_id,category_id,name,description,food_type,price_paise,variants,addons,station) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [c.org, c.outlet.id, ids.get(r.category), r.name, r.description, r.foodType, r.variants[0]?.pricePaise ?? r.pricePaise, JSON.stringify(r.variants), JSON.stringify(r.addons), r.station || 'Main kitchen']);
    await c.t.query('DELETE FROM menu_import_files WHERE import_id=$1', [draft.id]);
    await c.t.query(`UPDATE menu_imports SET status='published',published_count=$2,closed_at=now(),updated_at=now() WHERE id=$1`, [draft.id, draft.rows.length]);
    await audit(c, 'menu-import.publish', { import: draft.id, count: draft.rows.length });
    await event(c, 'menu.changed'); return { published: draft.rows.length };
  });
  on('POST', '/menu-import/discard', 'manage', z.object({ importId: uuid }), async (c) => {
    const r = await c.t.query(`UPDATE menu_imports SET status='discarded',rows='[]',closed_at=now(),updated_at=now() WHERE id=$1 AND outlet_id=$2 AND status='open'`, [c.body.importId, c.outlet.id]);
    if (r.rowCount) { await c.t.query('DELETE FROM menu_import_files WHERE import_id=$1', [c.body.importId]); await audit(c, 'menu-import.discard', { import: c.body.importId }); }
    return { ok: true };
  });

  // Practice: one marked visit through guest, kitchen and cashier. The billing code never makes an invoice for it.
  on('POST', '/practice', 'manage', z.object({ tableId: uuid }), async (c) => {
    if (!(await c.t.query('SELECT 1 FROM restaurant_tables WHERE id=$1 AND outlet_id=$2 AND archived_at IS NULL FOR UPDATE', [c.body.tableId, c.outlet.id])).rowCount) throw new ApiError(404, 'Table not found');
    const now = (await c.t.query(`SELECT id,practice FROM checks WHERE table_id=$1 AND status='open'`, [c.body.tableId])).rows[0];
    if (now?.practice) return { checkId: now.id };
    if (now) throw new ApiError(409, 'Real guests are at this table. Choose a free one.');
    if ((await c.t.query(`SELECT 1 FROM checks WHERE outlet_id=$1 AND status='open' AND practice`, [c.outlet.id])).rowCount) throw new ApiError(409, 'End the other practice order first.');
    const { id } = (await c.t.query(`INSERT INTO checks(organization_id,outlet_id,table_id,channel,practice) VALUES($1,$2,$3,'dine_in',true) RETURNING id`, [c.org, c.outlet.id, c.body.tableId])).rows[0];
    await audit(c, 'practice.start', { check: id }); await event(c, 'table.seated', c.body.tableId); return { checkId: id };
  });
  on('POST', '/practice/stop', 'manage', null, async (c) => {
    const rows = (await c.t.query(`UPDATE checks SET status='void',closed_at=now() WHERE outlet_id=$1 AND status='open' AND practice RETURNING id,table_id`, [c.outlet.id])).rows;
    if (!rows.length) return { ok: true };
    const ids = rows.map((r) => r.id);
    await c.t.query(`UPDATE order_items SET status='cancelled',cancel_reason='Practice ended' WHERE status<>'cancelled' AND order_id IN (SELECT id FROM orders WHERE check_id=ANY($1::uuid[]))`, [ids]);
    await c.t.query(`UPDATE orders SET status='rejected' WHERE status='pending' AND check_id=ANY($1::uuid[])`, [ids]);
    await c.t.query('UPDATE restaurant_tables SET assist=NULL WHERE id=ANY($1::uuid[])', [rows.map((r) => r.table_id)]);
    await audit(c, 'practice.stop', { checks: ids }); await event(c, 'table.released', rows[0].table_id); return { ok: true };
  });

  // Launch
  on('POST', '/launchpad/confirm', 'manage', z.object({ step: z.enum(CONFIRMS), done: z.boolean() }), async (c) => {
    if (c.body.done) await c.t.query(`UPDATE outlets SET launch_checks=launch_checks||jsonb_build_object($2::text,jsonb_build_object('at',now(),'by',$3::text)) WHERE id=$1`, [c.outlet.id, c.body.step, c.user.fullName]);
    else await c.t.query('UPDATE outlets SET launch_checks=launch_checks-$2::text WHERE id=$1', [c.outlet.id, c.body.step]);
    await audit(c, 'launchpad.confirm', c.body); return { ok: true };
  });
  on('POST', '/launchpad/launch', 'manage', z.object({ confirmed: z.literal(true, 'Confirm that you want to go live'), website: z.boolean() }), async (c) => {
    owner(c, 'launch the restaurant');
    const o = (await c.t.query('SELECT * FROM outlets WHERE id=$1 FOR UPDATE', [c.outlet.id])).rows[0];
    const has = async (sql: string) => !!(await c.t.query(sql, [o.id])).rowCount;
    const missing = [
      !(o.name && o.phone && o.address && o.opening_hours && o.restaurant_type) && 'your profile', !(await has('SELECT 1 FROM menu_items WHERE outlet_id=$1 AND archived_at IS NULL')) && 'a menu',
      !o.design && 'a design', !(await has('SELECT 1 FROM restaurant_tables WHERE outlet_id=$1 AND archived_at IS NULL')) && 'your tables',
      !(await has(`SELECT 1 FROM checks k WHERE k.outlet_id=$1 AND k.practice AND k.status='closed'`)) && 'a practice order',
      ...CONFIRMS.map((k) => !o.launch_checks[k] && { preview: 'the preview check', prices: 'the price check', tables: 'the table check', printer: 'the printer check' }[k]),
    ].filter(Boolean);
    if (missing.length) throw new ApiError(409, `Finish these first: ${missing.join(', ')}.`);
    if (c.body.website && !allows(c.outlet, 'restaurant_website')) throw new ApiError(403, 'Restaurant website is part of the Growth plan.');
    await c.t.query('UPDATE outlets SET qr_ordering=true,launched_at=coalesce(launched_at,now()) WHERE id=$1', [o.id]);
    if (c.body.website) await c.t.query('INSERT INTO public_sites(slug,organization_id,outlet_id) SELECT slug,organization_id,id FROM outlets WHERE id=$1 ON CONFLICT DO NOTHING', [o.id]);
    await audit(c, 'launchpad.launch', { website: c.body.website }); return { ok: true };
  });
}
