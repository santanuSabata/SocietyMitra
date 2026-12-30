import 'dotenv/config';
import { eq } from 'drizzle-orm';
import {
  db,
  pool,
  towers,
  units,
  residents,
  vehicles,
  maintenanceInvoices,
  payments,
  users,
} from './index';

const TOWER_DEFS = [
  { code: 'A', name: 'Tower A — Banyan', totalFloors: 25 },
  { code: 'B', name: 'Tower B — Gulmohar', totalFloors: 25 },
  { code: 'C', name: 'Tower C — Peepal', totalFloors: 25 },
  { code: 'D', name: 'Tower D — Neem', totalFloors: 25 },
  { code: 'E', name: 'Tower E — Ashoka', totalFloors: 25 },
  { code: 'F', name: 'Tower F — Magnolia', totalFloors: 25 },
];

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
  'Rohan', 'Karan', 'Vikram', 'Rahul', 'Amit', 'Suresh', 'Mahesh', 'Nikhil', 'Pranav', 'Siddharth',
  'Ananya', 'Diya', 'Priya', 'Sneha', 'Kavita', 'Meera', 'Pooja', 'Neha', 'Ritu', 'Sunita',
  'Anjali', 'Divya', 'Shruti', 'Swati', 'Nandini', 'Kirti', 'Tanvi', 'Shreya', 'Aditi', 'Bhavna',
];

const LAST_NAMES = [
  'Sharma', 'Verma', 'Patel', 'Kulkarni', 'Deshmukh', 'Joshi', 'Nair', 'Reddy', 'Iyer', 'Mehta',
  'Gupta', 'Singh', 'Rao', 'Malhotra', 'Kapoor', 'Agarwal', 'Banerjee', 'Chatterjee', 'Bhatt', 'Shah',
  'Chauhan', 'Jain', 'Mishra', 'Tiwari', 'Yadav', 'Saxena', 'Menon', 'Pillai', 'Kamble', 'Pawer',
];

const CAR_MODELS = [
  'Maruti Swift ZXi', 'Hyundai Creta SX', 'Tata Nexon XZ+', 'Honda City V', 'Kia Seltos HTX',
  'Toyota Innova Hycross', 'Mahindra XUV700', 'Maruti Baleno Alpha', 'Skoda Kushaq', 'MG Hector',
];

