import 'dotenv/config';
import { eq } from 'drizzle-orm';
import {
  db,
  pool,
  saasTenants,
  chartOfAccounts,
  journalEntries,
  journalEntryLines,
  documents,
  meetings,
  vendors,
  blacklistedVisitors,
  auditLogs,
  supportTickets,
  users,
} from './index';

async function seedEnterpriseModules() {
  const [tenant] = await db
    .select()
    .from(saasTenants)
    .where(eq(saasTenants.slug, 'greenfield-heights'));
  const [admin] = await db.select().from(users).where(eq(users.role, 'admin'));
  const tenantId = tenant?.id ?? null;

  // 1. Chart of Accounts (Indian CHS Standard)
  const existingCoa = await db.select().from(chartOfAccounts);
  if (existingCoa.length === 0) {
    const accounts = await db
      .insert(chartOfAccounts)
      .values([
        { tenantId, code: '1001', name: 'Cash in Hand', accountType: 'asset' },
        { tenantId, code: '1002', name: 'HDFC Society Bank A/c', accountType: 'asset' },
        { tenantId, code: '1101', name: 'Maintenance Receivable', accountType: 'asset' },
        { tenantId, code: '2001', name: 'Sinking Fund Reserve', accountType: 'equity' },
        { tenantId, code: '2002', name: 'Repair & Maintenance Fund', accountType: 'equity' },
        { tenantId, code: '4001', name: 'Maintenance Charges Income', accountType: 'income' },
        { tenantId, code: '4002', name: 'Parking & EV Charging Income', accountType: 'income' },
        { tenantId, code: '4003', name: 'Amenity Booking Income', accountType: 'income' },
        { tenantId, code: '5001', name: 'Security Agency Expense', accountType: 'expense' },
        { tenantId, code: '5002', name: 'Electricity (Common Meter)', accountType: 'expense' },
        { tenantId, code: '5003', name: 'Housekeeping & Waste Mgmt', accountType: 'expense' },
        { tenantId, code: '5004', name: 'Lift AMC & Repairs', accountType: 'expense' },
      ])
      .returning();

    const byCode = Object.fromEntries(accounts.map((a) => [a.code, a.id]));
    const today = new Date().toISOString().split('T')[0];

    const [je1] = await db
      .insert(journalEntries)
      .values({
        tenantId,
        entryNumber: 'JV-2026-0001',
        entryDate: today,
        description: 'Monthly maintenance collections deposited into HDFC Society Bank A/c',
        referenceType: 'billing_batch',
        createdByUserId: admin?.id ?? null,
      })
      .returning();

    await db.insert(journalEntryLines).values([
      { journalEntryId: je1.id, accountId: byCode['1002'], debit: '2462050.00', credit: '0.00', memo: 'Bank deposit' },
      { journalEntryId: je1.id, accountId: byCode['4001'], debit: '0.00', credit: '2262050.00', memo: 'Maintenance revenue' },
      { journalEntryId: je1.id, accountId: byCode['2001'], debit: '0.00', credit: '200000.00', memo: 'Sinking fund allocation' },
    ]);

    const [je2] = await db
      .insert(journalEntries)
      .values({
        tenantId,
        entryNumber: 'JV-2026-0002',
        entryDate: today,
        description: 'Security retainer, housekeeping & MSEDCL common meter payout',
        referenceType: 'expense_batch',
        createdByUserId: admin?.id ?? null,
      })
      .returning();

    await db.insert(journalEntryLines).values([
      { journalEntryId: je2.id, accountId: byCode['5001'], debit: '68000.00', credit: '0.00', memo: 'ShieldForce Security' },
      { journalEntryId: je2.id, accountId: byCode['5003'], debit: '24500.00', credit: '0.00', memo: 'CleanNest Housekeeping' },
      { journalEntryId: je2.id, accountId: byCode['5002'], debit: '31200.00', credit: '0.00', memo: 'MSEDCL Bill' },
      { journalEntryId: je2.id, accountId: byCode['1002'], debit: '0.00', credit: '123700.00', memo: 'Bank payout' },
    ]);
    console.log('  Seeded Chart of Accounts & 2 balanced Journal Entries.');
  }

  // 2. Documents Repository
  const existingDocs = await db.select().from(documents);
  if (existingDocs.length === 0) {
    await db.insert(documents).values([
      {
        tenantId,
        title: 'CHS Society Registration Certificate',
        category: 'registration',
        description: 'Official Maharashtra Co-operative Housing Society registration certificate.',
        fileUrl: '/manifest.json',
        fileName: 'greenfield-chs-registration.pdf',
        visibility: 'all',
        uploadedByUserId: admin?.id ?? null,
      },
      {
        tenantId,
        title: 'Society Bye-Laws & Parking Policy 2026',
        category: 'policy',
        description: 'Updated EV bay tariff, visitor 2-hour free window, and pet guidelines.',
        fileUrl: '/manifest.json',
        fileName: 'parking-ev-policy-2026.pdf',
        visibility: 'all',
        uploadedByUserId: admin?.id ?? null,
      },
      {
        tenantId,
        title: 'Otis Elevator Annual Maintenance Contract',
        category: 'vendor_contract',
        description: 'Preventive AMC agreement covering Towers A–F elevators through Dec 2027.',
        fileUrl: '/manifest.json',
        fileName: 'otis-amc-2026-2027.pdf',
        visibility: 'admin_only',
        uploadedByUserId: admin?.id ?? null,
      },
    ]);
  }

  // 3. Meetings & AGM Resolutions
  const existingMeetings = await db.select().from(meetings);
  if (existingMeetings.length === 0) {
    await db.insert(meetings).values([
      {
        tenantId,
        title: 'Annual General Body Meeting (AGM) 2027',
        meetingType: 'agm',
        meetingDate: '2027-01-18',
        startTime: '10:30',
        venue: 'Clubhouse Lounge, Podium Level',
        agenda: '1. FY 2025-26 Audited Accounts\n2. Rooftop Solar Net-Metering Tender\n3. Additional EV Chargers in Zone B',
        status: 'scheduled',
        createdByUserId: admin?.id ?? null,
      },
      {
        tenantId,
        title: 'Managing Committee Monthly Review',
        meetingType: 'committee',
        meetingDate: '2026-12-15',
        startTime: '19:00',
        venue: 'Society Office, Tower A',
        agenda: 'Review Razorpay adoption, Car QR Gate rollout & overdue collections.',
        minutes: 'Approved Razorpay live gateway onboarding and HMAC-signed Car QR windshield stickers for all 400 vehicles.',
        resolution: 'Resolution #MC-2026-12: Mandatory QR pass for resident vehicles starting Jan 15, 2027.',
        attendeesCount: 11,
        status: 'completed',
        createdByUserId: admin?.id ?? null,
      },
    ]);
  }

  // 4. Vendors
  const existingVendors = await db.select().from(vendors);
  if (existingVendors.length === 0) {
    await db.insert(vendors).values([
      { tenantId, name: 'ShieldForce Security Services', serviceCategory: 'Security', contactPerson: 'Rajeev Nair', phone: '+91 98220 40001', email: 'ops@shieldforce.in', contractEnd: '2027-12-31', monthlyFee: '68000.00' },
      { tenantId, name: 'CleanNest Facility Care', serviceCategory: 'Housekeeping', contactPerson: 'Prakash Kale', phone: '+91 98220 40002', email: 'billing@cleannest.in', contractEnd: '2027-06-30', monthlyFee: '24500.00' },
      { tenantId, name: 'Otis Elevators India', serviceCategory: 'Lift AMC', contactPerson: 'Vikram Deshpande', phone: '1800-103-6847', email: 'amc@otis.in', contractEnd: '2027-12-31', monthlyFee: '14800.00' },
    ]);
  }

  // 5. Blacklisted Visitors
  const existingBl = await db.select().from(blacklistedVisitors);
  if (existingBl.length === 0) {
    await db.insert(blacklistedVisitors).values([
      {
        tenantId,
        fullName: 'Unverified Sales Agent (Blocked)',
        phone: '9000012345',
        reason: 'Repeated unauthorized entry attempts without resident consent.',
        addedByUserId: admin?.id ?? null,
      },
    ]);
  }

  // 6. Platform Support Tickets
  const existingSup = await db.select().from(supportTickets);
  if (existingSup.length === 0) {
    await db.insert(supportTickets).values([
      {
        ticketNumber: 'SUP-2026-101',
        tenantId,
        createdByUserId: admin?.id ?? null,
        subject: 'Enable WhatsApp notifications for monthly bills',
        message: 'We would like to configure WhatsApp Business API template messages for invoice reminders.',
        priority: 'medium',
        status: 'open',
      },
    ]);
  }

  // 7. Initial Audit Logs
  const existingAudit = await db.select().from(auditLogs);
  if (existingAudit.length === 0) {
    await db.insert(auditLogs).values([
      {
        tenantId,
        userId: admin?.id ?? null,
        actorName: 'System',
        actorRole: 'super_admin',
        action: 'PLATFORM_INIT',
        entityType: 'saas_tenant',
        entityId: tenantId,
        summary: 'SocietyMitra multi-tenant SaaS control plane initialized with Greenfield Heights CHS (600 flats).',
        ipAddress: '127.0.0.1',
      },
      {
        tenantId,
        userId: admin?.id ?? null,
        actorName: 'Ramesh Kulkarni',
        actorRole: 'admin',
        action: 'MODULE_ACTIVATED',
        entityType: 'car_qr',
        summary: 'Enabled HMAC-signed Car QR Gate Automation across Towers A–F.',
        ipAddress: '127.0.0.1',
      },
    ]);
  }

  console.log('Enterprise SaaS modules seeded successfully!');
  await pool.end();
}

seedEnterpriseModules().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
