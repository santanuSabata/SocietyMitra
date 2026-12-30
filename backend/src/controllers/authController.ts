import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { asc, eq } from 'drizzle-orm';
import { db, users, units, saasPlans, saasTenants } from '../../../src/db';
import { loginSchema, registerSchema, AuthUser } from '../../../src/types';
import { sendNewRwaRegistrationEmail } from '../services/emailService';
import { AuthRequest, signToken } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

async function buildAuthUser(userId: number): Promise<AuthUser> {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      phone: users.phone,
      role: users.role,
      unitId: users.unitId,
      avatarUrl: users.avatarUrl,
      flatNumber: units.flatNumber,
    })
    .from(users)
    .leftJoin(units, eq(users.unitId, units.id))
    .where(eq(users.id, userId));

  if (!row) throw new HttpError(404, 'User not found');
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    unitId: row.unitId,
    flatNumber: row.flatNumber ?? null,
    avatarUrl: row.avatarUrl ?? null,
  };
}

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.parse(req.body);
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, parsed.email.toLowerCase().trim()));

  if (!user || !user.isActive) {
    throw new HttpError(401, 'Invalid email or password.');
  }

  const valid = await bcrypt.compare(parsed.password, user.passwordHash);
  if (!valid) {
    throw new HttpError(401, 'Invalid email or password.');
  }

  const authUser = await buildAuthUser(user.id);
  const token = signToken(authUser);
  res.json({ token, user: authUser });
}

export async function register(req: Request, res: Response) {
  const parsed = registerSchema.parse(req.body);
  const email = parsed.email.toLowerCase().trim();
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing.length > 0) {
    throw new HttpError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(parsed.password, 10);
  // Self-registration defaults to resident unless explicitly provisioned by admin
  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash,
      name: parsed.name,
      phone: parsed.phone,
      role: 'resident',
      unitId: parsed.unitId ?? null,
    })
    .returning({ id: users.id });

  const authUser = await buildAuthUser(created.id);
  const token = signToken(authUser);
  res.status(201).json({ token, user: authUser });
}

export async function me(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const authUser = await buildAuthUser(req.user.id);
  res.json({ user: authUser });
}

export async function demoSwitchRole(req: Request, res: Response) {
  const role = String(req.body?.role || '');
  const emailMap: Record<string, string> = {
    super_admin: 'superadmin@societymitra.in',
    admin: 'admin@societymitra.in',
    resident: 'resident@societymitra.in',
    gatekeeper: 'guard@societymitra.in',
  };
  const targetEmail = emailMap[role];
  if (!targetEmail) {
    throw new HttpError(400, 'Invalid demo role. Use super_admin, admin, resident, or gatekeeper.');
  }

  const [user] = await db.select().from(users).where(eq(users.email, targetEmail));
  if (!user) {
    throw new HttpError(404, 'Demo account not found. Run npm run db:seed first.');
  }

  const authUser = await buildAuthUser(user.id);
  const token = signToken(authUser);
  res.json({ token, user: authUser });
}

export async function updateProfile(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined;

  if (!name && !phone) {
    throw new HttpError(400, 'Provide name or phone to update.');
  }

  await db
    .update(users)
    .set({
      ...(name ? { name } : {}),
      ...(phone ? { phone } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, req.user.id));

  const authUser = await buildAuthUser(req.user.id);
  res.json({ user: authUser });
}

export async function listPublicPlans(_req: Request, res: Response) {
  const plans = await db
    .select({
      id: saasPlans.id,
      code: saasPlans.code,
      name: saasPlans.name,
      description: saasPlans.description,
      monthlyPrice: saasPlans.monthlyPrice,
      maxFlats: saasPlans.maxFlats,
    })
    .from(saasPlans)
    .where(eq(saasPlans.isActive, true))
    .orderBy(asc(saasPlans.monthlyPrice));
  res.json({ plans });
}

export async function registerRwa(req: Request, res: Response) {
  const societyName = String(req.body?.societyName || '').trim();
  const registrationNumber = String(req.body?.registrationNumber || '').trim();
  const city = String(req.body?.city || '').trim();
  const state = String(req.body?.state || 'Maharashtra').trim();
  const address = String(req.body?.address || '').trim();
  const pincode = String(req.body?.pincode || '').trim();
  const totalTowers = Math.max(1, Number(req.body?.totalTowers || 1));
  const totalFlats = Math.max(1, Number(req.body?.totalFlats || 1));
  const planId = Number(req.body?.planId);

  const adminName = String(req.body?.adminName || '').trim();
  const designation = String(req.body?.designation || 'Secretary').trim();
  const adminEmail = String(req.body?.adminEmail || '').toLowerCase().trim();
  const adminPhone = String(req.body?.adminPhone || '').trim();
  const password = String(req.body?.password || '');

  if (
    !societyName ||
    !city ||
    !address ||
    !pincode ||
    !adminName ||
    !adminEmail ||
    !adminPhone ||
    password.length < 6
  ) {
    throw new HttpError(
      400,
      'Please fill all required Society and RWA Admin fields (password min 6 characters).'
    );
  }

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, adminEmail));
  if (existingUser.length > 0) {
    throw new HttpError(409, 'An account with this email already exists. Please sign in instead.');
  }

  const allPlans = await db.select().from(saasPlans).orderBy(asc(saasPlans.monthlyPrice));
  const selectedPlan = allPlans.find((p) => p.id === planId) || allPlans[0];
  if (!selectedPlan) {
    throw new HttpError(500, 'No SaaS subscription plans configured.');
  }

  const slugBase = societyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);
  const slug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;
  const renewalDate = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

  const [tenant] = await db
    .insert(saasTenants)
    .values({
      name: societyName,
      slug,
      city,
      state,
      contactName: `${adminName} (${designation})`,
      contactEmail: adminEmail,
      contactPhone: adminPhone,
      planId: selectedPlan.id,
      status: 'trial',
      flatsLimit: Math.max(selectedPlan.maxFlats, totalFlats),
      currentFlats: totalFlats,
      monthlyPrice: selectedPlan.monthlyPrice,
      modulesJson: selectedPlan.defaultModulesJson,
      renewalDate,
    })
    .returning();

  const passwordHash = await bcrypt.hash(password, 10);
  const [createdUser] = await db
    .insert(users)
    .values({
      email: adminEmail,
      passwordHash,
      name: adminName,
      phone: adminPhone,
      role: 'admin',
      unitId: null,
      isActive: true,
    })
    .returning({ id: users.id });

  const emailNotification = await sendNewRwaRegistrationEmail({
    societyName,
    registrationNumber,
    city,
    state,
    address,
    pincode,
    totalTowers,
    totalFlats,
    planName: selectedPlan.name,
    monthlyPrice: selectedPlan.monthlyPrice,
    adminName,
    designation,
    adminEmail,
    adminPhone,
    registeredAt: new Date().toLocaleString('en-IN'),
  });

  const authUser = await buildAuthUser(createdUser.id);
  const token = signToken(authUser);

  res.status(201).json({
    token,
    user: authUser,
    tenant,
    emailNotification,
  });
}
