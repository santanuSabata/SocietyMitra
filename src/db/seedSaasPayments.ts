import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool, saasTenants, saasPayments } from './index';

async function seedSaasPayments() {
  const existing = await db.select().from(saasPayments);
  if (existing.length > 0) {
    console.log(`saas_payments already has ${existing.length} records.`);
    await pool.end();
    return;
  }

  const tenants = await db.select().from(saasTenants);
  const bySlug = Object.fromEntries(tenants.map((t) => [t.slug, t]));

  const rows: (typeof saasPayments.$inferInsert)[] = [];
  if (bySlug['greenfield-heights']) {
    rows.push(
      {
        receiptNumber: 'SAAS-2026-1001',
        tenantId: bySlug['greenfield-heights'].id,
        planName: 'Enterprise',
        billingPeriod: 'Nov 2026',
        amount: '9999.00',
        method: 'netbanking',
        transactionRef: 'RZP-SAAS-88201',
        status: 'paid',
        notes: 'Annual contract monthly installment',
      },
      {
        receiptNumber: 'SAAS-2026-1002',
        tenantId: bySlug['greenfield-heights'].id,
        planName: 'Enterprise',
        billingPeriod: 'Dec 2026',
        amount: '9999.00',
        method: 'upi',
        transactionRef: 'RZP-SAAS-88940',
        status: 'paid',
        notes: 'Paid on time via Razorpay',
      }
    );
  }
  if (bySlug['palm-meadows']) {
    rows.push({
      receiptNumber: 'SAAS-2026-1003',
      tenantId: bySlug['palm-meadows'].id,
      planName: 'Growth',
      billingPeriod: 'Dec 2026',
      amount: '4999.00',
      method: 'card',
      transactionRef: 'RZP-SAAS-89112',
      status: 'paid',
      notes: 'Auto-debit subscription',
    });
  }
  if (bySlug['emerald-greens']) {
    rows.push({
      receiptNumber: 'SAAS-2026-1004',
      tenantId: bySlug['emerald-greens'].id,
      planName: 'Growth',
      billingPeriod: 'Dec 2026',
      amount: '4999.00',
      method: 'cheque',
      transactionRef: 'INV-OVERDUE-004',
      status: 'overdue',
      notes: 'Account suspended pending renewal payment',
    });
  }
  if (bySlug['oceanic-view']) {
    rows.push({
      receiptNumber: 'SAAS-2027-1005',
      tenantId: bySlug['oceanic-view'].id,
      planName: 'Starter',
      billingPeriod: 'Jan 2027',
      amount: '1999.00',
      method: 'upi',
      transactionRef: null,
      status: 'pending',
      notes: 'Due after 30-day trial ends',
    });
  }

  if (rows.length > 0) {
    await db.insert(saasPayments).values(rows).onConflictDoNothing();
  }
  const [chk] = await db.select().from(saasTenants).where(eq(saasTenants.slug, 'greenfield-heights'));
  console.log(`Seeded ${rows.length} SaaS subscription payments (Greenfield ID: ${chk?.id}).`);
  await pool.end();
}

seedSaasPayments().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
