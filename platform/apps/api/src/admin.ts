// TableBloom's own team: restaurants, owner passwords and demo requests. Everyone else gets 404.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type Db, scoped } from './db';
import { parse, uuid } from './http';
import { ApiError, hashPassword, requireActor } from './security';
import { createRestaurant, newPassword } from './setup';

const PAGE = 50;
const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1) });

export async function platformAdmin(db: Db, req: FastifyRequest) {
  const user = await requireActor(db, req);
  if (!user.isPlatformAdmin) throw new ApiError(404, 'Not found');
  return user;
}

export function adminRoutes(app: FastifyInstance, db: Db) {
  const admin = (req: FastifyRequest) => platformAdmin(db, req);

  app.get('/v1/admin/restaurants', async (req) => {
    const user = await admin(req);
    const { page } = parse(pageQuery, req.query);
    const orgs = (await db.query<{ id: string }>('SELECT id FROM organizations WHERE deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2', [PAGE + 1, (page - 1) * PAGE])).rows;
    // Row-level security has no "see everything" exception, so each restaurant is read inside its own scope.
    const restaurants = [];
    for (const o of orgs.slice(0, PAGE)) {
      restaurants.push(await scoped(db, { userId: user.id, orgId: o.id }, async (t) => (await t.query(
        `SELECT g.id,g.name,g.created_at AS "createdAt",
           (SELECT count(*)::int FROM outlets WHERE organization_id=g.id AND deleted_at IS NULL) AS outlets,
           (SELECT coalesce(json_agg(json_build_object('id',o.id,'name',o.name,'plan',s.plan_code,'status',s.status,'until',s.current_period_end) ORDER BY o.created_at),'[]') FROM outlets o LEFT JOIN subscriptions s ON s.outlet_id=o.id WHERE o.organization_id=g.id AND o.deleted_at IS NULL) AS "outletList",
           (SELECT city FROM outlets WHERE organization_id=g.id AND deleted_at IS NULL ORDER BY created_at LIMIT 1) AS city,
           (SELECT p.name FROM subscriptions s JOIN plans p ON p.code=s.plan_code WHERE s.organization_id=g.id ORDER BY s.created_at LIMIT 1) AS plan,
           (SELECT coalesce(json_agg(json_build_object('name',u.full_name,'email',u.email) ORDER BY m.created_at),'[]') FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=g.id AND m.role='owner') AS owners
         FROM organizations g WHERE g.id=$1`, [o.id])).rows[0]));
    }
    return { restaurants, hasMore: orgs.length > PAGE };
  });

  app.post('/v1/admin/restaurants', async (req) => createRestaurant(db, (await admin(req)).id, req.body as never));

  // For an owner who forgot their password. There is no email service to send a reset link.
  app.post<{ Params: { orgId: string } }>('/v1/admin/restaurants/:orgId/owner-password', async (req) => {
    const user = await admin(req);
    const orgId = parse(uuid, req.params.orgId);
    const b = parse(z.object({ email: z.string().trim().toLowerCase(), password: newPassword }), req.body);
    const hash = await hashPassword(b.password);
    await scoped(db, { userId: user.id, orgId }, async (t) => {
      const owner = (await t.query(`UPDATE users u SET password_hash=$3 FROM memberships m WHERE m.user_id=u.id AND m.organization_id=$1 AND m.role='owner' AND u.email=$2 AND NOT u.is_platform_admin RETURNING u.id`, [orgId, b.email, hash])).rows[0];
      if (!owner) throw new ApiError(404, 'Not found');
      await t.query('DELETE FROM sessions WHERE user_id=$1', [owner.id]);
      await t.query(`INSERT INTO audit_logs(organization_id,user_id,action,detail) VALUES($1,$2,'owner.password-reset',$3)`, [orgId, user.id, JSON.stringify({ user: owner.id })]);
    });
    return { ok: true };
  });

  app.get('/v1/admin/demo-requests', async (req) => {
    await admin(req);
    const { page } = parse(pageQuery, req.query);
    const { rows } = await db.query(
      `SELECT id,restaurant_name AS "restaurantName",owner_name AS "ownerName",mobile,city,restaurant_type AS "restaurantType",outlets,
        preferred_time AS "preferredTime",status,created_at AS "createdAt" FROM demo_leads ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2`, [PAGE + 1, (page - 1) * PAGE]);
    return { leads: rows.slice(0, PAGE), hasMore: rows.length > PAGE };
  });
  app.post<{ Params: { id: string } }>('/v1/admin/demo-requests/:id/status', async (req) => {
    await admin(req);
    const b = parse(z.object({ status: z.enum(['new', 'contacted', 'booked', 'won', 'lost']) }), req.body);
    if (!(await db.query('UPDATE demo_leads SET status=$2 WHERE id=$1', [parse(uuid, req.params.id), b.status])).rowCount) throw new ApiError(404, 'Not found');
    return { ok: true };
  });
}