const EV_MODELS = ['Tata Nexon EV', 'MG ZS EV', 'Tata Punch EV', 'Mahindra BE 6', 'Hyundai Ioniq 5'];
const TW_MODELS = ['Honda Activa 6G', 'TVS Jupiter', 'Ather 450X', 'Ola S1 Pro', 'Royal Enfield Classic 350'];
const COLORS = ['White', 'Silver', 'Grey', 'Black', 'Blue', 'Red', 'Teal'];

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function seed600Flats() {
  console.log('Seeding 600 flats (6 towers × 100 flats per tower) for Greenfield Heights CHS...');

  // 1. Ensure all 6 towers exist with totalFloors = 25
  const towerMap = new Map<string, number>();
  for (const def of TOWER_DEFS) {
    const existing = await db.select().from(towers).where(eq(towers.code, def.code));
    if (existing.length > 0) {
      await db
        .update(towers)
        .set({ totalFloors: def.totalFloors, name: def.name })
        .where(eq(towers.id, existing[0].id));
      towerMap.set(def.code, existing[0].id);
    } else {
      const [inserted] = await db
        .insert(towers)
        .values({
          societyName: 'Greenfield Heights CHS',
          code: def.code,
          name: def.name,
          totalFloors: def.totalFloors,
        })
        .returning();
      towerMap.set(def.code, inserted.id);
    }
  }

  // 2. Fetch existing flat numbers so seeding is 100% idempotent
  const existingUnits = await db.select({ id: units.id, flatNumber: units.flatNumber }).from(units);
  const existingFlatSet = new Set(existingUnits.map((u) => u.flatNumber));

  // Generate 25 floors × 4 flats per floor = 100 flats per tower (600 total)
  const unitsToInsert: {
    towerId: number;
    flatNumber: string;
    floor: number;
    areaSqft: number;
    bhkType: string;
    occupancyStatus: 'owner_occupied' | 'tenant_occupied' | 'vacant';
    intercomExt: string;
    monthlyParkingFee: string;
  }[] = [];

  for (let tIdx = 0; tIdx < TOWER_DEFS.length; tIdx++) {
    const code = TOWER_DEFS[tIdx].code;
    const towerId = towerMap.get(code)!;

    for (let floor = 1; floor <= 25; floor++) {
      for (let pos = 1; pos <= 4; pos++) {
        const flatNo = `${floor}${String(pos).padStart(2, '0')}`;
        const flatNumber = `${code}-${flatNo}`;
        if (existingFlatSet.has(flatNumber)) continue;

        const seq = tIdx * 100 + (floor - 1) * 4 + pos;
        const bhkType = pos === 1 || pos === 4 ? '2BHK' : floor >= 20 && pos === 2 ? '4BHK' : '3BHK';
        const areaSqft = bhkType === '2BHK' ? 1240 + (tIdx % 3) * 40 : bhkType === '3BHK' ? 1580 + (tIdx % 3) * 50 : 2100;
        const occupancyStatus: 'owner_occupied' | 'tenant_occupied' | 'vacant' =
          seq % 9 === 0 ? 'vacant' : seq % 4 === 0 ? 'tenant_occupied' : 'owner_occupied';
        const monthlyParkingFee =
          occupancyStatus === 'vacant' ? '0.00' : bhkType === '2BHK' ? '300.00' : bhkType === '3BHK' ? '450.00' : '600.00';
        const intercomExt = `${tIdx + 1}${String(floor).padStart(2, '0')}${pos}`;

        unitsToInsert.push({
          towerId,
          flatNumber,
          floor,
          areaSqft,
          bhkType,
          occupancyStatus,
          intercomExt,
          monthlyParkingFee,
        });
      }
    }
  }

  console.log(`Inserting ${unitsToInsert.length} new flats (existing: ${existingUnits.length})...`);
  const insertedUnits: {
    id: number;
    flatNumber: string;
    areaSqft: number;
    occupancyStatus: 'owner_occupied' | 'tenant_occupied' | 'vacant';
    monthlyParkingFee: string;
  }[] = [];

  for (const batch of chunk(unitsToInsert, 100)) {
    const rows = await db
      .insert(units)
      .values(batch)
      .returning({
        id: units.id,
        flatNumber: units.flatNumber,
        areaSqft: units.areaSqft,
        occupancyStatus: units.occupancyStatus,
        monthlyParkingFee: units.monthlyParkingFee,
      });
    insertedUnits.push(...rows);
  }

  // 3. Seed primary resident + optional vehicle + current month invoice for newly added occupied units
  const [adminUser] = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
  const now = new Date();
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();
  const dueDate = `${curYear}-${String(curMonth).padStart(2, '0')}-15`;

  const existingRegs = await db.select({ reg: vehicles.registrationNumber }).from(vehicles);
  const usedRegs = new Set(existingRegs.map((r) => r.reg));

  const residentsToInsert: (typeof residents.$inferInsert)[] = [];
  const vehiclesToInsert: (typeof vehicles.$inferInsert)[] = [];
  const invoicesToInsert: (typeof maintenanceInvoices.$inferInsert)[] = [];

  insertedUnits.forEach((u, idx) => {
    if (u.occupancyStatus === 'vacant') return;

    const firstName = FIRST_NAMES[idx % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(idx * 7 + Math.floor(idx / 5)) % LAST_NAMES.length];
    const fullName = `${firstName} ${lastName}`;
    const phoneSuffix = String(10000 + (idx % 89999)).padStart(5, '0');
    const phone = `+91 98${String(300 + (idx % 69)).padStart(3, '0')} ${phoneSuffix}`;
    const email = `${firstName.toLowerCase()}.${u.flatNumber.toLowerCase().replace('-', '')}@societymitra.in`;

    residentsToInsert.push({
      unitId: u.id,
      fullName,
      relation: u.occupancyStatus === 'tenant_occupied' ? 'tenant' : 'owner',
      phone,
      email,
      isPrimary: true,
      moveInDate: `${2020 + (idx % 6)}-${String((idx % 12) + 1).padStart(2, '0')}-${String((idx % 27) + 1).padStart(2, '0')}`,
    });

    // ~75% of occupied flats get a registered vehicle
    if (idx % 4 !== 3) {
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const l1 = letters[idx % letters.length];
      const l2 = letters[(idx * 3 + 5) % letters.length];
      const num = String(1000 + ((idx * 13) % 8999));
      const reg = `MH 12 ${l1}${l2} ${num}`;
      if (!usedRegs.has(reg)) {
        usedRegs.add(reg);
        const vehicleType: 'car' | 'two_wheeler' | 'ev' =
          idx % 7 === 0 ? 'ev' : idx % 3 === 0 ? 'two_wheeler' : 'car';
        const makeModel =
          vehicleType === 'ev'
            ? EV_MODELS[idx % EV_MODELS.length]
            : vehicleType === 'two_wheeler'
            ? TW_MODELS[idx % TW_MODELS.length]
            : CAR_MODELS[idx % CAR_MODELS.length];
        vehiclesToInsert.push({
          unitId: u.id,
          vehicleType,
          registrationNumber: reg,
          makeModel,
          color: COLORS[idx % COLORS.length],
          stickerTag: `GH-${u.flatNumber}`,
          rfidTag: `RFID-${u.flatNumber.replace('-', '')}-1`,
        });
      }
    }

    // Current-month maintenance invoice
    const baseAmount = 1500;
    const areaCharge = Number((u.areaSqft * 2.5).toFixed(2));
    const waterCharge = 400;
    const parkingCharge = Number(u.monthlyParkingFee);
    const sinkingFund = 500;
    const status: 'paid' | 'pending' | 'overdue' =
      idx % 10 === 0 ? 'overdue' : idx % 4 === 0 ? 'pending' : 'paid';
    const latePenalty = status === 'overdue' ? 250 : 0;
    const totalAmount = Number(
      (baseAmount + areaCharge + waterCharge + parkingCharge + sinkingFund + latePenalty).toFixed(2)
    );

    invoicesToInsert.push({
      invoiceNumber: `INV-${curYear}${String(curMonth).padStart(2, '0')}-${u.flatNumber}`,
      unitId: u.id,
      billingMonth: curMonth,
      billingYear: curYear,
      baseAmount: baseAmount.toFixed(2),
      areaCharge: areaCharge.toFixed(2),
      waterCharge: waterCharge.toFixed(2),
      parkingCharge: parkingCharge.toFixed(2),
      sinkingFund: sinkingFund.toFixed(2),
      latePenalty: latePenalty.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      dueDate,
      status,
    });
  });

  console.log(`Inserting ${residentsToInsert.length} residents, ${vehiclesToInsert.length} vehicles, ${invoicesToInsert.length} invoices...`);

  for (const batch of chunk(residentsToInsert, 100)) {
    await db.insert(residents).values(batch);
  }
  for (const batch of chunk(vehiclesToInsert, 100)) {
    await db.insert(vehicles).values(batch).onConflictDoNothing();
  }

  const insertedInvoices: { id: number; unitId: number; totalAmount: string; status: string; flatTag: string }[] = [];
  for (const batch of chunk(invoicesToInsert, 100)) {
    const rows = await db
      .insert(maintenanceInvoices)
      .values(batch)
      .onConflictDoNothing()
      .returning({
        id: maintenanceInvoices.id,
        unitId: maintenanceInvoices.unitId,
        totalAmount: maintenanceInvoices.totalAmount,
        status: maintenanceInvoices.status,
        invoiceNumber: maintenanceInvoices.invoiceNumber,
      });
    insertedInvoices.push(
      ...rows.map((r) => ({ ...r, flatTag: r.invoiceNumber.split('-').slice(2).join('') }))
    );
  }

  const paidInvoices = insertedInvoices.filter((i) => i.status === 'paid');
  const payValues = paidInvoices.map((inv, idx) => ({
    receiptNumber: `RCP-${curYear}${String(curMonth).padStart(2, '0')}-${inv.flatTag}-${idx + 1}`,
    invoiceId: inv.id,
    unitId: inv.unitId,
    amount: inv.totalAmount,
    method: (['upi', 'netbanking', 'card', 'upi', 'cheque'][idx % 5]) as
      | 'upi'
      | 'netbanking'
      | 'card'
      | 'cheque',
    transactionRef: `TXN${curYear}${String(curMonth).padStart(2, '0')}${String(10000 + idx)}`,
    paidByUserId: adminUser?.id ?? null,
    paidAt: new Date(now.getTime() - (idx % 12) * 86400000),
    notes: 'Maintenance payment received',
  }));

  for (const batch of chunk(payValues, 100)) {
    await db.insert(payments).values(batch).onConflictDoNothing();
  }

  // Verify final counts per tower
  const allTowers = await db.select().from(towers);
  const allUnits = await db.select({ towerId: units.towerId }).from(units);
  console.log('\nFinal flat counts by tower:');
  for (const t of allTowers.sort((a, b) => a.code.localeCompare(b.code))) {
    const cnt = allUnits.filter((u) => u.towerId === t.id).length;
    console.log(`  ${t.name}: ${cnt} flats`);
  }
  console.log(`Total flats: ${allUnits.length}`);
  await pool.end();
}

seed600Flats().catch(async (err) => {
  console.error('600-flat seed failed:', err);
  await pool.end();
  process.exit(1);
});
