import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import {
  db,
  pool,
  towers,
  units,
  users,
  residents,
  vehicles,
  dailyStaff,
  staffAttendance,
  parkingSlots,
  parkingSessions,
  visitorInvites,
  visitorLogs,
  gateEvents,
  maintenanceInvoices,
  payments,
  societyExpenses,
  helpdeskTickets,
  ticketComments,
  amenities,
  amenityBookings,
  notices,
  communityPosts,
  polls,
  pollVotes,
} from './index';

async function seed() {
  console.log('Seeding SocietyMitra demo database (Greenfield Heights CHS)...');

  const existingTowers = await db.select().from(towers);
  if (existingTowers.length > 0) {
    console.log('Database already contains society data. Skipping duplicate seed.');
    await pool.end();
    return;
  }

  // 1. Towers
  const [towerA, towerB] = await db
    .insert(towers)
    .values([
      { societyName: 'Greenfield Heights CHS', name: 'Tower A — Banyan', code: 'A', totalFloors: 3 },
      { societyName: 'Greenfield Heights CHS', name: 'Tower B — Gulmohar', code: 'B', totalFloors: 3 },
    ])
    .returning();

  // 2. Units (12 flats across Towers A & B)
  const unitData = [
    { towerId: towerA.id, flatNumber: 'A-101', floor: 1, areaSqft: 1250, bhkType: '2BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '1101', monthlyParkingFee: '300.00' },
    { towerId: towerA.id, flatNumber: 'A-102', floor: 1, areaSqft: 1580, bhkType: '3BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '1102', monthlyParkingFee: '450.00' },
    { towerId: towerA.id, flatNumber: 'A-201', floor: 2, areaSqft: 1250, bhkType: '2BHK', occupancyStatus: 'tenant_occupied' as const, intercomExt: '1201', monthlyParkingFee: '300.00' },
    { towerId: towerA.id, flatNumber: 'A-202', floor: 2, areaSqft: 1580, bhkType: '3BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '1202', monthlyParkingFee: '450.00' },
    { towerId: towerA.id, flatNumber: 'A-301', floor: 3, areaSqft: 1250, bhkType: '2BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '1301', monthlyParkingFee: '300.00' },
    { towerId: towerA.id, flatNumber: 'A-302', floor: 3, areaSqft: 1850, bhkType: '4BHK', occupancyStatus: 'vacant' as const, intercomExt: '1302', monthlyParkingFee: '0.00' },
    { towerId: towerB.id, flatNumber: 'B-101', floor: 1, areaSqft: 1320, bhkType: '2BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '2101', monthlyParkingFee: '300.00' },
    { towerId: towerB.id, flatNumber: 'B-102', floor: 1, areaSqft: 1620, bhkType: '3BHK', occupancyStatus: 'tenant_occupied' as const, intercomExt: '2102', monthlyParkingFee: '450.00' },
    { towerId: towerB.id, flatNumber: 'B-201', floor: 2, areaSqft: 1320, bhkType: '2BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '2201', monthlyParkingFee: '300.00' },
    { towerId: towerB.id, flatNumber: 'B-202', floor: 2, areaSqft: 1620, bhkType: '3BHK', occupancyStatus: 'owner_occupied' as const, intercomExt: '2202', monthlyParkingFee: '450.00' },
    { towerId: towerB.id, flatNumber: 'B-301', floor: 3, areaSqft: 1320, bhkType: '2BHK', occupancyStatus: 'tenant_occupied' as const, intercomExt: '2301', monthlyParkingFee: '300.00' },
    { towerId: towerB.id, flatNumber: 'B-302', floor: 3, areaSqft: 1620, bhkType: '3BHK', occupancyStatus: 'vacant' as const, intercomExt: '2302', monthlyParkingFee: '0.00' },
  ];

  const insertedUnits = await db.insert(units).values(unitData).returning();
  const unitByFlat = Object.fromEntries(insertedUnits.map((u) => [u.flatNumber, u]));

  // 3. Users (with bcrypt hashed passwords)
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const residentHash = await bcrypt.hash('Resident@123', 10);
  const guardHash = await bcrypt.hash('Guard@123', 10);

  const [adminUser, residentUser, tenantUser, resUser3, guardUser, guardUser2] = await db
    .insert(users)
    .values([
      {
        email: 'admin@societymitra.in',
        passwordHash: adminHash,
        name: 'Ramesh Kulkarni',
        phone: '+91 98201 22334',
        role: 'admin',
        unitId: unitByFlat['A-101'].id,
      },
      {
        email: 'resident@societymitra.in',
        passwordHash: residentHash,
        name: 'Priya Sharma',
        phone: '+91 98202 33445',
        role: 'resident',
        unitId: unitByFlat['A-102'].id,
      },
      {
        email: 'arjun.nair@societymitra.in',
        passwordHash: residentHash,
        name: 'Arjun Nair',
        phone: '+91 98203 44556',
        role: 'resident',
        unitId: unitByFlat['A-201'].id,
      },
      {
        email: 'sneha.patel@societymitra.in',
        passwordHash: residentHash,
        name: 'Sneha Patel',
        phone: '+91 98205 66778',
        role: 'resident',
        unitId: unitByFlat['B-101'].id,
      },
      {
        email: 'guard@societymitra.in',
        passwordHash: guardHash,
        name: 'Vikram Singh',
        phone: '+91 98200 10101',
        role: 'gatekeeper',
        unitId: null,
      },
      {
        email: 'guard2@societymitra.in',
        passwordHash: guardHash,
        name: 'Deepak Yadav',
        phone: '+91 98200 10102',
        role: 'gatekeeper',
        unitId: null,
      },
    ])
    .returning();

  // 4. Residents directory
  await db.insert(residents).values([
    { unitId: unitByFlat['A-101'].id, userId: adminUser.id, fullName: 'Ramesh Kulkarni', relation: 'owner', phone: '+91 98201 22334', email: 'admin@societymitra.in', isPrimary: true, moveInDate: '2021-04-12', emergencyContact: '+91 98201 22335' },
    { unitId: unitByFlat['A-101'].id, fullName: 'Sunita Kulkarni', relation: 'family_member', phone: '+91 98201 22335', isPrimary: false, moveInDate: '2021-04-12' },
    { unitId: unitByFlat['A-102'].id, userId: residentUser.id, fullName: 'Priya Sharma', relation: 'owner', phone: '+91 98202 33445', email: 'resident@societymitra.in', isPrimary: true, moveInDate: '2022-01-10', emergencyContact: '+91 98202 33446' },
    { unitId: unitByFlat['A-102'].id, fullName: 'Rohan Sharma', relation: 'family_member', phone: '+91 98202 33446', isPrimary: false, moveInDate: '2022-01-10' },
    { unitId: unitByFlat['A-201'].id, userId: tenantUser.id, fullName: 'Arjun Nair', relation: 'tenant', phone: '+91 98203 44556', email: 'arjun.nair@societymitra.in', isPrimary: true, moveInDate: '2024-07-01' },
    { unitId: unitByFlat['A-202'].id, fullName: 'Kavita Deshmukh', relation: 'owner', phone: '+91 98204 55112', isPrimary: true, moveInDate: '2020-11-15' },
    { unitId: unitByFlat['A-301'].id, fullName: 'Nitin Joshi', relation: 'owner', phone: '+91 98204 55113', isPrimary: true, moveInDate: '2021-08-20' },
    { unitId: unitByFlat['B-101'].id, userId: resUser3.id, fullName: 'Sneha Patel', relation: 'owner', phone: '+91 98205 66778', email: 'sneha.patel@societymitra.in', isPrimary: true, moveInDate: '2021-02-14' },
    { unitId: unitByFlat['B-102'].id, fullName: 'Karthik Reddy', relation: 'tenant', phone: '+91 98205 66779', isPrimary: true, moveInDate: '2025-01-05' },
    { unitId: unitByFlat['B-201'].id, fullName: 'Anjali Mehta', relation: 'owner', phone: '+91 98205 66780', isPrimary: true, moveInDate: '2020-06-18' },
    { unitId: unitByFlat['B-202'].id, fullName: 'Sandeep Iyer', relation: 'owner', phone: '+91 98205 66781', isPrimary: true, moveInDate: '2022-09-09' },
    { unitId: unitByFlat['B-301'].id, fullName: 'Divya Rao', relation: 'tenant', phone: '+91 98205 66782', isPrimary: true, moveInDate: '2024-11-01' },
  ]);

  // 5. Vehicles
  await db.insert(vehicles).values([
    { unitId: unitByFlat['A-101'].id, vehicleType: 'car', registrationNumber: 'MH 12 AB 4521', makeModel: 'Honda City ZX', color: 'Silver', stickerTag: 'GH-001', rfidTag: 'RFID-A101-1' },
    { unitId: unitByFlat['A-102'].id, vehicleType: 'ev', registrationNumber: 'MH 12 EV 9088', makeModel: 'Tata Nexon EV', color: 'Teal Blue', stickerTag: 'GH-002', rfidTag: 'RFID-A102-1' },
    { unitId: unitByFlat['A-102'].id, vehicleType: 'two_wheeler', registrationNumber: 'MH 12 CD 3319', makeModel: 'Honda Activa 6G', color: 'Pearl White', stickerTag: 'GH-TW-01', rfidTag: 'RFID-A102-2' },
    { unitId: unitByFlat['A-201'].id, vehicleType: 'car', registrationNumber: 'MH 12 KL 7742', makeModel: 'Hyundai Creta SX', color: 'Phantom Black', stickerTag: 'GH-003', rfidTag: 'RFID-A201-1' },
    { unitId: unitByFlat['A-202'].id, vehicleType: 'ev', registrationNumber: 'MH 12 EV 1122', makeModel: 'MG ZS EV', color: 'Red', stickerTag: 'GH-004', rfidTag: 'RFID-A202-1' },
    { unitId: unitByFlat['B-101'].id, vehicleType: 'car', registrationNumber: 'MH 12 PQ 8810', makeModel: 'Maruti Brezza', color: 'Grey', stickerTag: 'GH-005', rfidTag: 'RFID-B101-1' },
    { unitId: unitByFlat['B-102'].id, vehicleType: 'two_wheeler', registrationNumber: 'MH 12 RS 5541', makeModel: 'Ather 450X', color: 'Space Grey', stickerTag: 'GH-TW-02', rfidTag: 'RFID-B102-1' },
    { unitId: unitByFlat['B-202'].id, vehicleType: 'car', registrationNumber: 'MH 12 XY 2025', makeModel: 'Toyota Hycross', color: 'White', stickerTag: 'GH-006', rfidTag: 'RFID-B202-1' },
  ]);

  // 6. Daily Staff
  const insertedStaff = await db
    .insert(dailyStaff)
    .values([
      { fullName: 'Sunita Bai', phone: '+91 97650 11221', role: 'maid', passCode: 'STF101', assignedUnits: ['A-101', 'A-102', 'A-201'], status: 'active' },
      { fullName: 'Lakshmi Devi', phone: '+91 97650 11222', role: 'cook', passCode: 'STF102', assignedUnits: ['A-102', 'B-101'], status: 'active' },
      { fullName: 'Raju Chauhan', phone: '+91 97650 11223', role: 'driver', passCode: 'STF103', assignedUnits: ['A-202', 'B-202'], status: 'active' },
      { fullName: 'Ganesh Mali', phone: '+91 97650 11224', role: 'gardener', passCode: 'STF104', assignedUnits: ['A-101', 'B-101'], status: 'active' },
      { fullName: 'Kishan Verma', phone: '+91 97650 11225', role: 'milkman', passCode: 'STF105', assignedUnits: ['A-101', 'A-102', 'A-202', 'B-101', 'B-201'], status: 'active' },
    ])
    .returning();

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const hoursFromNow = (h: number) => new Date(now.getTime() + h * 3600 * 1000);

  await db.insert(staffAttendance).values([
    { staffId: insertedStaff[0].id, unitId: unitByFlat['A-102'].id, checkedInBy: guardUser.id, entryTime: hoursAgo(2), status: 'inside', notes: 'Morning shift' },
    { staffId: insertedStaff[3].id, unitId: null, checkedInBy: guardUser.id, entryTime: hoursAgo(3), status: 'inside', notes: 'Clubhouse lawn' },
    { staffId: insertedStaff[4].id, unitId: unitByFlat['A-101'].id, checkedInBy: guardUser.id, checkedOutBy: guardUser.id, entryTime: hoursAgo(5), exitTime: hoursAgo(4), status: 'exited', notes: 'Morning delivery done' },
  ]);

  // 7. Parking Slots across Zones A, B, C, V
  const insertedSlots = await db
    .insert(parkingSlots)
    .values([
      // Zone A: Resident Covered
      { slotCode: 'A-P1', zone: 'A', label: 'A-101 Covered', slotType: 'covered_car', unitId: unitByFlat['A-101'].id, status: 'occupied', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      { slotCode: 'A-P2', zone: 'A', label: 'A-201 Covered', slotType: 'covered_car', unitId: unitByFlat['A-201'].id, status: 'reserved', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      { slotCode: 'A-P3', zone: 'A', label: 'B-101 Covered', slotType: 'covered_car', unitId: unitByFlat['B-101'].id, status: 'occupied', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      { slotCode: 'A-P4', zone: 'A', label: 'B-202 Covered', slotType: 'covered_car', unitId: unitByFlat['B-202'].id, status: 'reserved', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      { slotCode: 'A-P5', zone: 'A', label: 'Unassigned Covered', slotType: 'covered_car', unitId: null, status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      { slotCode: 'A-P6', zone: 'A', label: 'Unassigned Covered', slotType: 'covered_car', unitId: null, status: 'maintenance', hourlyRate: '0.00', freeWindowMinutes: 1440 },
      // Zone B: EV Charging Bays
      { slotCode: 'B-EV1', zone: 'B', label: 'EV Fast Charger 1 (7.4kW)', slotType: 'ev_bay', unitId: unitByFlat['A-102'].id, status: 'occupied', hourlyRate: '40.00', freeWindowMinutes: 60 },
      { slotCode: 'B-EV2', zone: 'B', label: 'EV Fast Charger 2 (7.4kW)', slotType: 'ev_bay', unitId: unitByFlat['A-202'].id, status: 'reserved', hourlyRate: '40.00', freeWindowMinutes: 60 },
      { slotCode: 'B-EV3', zone: 'B', label: 'Shared EV Bay 3', slotType: 'ev_bay', unitId: null, status: 'available', hourlyRate: '40.00', freeWindowMinutes: 60 },
      { slotCode: 'B-EV4', zone: 'B', label: 'Shared EV Bay 4', slotType: 'ev_bay', unitId: null, status: 'available', hourlyRate: '40.00', freeWindowMinutes: 60 },
      // Zone C: Two-Wheeler Parking
      { slotCode: 'C-TW1', zone: 'C', label: 'Two-Wheeler Bay 1', slotType: 'two_wheeler', unitId: unitByFlat['A-102'].id, status: 'occupied', hourlyRate: '10.00', freeWindowMinutes: 120 },
      { slotCode: 'C-TW2', zone: 'C', label: 'Two-Wheeler Bay 2', slotType: 'two_wheeler', unitId: unitByFlat['B-102'].id, status: 'reserved', hourlyRate: '10.00', freeWindowMinutes: 120 },
      { slotCode: 'C-TW3', zone: 'C', label: 'Two-Wheeler Bay 3', slotType: 'two_wheeler', unitId: null, status: 'available', hourlyRate: '10.00', freeWindowMinutes: 120 },
      { slotCode: 'C-TW4', zone: 'C', label: 'Two-Wheeler Bay 4', slotType: 'two_wheeler', unitId: null, status: 'available', hourlyRate: '10.00', freeWindowMinutes: 120 },
      // Zone V: Visitor & Delivery Parking
      { slotCode: 'V-01', zone: 'V', label: 'Visitor Bay 1 (Near Gate)', slotType: 'visitor', unitId: null, status: 'occupied', hourlyRate: '30.00', freeWindowMinutes: 120 },
      { slotCode: 'V-02', zone: 'V', label: 'Visitor Bay 2 (Near Gate)', slotType: 'visitor', unitId: null, status: 'occupied', hourlyRate: '30.00', freeWindowMinutes: 120 },
      { slotCode: 'V-03', zone: 'V', label: 'Visitor Bay 3', slotType: 'visitor', unitId: null, status: 'available', hourlyRate: '30.00', freeWindowMinutes: 120 },
      { slotCode: 'V-04', zone: 'V', label: 'Visitor Bay 4', slotType: 'visitor', unitId: null, status: 'available', hourlyRate: '30.00', freeWindowMinutes: 120 },
      { slotCode: 'V-05', zone: 'V', label: 'Delivery Quick-Stop 1', slotType: 'visitor', unitId: null, status: 'available', hourlyRate: '20.00', freeWindowMinutes: 45 },
      { slotCode: 'V-06', zone: 'V', label: 'Delivery Quick-Stop 2', slotType: 'visitor', unitId: null, status: 'available', hourlyRate: '20.00', freeWindowMinutes: 45 },
    ])
    .returning();

  const slotByCode = Object.fromEntries(insertedSlots.map((s) => [s.slotCode, s]));

  // 8. Pre-approved Visitor Invites (6-digit OTPs)
  const insertedInvites = await db
    .insert(visitorInvites)
    .values([
      {
        unitId: unitByFlat['A-102'].id,
        createdByUserId: residentUser.id,
        visitorName: 'Meera & Sanjay Kapoor',
        visitorPhone: '+91 98111 22334',
        purpose: 'guest',
        vehiclePlate: 'MH 14 GT 2211',
        inviteType: 'single_use',
        passCode: '482910',
        qrPayload: JSON.stringify({ code: '482910', flat: 'A-102', name: 'Meera & Sanjay Kapoor', society: 'Greenfield Heights CHS' }),
        validFrom: hoursAgo(1),
        validUntil: hoursFromNow(12),
        status: 'active',
      },
      {
        unitId: unitByFlat['A-102'].id,
        createdByUserId: residentUser.id,
        visitorName: 'Urban Company Electrician',
        visitorPhone: '+91 98111 55667',
        purpose: 'vendor',
        inviteType: 'single_use',
        passCode: '739154',
        qrPayload: JSON.stringify({ code: '739154', flat: 'A-102', name: 'Urban Company Electrician', society: 'Greenfield Heights CHS' }),
        validFrom: hoursAgo(1),
        validUntil: hoursFromNow(8),
        status: 'active',
      },
      {
        unitId: unitByFlat['B-101'].id,
        createdByUserId: resUser3.id,
        visitorName: 'Amazon Prime Delivery',
        visitorPhone: '+91 98111 88990',
        purpose: 'delivery',
        inviteType: 'recurring',
        passCode: '605218',
        qrPayload: JSON.stringify({ code: '605218', flat: 'B-101', name: 'Amazon Prime Delivery', society: 'Greenfield Heights CHS' }),
        validFrom: hoursAgo(24),
        validUntil: hoursFromNow(168),
        status: 'active',
      },
    ])
    .returning();

  // 9. Visitor Logs
  const insertedLogs = await db
    .insert(visitorLogs)
    .values([
      {
        unitId: unitByFlat['A-202'].id,
        visitorName: 'Rajesh Malhotra',
        visitorPhone: '+91 99220 11445',
        purpose: 'guest',
        vehiclePlate: 'MH 12 TR 6601',
        guardUserId: guardUser.id,
        parkingSlotId: slotByCode['V-01'].id,
        entryTime: hoursAgo(5.2),
        status: 'inside',
        approvedByUserId: adminUser.id,
        notes: 'Family lunch visit — parked in V-01 (overstaying free window)',
      },
      {
        unitId: unitByFlat['B-101'].id,
        inviteId: insertedInvites[2].id,
        visitorName: 'Blinkit Delivery — Rohit',
        visitorPhone: '+91 99220 33441',
        purpose: 'delivery',
        vehiclePlate: 'MH 12 DL 9981',
        guardUserId: guardUser.id,
        parkingSlotId: slotByCode['V-02'].id,
        entryTime: hoursAgo(0.6),
        status: 'inside',
        notes: 'Pre-approved delivery at Tower B',
      },
      {
        unitId: unitByFlat['A-101'].id,
        visitorName: 'Swiggy Instamart',
        visitorPhone: '+91 99220 77881',
        purpose: 'delivery',
        guardUserId: guardUser2.id,
        entryTime: hoursAgo(3),
        exitTime: hoursAgo(2.7),
        status: 'exited',
        notes: 'Dropped at intercom door',
      },
      {
        unitId: unitByFlat['B-201'].id,
        visitorName: 'Unverified Sales Agent',
        visitorPhone: '+91 90000 12345',
        purpose: 'vendor',
        guardUserId: guardUser.id,
        entryTime: hoursAgo(4),
        status: 'denied',
        denialReason: 'No prior appointment and resident declined intercom approval',
      },
    ])
    .returning();

  // 10. Parking Sessions (including one active overstay session!)
  await db.insert(parkingSessions).values([
    {
      slotId: slotByCode['V-01'].id,
      visitorLogId: insertedLogs[0].id,
      vehiclePlate: 'MH 12 TR 6601',
      vehicleType: 'car',
      unitId: unitByFlat['A-202'].id,
      ticketCode: 'PK-V01-1001',
      entryTime: hoursAgo(5.2),
      expectedExitTime: hoursAgo(3.2),
      feeAmount: '90.00',
      paymentStatus: 'pending',
      status: 'overstay',
      notes: 'Exceeded 2-hour free visitor window',
    },
    {
      slotId: slotByCode['V-02'].id,
      visitorLogId: insertedLogs[1].id,
      vehiclePlate: 'MH 12 DL 9981',
      vehicleType: 'two_wheeler',
      unitId: unitByFlat['B-101'].id,
      ticketCode: 'PK-V02-1002',
      entryTime: hoursAgo(0.6),
      expectedExitTime: hoursFromNow(1.4),
      feeAmount: '0.00',
      paymentStatus: 'free',
      status: 'active',
      notes: 'Within free window',
    },
    {
      slotId: slotByCode['B-EV1'].id,
      vehiclePlate: 'MH 12 EV 9088',
      vehicleType: 'ev',
      unitId: unitByFlat['A-102'].id,
      ticketCode: 'PK-EV1-1003',
      entryTime: hoursAgo(1.5),
      expectedExitTime: hoursFromNow(0.5),
      feeAmount: '40.00',
      paymentStatus: 'pending',
      status: 'active',
      notes: 'EV charging session',
    },
  ]);

  // 11. Gate Events
  await db.insert(gateEvents).values([
    { gateName: 'Main Entry', action: 'opened', actorUserId: guardUser.id, referenceType: 'visitor_log', referenceId: insertedLogs[0].id, summary: 'Visitor Rajesh Malhotra checked in to A-202 (Slot V-01)', createdAt: hoursAgo(5.2) },
    { gateName: 'Main Entry', action: 'denied', actorUserId: guardUser.id, referenceType: 'visitor_log', referenceId: insertedLogs[3].id, summary: 'Entry denied for Unverified Sales Agent visiting B-201', createdAt: hoursAgo(4) },
    { gateName: 'Main Entry', action: 'alert', actorUserId: guardUser.id, referenceType: 'parking_slot', referenceId: slotByCode['V-01'].id, summary: 'Overstay alert triggered for MH 12 TR 6601 at Zone V-01', createdAt: hoursAgo(1.1) },
    { gateName: 'Main Entry', action: 'opened', actorUserId: guardUser.id, referenceType: 'visitor_log', referenceId: insertedLogs[1].id, summary: 'Blinkit Delivery checked in for B-101 (Slot V-02)', createdAt: hoursAgo(0.6) },
  ]);

  // 12. Maintenance Invoices & Payments
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
  const prevYear = curMonth === 1 ? curYear - 1 : curYear;

  const occupiedUnits = insertedUnits.filter((u) => u.occupancyStatus !== 'vacant');
  const invoiceValues = occupiedUnits.map((u, idx) => {
    const areaCharge = Number((u.areaSqft * 2.5).toFixed(2));
    const baseAmount = 1500;
    const waterCharge = 400;
    const parkingCharge = Number(u.monthlyParkingFee);
    const sinkingFund = 500;
    const latePenalty = idx === 3 || idx === 7 ? 250 : 0;
    const totalAmount = Number(
      (baseAmount + areaCharge + waterCharge + parkingCharge + sinkingFund + latePenalty).toFixed(2)
    );
    const status =
      idx < 4 ? 'paid' : idx === 3 || idx === 7 ? 'overdue' : idx % 2 === 0 ? 'pending' : 'overdue';
    const finalStatus = idx < 4 ? 'paid' : idx === 4 || idx === 6 ? 'pending' : 'overdue';
    void status;

    return {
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
      dueDate: `${curYear}-${String(curMonth).padStart(2, '0')}-15`,
      status: finalStatus as 'paid' | 'pending' | 'overdue',
    };
  });

  // Also add 2 previous month paid invoices for A-101 and A-102
  const prevInvoices = [unitByFlat['A-101'], unitByFlat['A-102']].map((u) => {
    const areaCharge = Number((u.areaSqft * 2.5).toFixed(2));
    const parkingCharge = Number(u.monthlyParkingFee);
    const totalAmount = Number((1500 + areaCharge + 400 + parkingCharge + 500).toFixed(2));
    return {
      invoiceNumber: `INV-${prevYear}${String(prevMonth).padStart(2, '0')}-${u.flatNumber}`,
      unitId: u.id,
      billingMonth: prevMonth,
      billingYear: prevYear,
      baseAmount: '1500.00',
      areaCharge: areaCharge.toFixed(2),
      waterCharge: '400.00',
      parkingCharge: parkingCharge.toFixed(2),
      sinkingFund: '500.00',
      latePenalty: '0.00',
      totalAmount: totalAmount.toFixed(2),
      dueDate: `${prevYear}-${String(prevMonth).padStart(2, '0')}-15`,
      status: 'paid' as const,
    };
  });

  const insertedInvoices = await db
    .insert(maintenanceInvoices)
    .values([...prevInvoices, ...invoiceValues])
    .returning();

  const paidInvoices = insertedInvoices.filter((inv) => inv.status === 'paid');
  await db.insert(payments).values(
    paidInvoices.map((inv, idx) => ({
      receiptNumber: `RCP-${curYear}-${String(1001 + idx)}`,
      invoiceId: inv.id,
      unitId: inv.unitId,
      amount: inv.totalAmount,
      method: (['upi', 'netbanking', 'card', 'upi', 'cheque', 'upi'][idx % 6]) as 'upi' | 'netbanking' | 'card' | 'cheque',
      transactionRef: `TXN${curYear}${String(88400 + idx)}`,
      paidByUserId: idx % 2 === 0 ? residentUser.id : adminUser.id,
      paidAt: hoursAgo(24 * (idx + 2)),
      notes: 'Maintenance payment received',
    }))
  );

  // 13. Society Expenses
  const todayStr = now.toISOString().split('T')[0];
  await db.insert(societyExpenses).values([
    { voucherNumber: 'EXP-2026-001', category: 'security', vendorName: 'ShieldForce Security Services', description: 'Monthly guard retainer (6 guards, 24x7 shifts)', amount: '68000.00', expenseDate: todayStr, status: 'paid', recordedByUserId: adminUser.id, invoiceRef: 'SF-4421' },
    { voucherNumber: 'EXP-2026-002', category: 'housekeeping', vendorName: 'CleanNest Facility Care', description: 'Common area sweeping, garbage collection & lobby care', amount: '24500.00', expenseDate: todayStr, status: 'paid', recordedByUserId: adminUser.id, invoiceRef: 'CN-119' },
    { voucherNumber: 'EXP-2026-003', category: 'electricity', vendorName: 'MSEDCL Common Meter', description: 'Lift, corridor lights, water pump & EV bay meter bill', amount: '31200.00', expenseDate: todayStr, status: 'paid', recordedByUserId: adminUser.id, invoiceRef: 'MS-90821' },
    { voucherNumber: 'EXP-2026-004', category: 'lift', vendorName: 'Otis Elevators AMC', description: 'Quarterly preventive maintenance — Towers A & B', amount: '14800.00', expenseDate: todayStr, status: 'pending', recordedByUserId: adminUser.id, invoiceRef: 'OT-553' },
  ]);

  // 14. Helpdesk Tickets & Comments
  const insertedTickets = await db
    .insert(helpdeskTickets)
    .values([
      {
        ticketNumber: 'TKT-2026-101',
        unitId: unitByFlat['A-102'].id,
        createdByUserId: residentUser.id,
        category: 'plumbing',
        priority: 'high',
        title: 'Minor seepage near master bathroom ceiling',
        description: 'Noticing dampness and small water droplets near the vent shaft since yesterday morning. Request plumber inspection.',
        assignedTo: 'Mahesh Yadav (Plumber)',
        status: 'in_progress',
      },
      {
        ticketNumber: 'TKT-2026-102',
        unitId: unitByFlat['B-101'].id,
        createdByUserId: resUser3.id,
        category: 'lift',
        priority: 'urgent',
        title: 'Tower B lift door sensor hesitating on Floor 1',
        description: 'Lift door reopens twice before closing during evening rush hour.',
        assignedTo: 'Otis Elevators AMC',
        status: 'open',
      },
      {
        ticketNumber: 'TKT-2026-103',
        unitId: unitByFlat['A-201'].id,
        createdByUserId: tenantUser.id,
        category: 'parking',
        priority: 'medium',
        title: 'Visitor vehicle frequently blocking A-P2 turn radius',
        description: 'Please instruct gatekeepers to guide delivery vans strictly into Zone V-05/V-06.',
        assignedTo: 'Vikram Singh (Head Guard)',
        status: 'resolved',
        resolvedAt: hoursAgo(12),
      },
      {
        ticketNumber: 'TKT-2026-104',
        unitId: unitByFlat['A-101'].id,
        createdByUserId: adminUser.id,
        category: 'electrical',
        priority: 'low',
        title: 'LED strip flickering in Tower A lobby',
        description: 'Warm white tube light near notice board needs replacement.',
        assignedTo: 'Suresh Verma (Electrician)',
        status: 'open',
      },
    ])
    .returning();

  await db.insert(ticketComments).values([
    { ticketId: insertedTickets[0].id, userId: adminUser.id, comment: 'Assigned to Mahesh Yadav. Inspection scheduled for 4:00 PM today.', isInternal: false },
    { ticketId: insertedTickets[0].id, userId: residentUser.id, comment: 'Thanks, we will be home after 3:30 PM.', isInternal: false },
    { ticketId: insertedTickets[2].id, userId: guardUser.id, comment: 'Cones placed near A-P2 and guards briefed for Zone V delivery routing.', isInternal: false },
  ]);

  // 15. Amenities & Bookings
  const insertedAmenities = await db
    .insert(amenities)
    .values([
      { name: 'Clubhouse Lounge', code: 'CLUB', description: 'Air-conditioned lounge for society gatherings, meetings, and indoor games.', location: 'Podium Level, Tower A', capacity: 40, hourlyRate: '500.00', dailyRate: '3000.00', openTime: '08:00', closeTime: '22:00', bookingMode: 'both' },
      { name: 'Grand Banquet Hall', code: 'BANQ', description: 'Full event hall with stage, chairs, and catering pantry access.', location: 'Podium Level, Center', capacity: 120, hourlyRate: '1500.00', dailyRate: '8500.00', openTime: '09:00', closeTime: '23:00', bookingMode: 'daily' },
      { name: 'Fitness Center & Gym', code: 'GYM', description: 'Cardio machines, free weights, yoga mats, and trainer hours.', location: 'Ground Floor, Tower B', capacity: 15, hourlyRate: '100.00', dailyRate: '0.00', openTime: '05:30', closeTime: '22:00', bookingMode: 'hourly' },
      { name: 'Swimming Pool', code: 'POOL', description: 'Temperature-controlled rooftop lap & kids splash pool.', location: 'Terrace, Clubhouse', capacity: 25, hourlyRate: '150.00', dailyRate: '0.00', openTime: '06:00', closeTime: '20:30', bookingMode: 'hourly' },
      { name: 'Guest Suite (AC)', code: 'SUITE', description: 'Furnished 1BHK guest room exclusively for residents’ visiting relatives.', location: 'Floor 1, Clubhouse', capacity: 3, hourlyRate: '0.00', dailyRate: '1800.00', openTime: '12:00', closeTime: '11:00', bookingMode: 'daily' },
    ])
    .returning();

  const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().split('T')[0];
  await db.insert(amenityBookings).values([
    {
      amenityId: insertedAmenities[0].id,
      unitId: unitByFlat['A-102'].id,
      bookedByUserId: residentUser.id,
      bookingDate: tomorrowStr,
      startTime: '18:00',
      endTime: '20:00',
      slotType: 'hourly',
      amount: '1000.00',
      status: 'confirmed',
      purpose: 'Kids birthday cake cutting',
    },
    {
      amenityId: insertedAmenities[3].id,
      unitId: unitByFlat['B-101'].id,
      bookedByUserId: resUser3.id,
      bookingDate: todayStr,
      startTime: '07:00',
      endTime: '08:00',
      slotType: 'hourly',
      amount: '150.00',
      status: 'confirmed',
      purpose: 'Morning lap session',
    },
  ]);

  // 16. Notices
  await db.insert(notices).values([
    {
      title: 'Annual General Body Meeting (AGM) — Schedule & Agenda',
      body: 'All flat owners are invited to attend the AGM on Sunday at 10:30 AM in the Clubhouse Lounge. Key agenda items include audited FY accounts, solar rooftop tender approval, and EV charger tariff policy.',
      category: 'event',
      priority: 'high',
      isPinned: true,
      createdByUserId: adminUser.id,
    },
    {
      title: 'Overhead Water Tank Cleaning — Supply Pause',
      body: 'Quarterly chlorination and cleaning of Tower A & B overhead tanks is scheduled this Thursday from 11:00 AM to 3:00 PM. Residents are requested to store sufficient water in advance.',
      category: 'maintenance',
      priority: 'critical',
      isPinned: true,
      createdByUserId: adminUser.id,
    },
    {
      title: 'Visitor Parking Rules & Overtime Tariff Reminder',
      body: 'First 2 hours in Zone V (Visitor Parking) are complimentary. Beyond 2 hours, ₹30/hour applies automatically at the exit gate. Please pre-approve guests with 6-digit OTP for smooth entry.',
      category: 'security',
      priority: 'normal',
      isPinned: false,
      createdByUserId: adminUser.id,
    },
  ]);

  // 17. Community Posts
  await db.insert(communityPosts).values([
    {
      unitId: unitByFlat['A-102'].id,
      authorUserId: residentUser.id,
      postType: 'recommendation',
      title: 'Reliable Home Tutor for Class 8 Maths?',
      content: 'Looking for recommendations from Tower A/B parents for a weekend Maths & Science tutor near Greenfield Heights.',
      likesCount: 5,
    },
    {
      unitId: unitByFlat['B-101'].id,
      authorUserId: resUser3.id,
      postType: 'lost_found',
      title: 'Found: Car key fob near Clubhouse lawn',
      content: 'Found a black Hyundai key fob with a leather keychain near the seating bench this morning. Deposited at the Main Security Gate.',
      likesCount: 8,
    },
    {
      unitId: unitByFlat['A-101'].id,
      authorUserId: adminUser.id,
      postType: 'discussion',
      title: 'Weekend Yoga & Walking Group — Join Us!',
      content: 'Several residents are starting a casual 6:30 AM yoga & stretching session at the podium lawn on Saturdays and Sundays. Drop by!',
      likesCount: 14,
    },
  ]);

  // 18. Polls & Votes
  const [poll1, poll2] = await db
    .insert(polls)
    .values([
      {
        question: 'Should we install 2 additional EV fast chargers in Zone B?',
        description: 'Estimated cost ₹1.8L funded via sinking fund reserve.',
        optionsJson: ['Yes, approve immediately', 'Phase it after 6 months', 'No, keep current 2 bays'],
        createdByUserId: adminUser.id,
        isActive: true,
      },
      {
        question: 'Preferred timing for Sunday Kids Cultural Evening?',
        description: 'Clubhouse amphitheater booking.',
        optionsJson: ['5:00 PM – 7:00 PM', '6:00 PM – 8:00 PM', '7:00 PM – 9:00 PM'],
        createdByUserId: adminUser.id,
        isActive: true,
      },
    ])
    .returning();

  await db.insert(pollVotes).values([
    { pollId: poll1.id, userId: adminUser.id, optionIndex: 0 },
    { pollId: poll1.id, userId: residentUser.id, optionIndex: 0 },
    { pollId: poll1.id, userId: tenantUser.id, optionIndex: 1 },
    { pollId: poll2.id, userId: residentUser.id, optionIndex: 1 },
    { pollId: poll2.id, userId: resUser3.id, optionIndex: 0 },
  ]);

  // Verify count quickly
  const [check] = await db.select().from(towers).where(eq(towers.code, 'A'));
  console.log(`Seed complete! Society: ${check.societyName}`);
  console.log('Demo Credentials:');
  console.log('  Admin:      admin@societymitra.in     / Admin@123');
  console.log('  Resident:   resident@societymitra.in  / Resident@123');
  console.log('  Gatekeeper: guard@societymitra.in     / Guard@123');
  await pool.end();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await pool.end();
  process.exit(1);
});
