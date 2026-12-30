import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool, units, maintenanceInvoices } from './index';

async function addResidentPendingBills() {
  const [unit] = await db.select().from(units).where(eq(units.flatNumber, 'A-102'));
  if (!unit) {
    throw new Error('Flat A-102 not found. Run npm run db:seed first.');
  }

  const areaCharge = Number((unit.areaSqft * 2.5).toFixed(2));
  const parkingCharge = Number(unit.monthlyParkingFee);

  const bills = [
    {
      invoiceNumber: 'INV-202701-A-102',
      unitId: unit.id,
      billingMonth: 1,
      billingYear: 2027,
      baseAmount: '1500.00',
      areaCharge: areaCharge.toFixed(2),
      waterCharge: '400.00',
      parkingCharge: parkingCharge.toFixed(2),
      sinkingFund: '500.00',
      latePenalty: '0.00',
      totalAmount: (1500 + areaCharge + 400 + parkingCharge + 500).toFixed(2),
      dueDate: '2027-01-15',
      status: 'pending' as const,
    },
    {
      invoiceNumber: 'INV-202702-A-102',
      unitId: unit.id,
      billingMonth: 2,
      billingYear: 2027,
      baseAmount: '1500.00',
      areaCharge: areaCharge.toFixed(2),
      waterCharge: '450.00',
      parkingCharge: parkingCharge.toFixed(2),
      sinkingFund: '500.00',
      latePenalty: '0.00',
      totalAmount: (1500 + areaCharge + 450 + parkingCharge + 500).toFixed(2),
      dueDate: '2027-02-15',
      status: 'pending' as const,
    },
    {
      invoiceNumber: 'INV-202610-A-102',
      unitId: unit.id,
      billingMonth: 10,
      billingYear: 2026,
      baseAmount: '1500.00',
      areaCharge: areaCharge.toFixed(2),
      waterCharge: '400.00',
      parkingCharge: parkingCharge.toFixed(2),
      sinkingFund: '500.00',
      latePenalty: '250.00',
      totalAmount: (1500 + areaCharge + 400 + parkingCharge + 500 + 250).toFixed(2),
      dueDate: '2026-10-15',
      status: 'overdue' as const,
    },
  ];

  for (const b of bills) {
    await db.insert(maintenanceInvoices).values(b).onConflictDoNothing();
  }

  const allA102 = await db
    .select({
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      totalAmount: maintenanceInvoices.totalAmount,
      status: maintenanceInvoices.status,
    })
    .from(maintenanceInvoices)
    .where(eq(maintenanceInvoices.unitId, unit.id));

  console.log('Flat A-102 (resident@societymitra.in) bills:');
  for (const row of allA102) {
    console.log(`  ${row.invoiceNumber}  ₹${row.totalAmount}  [${row.status}]`);
  }
  await pool.end();
}

addResidentPendingBills().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
