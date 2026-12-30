import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db, pool, users, saasPlans, saasTenants, units, SaasModules } from './index';

const STARTER_MODULES: SaasModules = {
  billing: true,
  gatekeeper: false,
  car_qr: false,
  parking: false,
  razorpay: false,
  helpdesk: true,
  amenities: false,
  community: true,
  reports: false,
};

const GROWTH_MODULES: SaasModules = {
  billing: true,
  gatekeeper: true,
  car_qr: false,
  parking: true,
  razorpay: true,
  helpdesk: true,
  amenities: true,
  community: true,
  reports: false,
};

const ENTERPRISE_MODULES: SaasModules = {
  billing: true,
  gatekeeper: true,
  car_qr: true,
  parking: true,
  razorpay: true,
  helpdesk: true,
  amenities: true,
  community: true,
  reports: true,
};

async function seedSuperAdmin() {
  console.log('Seeding Super Admin & SaaS Platform module...');

  // 1. Ensure super_admin demo account exists
  const existingAdmin = await db
    .select()
    .from(users)
    .where(eq(users.email, 'superadmin@societymitra.in'));

  if (existingAdmin.length === 0) {
    const hash = await bcrypt.hash('SuperAdmin@123', 10);
    await db.insert(users).values({
      email: 'superadmin@societymitra.in',
      passwordHash: hash,
      name: 'Santanu Sabata',
      phone: '+91 98200 00001',
      role: 'super_admin',
      unitId: null,
      isActive: true,
    });
    console.log('  Created Super Admin: superadmin@societymitra.in / SuperAdmin@123');
  }

  // 2. Ensure SaaS Plans exist
  const planDefs = [
    {
      code: 'starter',
      name: 'Starter',
      description: 'Essential billing, directory, notices & helpdesk for small societies.',
      monthlyPrice: '1999.00',
      maxFlats: 100,
      defaultModulesJson: STARTER_MODULES,
    },
    {
      code: 'growth',
      name: 'Growth',
      description: 'Adds Gatekeeper OTP/Camera, Parking Map, Amenities & Razorpay payments.',
      monthlyPrice: '4999.00',
      maxFlats: 500,
      defaultModulesJson: GROWTH_MODULES,
    },
    {
      code: 'enterprise',
      name: 'Enterprise',
      description: 'Full suite with Car QR Boom Barrier, Analytics, CSV Exports & DB Backups.',
      monthlyPrice: '9999.00',
      maxFlats: 2500,
      defaultModulesJson: ENTERPRISE_MODULES,
    },
  ];

  const planMap = new Map<string, number>();
  for (const p of planDefs) {
    const existing = await db.select().from(saasPlans).where(eq(saasPlans.code, p.code));
    if (existing.length > 0) {
      planMap.set(p.code, existing[0].id);
    } else {
      const [inserted] = await db.insert(saasPlans).values(p).returning();
      planMap.set(p.code, inserted.id);
    }
  }

  // 3. Seed SaaS Tenants (Societies)
  const existingUnits = await db.select({ id: units.id }).from(units);
  const gfFlats = existingUnits.length || 600;

  const tenantDefs = [
    {
      name: 'Greenfield Heights CHS',
      slug: 'greenfield-heights',
      city: 'Pune',
      state: 'Maharashtra',
      contactName: 'Ramesh Kulkarni',
      contactEmail: 'admin@societymitra.in',
      contactPhone: '+91 98201 22334',
      planId: planMap.get('enterprise')!,
      status: 'active' as const,
      flatsLimit: 1000,
      currentFlats: gfFlats,
      monthlyPrice: '9999.00',
      modulesJson: ENTERPRISE_MODULES,
      renewalDate: '2027-06-30',
    },
    {
      name: 'Palm Meadows Residency',
      slug: 'palm-meadows',
      city: 'Bengaluru',
      state: 'Karnataka',
      contactName: 'Anil Rao',
      contactEmail: 'committee@palmmeadows.in',
      contactPhone: '+91 98450 11223',
      planId: planMap.get('growth')!,
      status: 'active' as const,
      flatsLimit: 500,
      currentFlats: 240,
      monthlyPrice: '4999.00',
      modulesJson: GROWTH_MODULES,
      renewalDate: '2027-03-31',
    },
    {
      name: 'Oceanic View Towers',
      slug: 'oceanic-view',
      city: 'Mumbai',
      state: 'Maharashtra',
      contactName: 'Meera Shah',
      contactEmail: 'rwa@oceanicview.in',
      contactPhone: '+91 98211 44556',
      planId: planMap.get('starter')!,
      status: 'trial' as const,
      flatsLimit: 100,
      currentFlats: 85,
      monthlyPrice: '1999.00',
      modulesJson: STARTER_MODULES,
      renewalDate: '2027-01-15',
    },
    {
      name: 'Emerald Greens Society',
      slug: 'emerald-greens',
      city: 'Hyderabad',
      state: 'Telangana',
      contactName: 'Karthik Reddy',
      contactEmail: 'office@emeraldgreens.in',
      contactPhone: '+91 98490 77889',
      planId: planMap.get('growth')!,
      status: 'suspended' as const,
      flatsLimit: 500,
      currentFlats: 320,
      monthlyPrice: '4999.00',
      modulesJson: GROWTH_MODULES,
      renewalDate: '2026-12-01',
    },
  ];

  for (const t of tenantDefs) {
    await db.insert(saasTenants).values(t).onConflictDoNothing();
  }

  const allTenants = await db.select().from(saasTenants);
  console.log(`SaaS Platform ready! Plans: ${planMap.size} | Societies: ${allTenants.length}`);
  await pool.end();
}

seedSuperAdmin().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
