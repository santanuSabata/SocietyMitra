import {
  DEFAULT_SOCIETY_NAME,
  getWorkspaceMeta,
  markWorkspaceSeeded,
  upsertSeedRecords,
  WorkspaceCollection,
} from './store';
import { generateFloorSampleSlots } from '../utils/parkingLayout';

const FULL_MODULES = {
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

const SMART_MODULES = {
  billing: true,
  gatekeeper: true,
  car_qr: true,
  parking: true,
  razorpay: true,
  helpdesk: true,
  amenities: false,
  community: true,
  reports: true,
};

export const SAMPLE_SOCIETIES = [
  { id: 1, name: 'Greenfield Heights CHS', slug: 'greenfield-heights-chs', city: 'Pune', state: 'Maharashtra', contactName: 'Rajesh Sharma', contactEmail: 'admin@greenfieldheights.in', contactPhone: '+91 98200 10001', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 2, name: 'Oakridge Residency', slug: 'oakridge-residency', city: 'Bengaluru', state: 'Karnataka', contactName: 'Karthik Reddy', contactEmail: 'rwa@oakridgeresidency.in', contactPhone: '+91 98450 20002', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 3, name: 'Silverleaf Gardens', slug: 'silverleaf-gardens', city: 'Mumbai', state: 'Maharashtra', contactName: 'Anita Deshmukh', contactEmail: 'committee@silverleaf.in', contactPhone: '+91 98201 30003', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 4, name: 'Palm Meadows CHS', slug: 'palm-meadows-chs', city: 'Hyderabad', state: 'Telangana', contactName: 'Srinivas Rao', contactEmail: 'secretary@palmmeadows.in', contactPhone: '+91 98490 40004', planId: 2, planName: 'Smart Growth', planCode: 'pro', status: 'active', monthlyPrice: '9999.00', modulesJson: SMART_MODULES },
  { id: 5, name: 'Emerald Vista Towers', slug: 'emerald-vista-towers', city: 'Noida', state: 'Uttar Pradesh', contactName: 'Vikas Malhotra', contactEmail: 'admin@emeraldvista.in', contactPhone: '+91 98110 50005', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 6, name: 'Sunrise Enclave', slug: 'sunrise-enclave', city: 'Gurugram', state: 'Haryana', contactName: 'Neha Kapoor', contactEmail: 'office@sunriseenclave.in', contactPhone: '+91 98102 60006', planId: 2, planName: 'Smart Growth', planCode: 'pro', status: 'trial', monthlyPrice: '9999.00', modulesJson: SMART_MODULES },
  { id: 7, name: 'Royal Palms Estate', slug: 'royal-palms-estate', city: 'Chennai', state: 'Tamil Nadu', contactName: 'Arvind Subramanian', contactEmail: 'rwa@royalpalmsestate.in', contactPhone: '+91 98401 70007', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 8, name: 'Crestview Heights', slug: 'crestview-heights', city: 'Ahmedabad', state: 'Gujarat', contactName: 'Hardik Patel', contactEmail: 'admin@crestviewheights.in', contactPhone: '+91 98250 80008', planId: 2, planName: 'Smart Growth', planCode: 'pro', status: 'active', monthlyPrice: '9999.00', modulesJson: SMART_MODULES },
  { id: 9, name: 'Lakeside Meadows', slug: 'lakeside-meadows', city: 'Kolkata', state: 'West Bengal', contactName: 'Sourav Chatterjee', contactEmail: 'committee@lakesidemeadows.in', contactPhone: '+91 98301 90009', planId: 3, planName: 'Enterprise Township', planCode: 'enterprise', status: 'active', monthlyPrice: '14999.00', modulesJson: FULL_MODULES },
  { id: 10, name: 'Harmony Greens CHS', slug: 'harmony-greens-chs', city: 'Kochi', state: 'Kerala', contactName: 'Divya Nair', contactEmail: 'secretary@harmonygreens.in', contactPhone: '+91 98470 10010', planId: 2, planName: 'Smart Growth', planCode: 'pro', status: 'active', monthlyPrice: '9999.00', modulesJson: SMART_MODULES },
];

export const SIX_TOWERS = [
  { id: 1, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower A — Emerald', code: 'A', totalFloors: 10 },
  { id: 2, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower B — Sapphire', code: 'B', totalFloors: 10 },
  { id: 3, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower C — Ivory', code: 'C', totalFloors: 10 },
  { id: 4, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower D — Topaz', code: 'D', totalFloors: 10 },
  { id: 5, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower E — Pearl', code: 'E', totalFloors: 10 },
  { id: 6, societyName: DEFAULT_SOCIETY_NAME, name: 'Tower F — Coral', code: 'F', totalFloors: 10 },
];

function buildTenSocietyItems(): { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[] {
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000).toISOString().split('T')[0];

  const items: { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[] = [
    // 6 Towers (10 floors x 10 flats = 100 flats per tower = 600 flats per society)
    ...SIX_TOWERS.map((t) => ({ col: 'towers' as WorkspaceCollection, id: t.id, payload: t })),

    // SaaS Plans
    { col: 'saasPlans', id: 1, payload: { code: 'starter', name: 'Starter Society', description: 'Up to 150 flats with core billing & gate logs', monthlyPrice: '3999.00', maxFlats: 150, isActive: true, defaultModulesJson: { billing: true, gatekeeper: true, car_qr: false, parking: true, razorpay: false, helpdesk: true, amenities: false, community: true, reports: true } } },
    { col: 'saasPlans', id: 2, payload: { code: 'pro', name: 'Smart Growth', description: 'Up to 600 flats with Car QR, Razorpay & EV parking', monthlyPrice: '9999.00', maxFlats: 600, isActive: true, defaultModulesJson: SMART_MODULES } },
    { col: 'saasPlans', id: 3, payload: { code: 'enterprise', name: 'Enterprise Township', description: '600–2500 flats, multi-gate automation & full ERP', monthlyPrice: '14999.00', maxFlats: 2500, isActive: true, defaultModulesJson: FULL_MODULES } },
  ];

  SAMPLE_SOCIETIES.forEach((soc, idx) => {
    items.push({
      col: 'saasTenants',
      id: soc.id,
      payload: {
        name: soc.name,
        slug: soc.slug,
        city: soc.city,
        state: soc.state,
        contactName: soc.contactName,
        contactEmail: soc.contactEmail,
        contactPhone: soc.contactPhone,
        planId: soc.planId,
        planName: soc.planName,
        planCode: soc.planCode,
        status: soc.status,
        flatsLimit: 600,
        currentFlats: 600,
        monthlyPrice: soc.monthlyPrice,
        modulesJson: soc.modulesJson,
        renewalDate: daysAhead(18 + idx * 3),
      },
    });

    items.push({
      col: 'saasPayments',
      id: soc.id,
      payload: {
        receiptNumber: `SAAS-2026-12-${String(soc.id).padStart(3, '0')}`,
        tenantId: soc.id,
        tenantName: soc.name,
        planName: soc.planName,
        billingPeriod: 'Dec 2026',
        amount: soc.monthlyPrice,
        method: idx % 2 === 0 ? 'upi' : 'netbanking',
        transactionRef: `SM-TXN-${20261200 + soc.id}`,
        status: soc.status === 'trial' ? 'pending' : 'paid',
        notes: '600 flats monthly SaaS subscription',
        paidAt: daysAgo(idx + 1),
      },
    });
  });

  return items;
}

export async function seedTenSocieties(actorName = 'RWA Admin'): Promise<{ seeded: boolean; societies: number; totalFlats: number }> {
  const items = buildTenSocietyItems();
  items.push({
    col: 'auditLogs',
    id: 2,
    payload: {
      actorName,
      actorRole: 'super_admin',
      action: 'sample.societies_seeded',
      entityType: 'saas_tenant',
      entityId: 10,
      summary: 'Seeded 10 housing societies with 600 flats each (6,000 total managed flats).',
    },
  });
  await upsertSeedRecords(items);
  await markWorkspaceSeeded(DEFAULT_SOCIETY_NAME);
  return { seeded: true, societies: 10, totalFlats: 6000 };
}

export async function seedFourFloorParking(): Promise<{ seeded: boolean; slotsCount: number; sessionsCount: number }> {
  const bundle = generateFloorSampleSlots(Date.now());
  const items: { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[] = [
    ...bundle.slots.map((s) => ({ col: 'parkingSlots' as WorkspaceCollection, id: s.id, payload: s.payload })),
    ...bundle.sessions.map((s) => ({ col: 'parkingSessions' as WorkspaceCollection, id: s.id, payload: s.payload })),
  ];
  await upsertSeedRecords(items);
  return { seeded: true, slotsCount: bundle.slots.length, sessionsCount: bundle.sessions.length };
}

export async function seedStarterWorkspace(actorName = 'RWA Admin'): Promise<{ seeded: boolean; count: number }> {
  const meta = await getWorkspaceMeta();
  if (meta.seeded) {
    return { seeded: false, count: 0 };
  }

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString().split('T')[0];
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000).toISOString().split('T')[0];

  const items: { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[] = [
    ...buildTenSocietyItems(),

    // Sample Residents
    { col: 'residents', id: 1, payload: { unitId: 1, flatNumber: 'A-101', fullName: 'Rajesh Sharma', relation: 'owner', phone: '+91 98201 11223', email: 'rajesh.sharma@example.com', isPrimary: true, moveInDate: '2022-04-01' } },
    { col: 'residents', id: 2, payload: { unitId: 2, flatNumber: 'A-102', fullName: 'Priya Nair', relation: 'owner', phone: '+91 98201 22334', email: 'priya.nair@example.com', isPrimary: true, moveInDate: '2021-10-15' } },
    { col: 'residents', id: 3, payload: { unitId: 3, flatNumber: 'A-103', fullName: 'Ankit Verma', relation: 'tenant', phone: '+91 98201 33445', email: 'ankit.verma@example.com', isPrimary: true, moveInDate: '2024-01-10' } },
    { col: 'residents', id: 4, payload: { unitId: 101, flatNumber: 'B-101', fullName: 'Meera Kulkarni', relation: 'owner', phone: '+91 98201 44556', email: 'meera.k@example.com', isPrimary: true, moveInDate: '2020-08-20' } },
    { col: 'residents', id: 5, payload: { unitId: 201, flatNumber: 'C-101', fullName: 'Vikram Joshi', relation: 'owner', phone: '+91 98201 55667', email: 'vikram.j@example.com', isPrimary: true, moveInDate: '2023-02-12' } },
    { col: 'residents', id: 6, payload: { unitId: 301, flatNumber: 'D-101', fullName: 'Sneha Gupta', relation: 'tenant', phone: '+91 98201 66778', email: 'sneha.g@example.com', isPrimary: true, moveInDate: '2024-05-01' } },

    // Vehicles
    { col: 'vehicles', id: 1, payload: { unitId: 2, flatNumber: 'A-102', vehicleType: 'car', registrationNumber: 'MH 12 AB 1024', makeModel: 'Hyundai Creta SX', color: 'White', stickerTag: 'GH-A102-01' } },
    { col: 'vehicles', id: 2, payload: { unitId: 2, flatNumber: 'A-102', vehicleType: 'ev', registrationNumber: 'MH 12 EV 7788', makeModel: 'Tata Nexon EV', color: 'Teal', stickerTag: 'GH-A102-EV' } },
    { col: 'vehicles', id: 3, payload: { unitId: 1, flatNumber: 'A-101', vehicleType: 'two_wheeler', registrationNumber: 'MH 12 CD 4512', makeModel: 'Honda Activa 6G', color: 'Grey', stickerTag: 'GH-A101-2W' } },
    { col: 'vehicles', id: 4, payload: { unitId: 101, flatNumber: 'B-101', vehicleType: 'car', registrationNumber: 'MH 12 EF 9090', makeModel: 'Maruti Grand Vitara', color: 'Silver', stickerTag: 'GH-B101-01' } },

    // Daily Staff
    { col: 'dailyStaff', id: 1, payload: { fullName: 'Sunita Devi', phone: '+91 97654 10001', role: 'maid', passCode: 'DS101', assignedUnits: ['A-101', 'A-102', 'B-101'], status: 'active' } },
    { col: 'dailyStaff', id: 2, payload: { fullName: 'Ramesh Yadav', phone: '+91 97654 10002', role: 'driver', passCode: 'DS102', assignedUnits: ['A-102'], status: 'active' } },
    { col: 'dailyStaff', id: 3, payload: { fullName: 'Kamla Bai', phone: '+91 97654 10003', role: 'cook', passCode: 'DS103', assignedUnits: ['A-103', 'C-101'], status: 'active' } },
    { col: 'staffAttendance', id: 1, payload: { staffId: 1, staffName: 'Sunita Devi', status: 'inside', entryTime: hoursAgo(2), exitTime: null } },

    // Parking Slots & Sessions (floor-wise across B2, B1, G, P1)
    { col: 'parkingSlots', id: 1, payload: { slotCode: 'V-01', floor: 'G', zone: 'V', label: 'Visitor Gate Bay 1', slotType: 'visitor', unitId: null, flatNumber: null, status: 'occupied', hourlyRate: '30.00', freeWindowMinutes: 120 } },
    { col: 'parkingSlots', id: 2, payload: { slotCode: 'V-02', floor: 'G', zone: 'V', label: 'Visitor Gate Bay 2', slotType: 'visitor', unitId: null, flatNumber: null, status: 'available', hourlyRate: '30.00', freeWindowMinutes: 120 } },
    { col: 'parkingSlots', id: 3, payload: { slotCode: 'B-EV1', floor: 'B2', zone: 'B', label: '7.4kW EV Fast Charger', slotType: 'ev_bay', unitId: 2, flatNumber: 'A-102', status: 'occupied', hourlyRate: '25.00', freeWindowMinutes: 180 } },
    { col: 'parkingSlots', id: 4, payload: { slotCode: 'B-EV2', floor: 'B2', zone: 'B', label: '7.4kW EV Fast Charger', slotType: 'ev_bay', unitId: null, flatNumber: null, status: 'available', hourlyRate: '25.00', freeWindowMinutes: 180 } },
    { col: 'parkingSlots', id: 5, payload: { slotCode: 'A-P1', floor: 'B1', zone: 'A', label: 'Tower A Covered 1', slotType: 'covered_car', unitId: 1, flatNumber: 'A-101', status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { col: 'parkingSlots', id: 6, payload: { slotCode: 'A-P2', floor: 'B1', zone: 'A', label: 'Tower A Covered 2', slotType: 'covered_car', unitId: 2, flatNumber: 'A-102', status: 'occupied', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { col: 'parkingSlots', id: 7, payload: { slotCode: 'C-2W1', floor: 'P1', zone: 'C', label: 'Two-Wheeler Row 1', slotType: 'two_wheeler', unitId: 1, flatNumber: 'A-101', status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { col: 'parkingSlots', id: 8, payload: { slotCode: 'C-2W2', floor: 'P1', zone: 'C', label: 'Two-Wheeler Row 2', slotType: 'two_wheeler', unitId: null, flatNumber: null, status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 } },

    { col: 'parkingSessions', id: 1, payload: { slotId: 1, slotCode: 'V-01', vehiclePlate: 'MH 14 XY 3311', vehicleType: 'car', ticketCode: 'PK-1001', entryTime: hoursAgo(3.5), exitTime: null, feeAmount: '60.00', paymentStatus: 'pending', status: 'overstay', notes: 'Guest for A-101' } },
    { col: 'parkingSessions', id: 2, payload: { slotId: 3, slotCode: 'B-EV1', vehiclePlate: 'MH 12 EV 7788', vehicleType: 'ev', ticketCode: 'PK-1002', entryTime: hoursAgo(1.2), exitTime: null, feeAmount: '0.00', paymentStatus: 'free', status: 'active', notes: 'Charging session' } },
    { col: 'parkingSessions', id: 3, payload: { slotId: 6, slotCode: 'A-P2', vehiclePlate: 'MH 12 AB 1024', vehicleType: 'car', ticketCode: 'PK-1003', entryTime: hoursAgo(6), exitTime: null, feeAmount: '0.00', paymentStatus: 'free', status: 'active', notes: 'Resident Car QR entry' } },

    // Visitor Invites & Logs
    { col: 'visitorInvites', id: 1, payload: { unitId: 2, flatNumber: 'A-102', visitorName: 'Siddharth Rao', visitorPhone: '+91 98111 22334', purpose: 'guest', vehiclePlate: 'MH 12 ZZ 4401', inviteType: 'single_use', passCode: '482910', status: 'active', validFrom: hoursAgo(1), validUntil: new Date(now.getTime() + 8 * 3600000).toISOString() } },
    { col: 'visitorLogs', id: 1, payload: { unitId: 1, flatNumber: 'A-101', visitorName: 'Arjun Malhotra', visitorPhone: '+91 98111 90011', purpose: 'guest', vehiclePlate: 'MH 14 XY 3311', parkingSlotId: 1, slotCode: 'V-01', entryTime: hoursAgo(3.5), exitTime: null, status: 'inside' } },
    { col: 'visitorLogs', id: 2, payload: { unitId: 2, flatNumber: 'A-102', visitorName: 'Vikram Delivery (Amazon)', visitorPhone: '+91 99200 11220', purpose: 'delivery', vehiclePlate: null, parkingSlotId: null, slotCode: null, entryTime: hoursAgo(0.4), exitTime: null, status: 'inside' } },

    // Gate Events
    { col: 'gateEvents', id: 1, payload: { gateName: 'Main Entry', action: 'opened', summary: 'Car QR verified for MH 12 AB 1024 (Flat A-102)', createdAt: hoursAgo(6) } },
    { col: 'gateEvents', id: 2, payload: { gateName: 'Main Exit', action: 'alert', summary: 'Overstay alert: MH 14 XY 3311 at V-01 (210 mins)', createdAt: hoursAgo(1.5) } },
    { col: 'gateEvents', id: 3, payload: { gateName: 'Pedestrian Gate', action: 'opened', summary: 'Daily staff Sunita Devi (DS101) checked in', createdAt: hoursAgo(2) } },

    // Invoices, Payments & Expenses
    { col: 'invoices', id: 1, payload: { invoiceNumber: 'INV-2026-12-001', unitId: 1, flatNumber: 'A-101', billingMonth: 12, billingYear: 2026, baseAmount: '2500.00', areaCharge: '625.00', waterCharge: '400.00', parkingCharge: '300.00', sinkingFund: '500.00', latePenalty: '0.00', totalAmount: '4325.00', dueDate: daysAhead(10), status: 'paid' } },
    { col: 'invoices', id: 2, payload: { invoiceNumber: 'INV-2026-12-002', unitId: 2, flatNumber: 'A-102', billingMonth: 12, billingYear: 2026, baseAmount: '3000.00', areaCharge: '725.00', waterCharge: '400.00', parkingCharge: '500.00', sinkingFund: '500.00', latePenalty: '0.00', totalAmount: '5125.00', dueDate: daysAhead(10), status: 'pending' } },
    { col: 'invoices', id: 3, payload: { invoiceNumber: 'INV-2026-11-003', unitId: 3, flatNumber: 'A-103', billingMonth: 11, billingYear: 2026, baseAmount: '2500.00', areaCharge: '625.00', waterCharge: '400.00', parkingCharge: '300.00', sinkingFund: '500.00', latePenalty: '150.00', totalAmount: '4475.00', dueDate: daysAgo(12), status: 'overdue' } },
    { col: 'invoices', id: 4, payload: { invoiceNumber: 'INV-2026-12-004', unitId: 101, flatNumber: 'B-101', billingMonth: 12, billingYear: 2026, baseAmount: '3200.00', areaCharge: '825.00', waterCharge: '400.00', parkingCharge: '500.00', sinkingFund: '500.00', latePenalty: '0.00', totalAmount: '5425.00', dueDate: daysAhead(10), status: 'paid' } },
    { col: 'payments', id: 1, payload: { receiptNumber: 'RCP-2026-9001', invoiceId: 1, invoiceNumber: 'INV-2026-12-001', unitId: 1, flatNumber: 'A-101', amount: '4325.00', method: 'upi', transactionRef: 'UPI-88231901', paidAt: daysAgo(2) } },
    { col: 'payments', id: 2, payload: { receiptNumber: 'RCP-2026-9002', invoiceId: 4, invoiceNumber: 'INV-2026-12-004', unitId: 101, flatNumber: 'B-101', amount: '5425.00', method: 'netbanking', transactionRef: 'NB-77451209', paidAt: daysAgo(1) } },
    { col: 'expenses', id: 1, payload: { voucherNumber: 'EXP-2026-101', category: 'security', vendorName: 'Apex Guarding Services', description: 'Monthly 24x7 security contract', amount: '45000.00', expenseDate: daysAgo(5), status: 'paid' } },
    { col: 'expenses', id: 2, payload: { voucherNumber: 'EXP-2026-102', category: 'electricity', vendorName: 'MSEDCL Common Meter', description: 'Lift & corridor electricity bill', amount: '18400.00', expenseDate: daysAgo(3), status: 'paid' } },

    // Helpdesk, Amenities, Notices, Community, Polls
    { col: 'tickets', id: 1, payload: { ticketNumber: 'TKT-301', unitId: 2, flatNumber: 'A-102', category: 'plumbing', priority: 'high', title: 'Low water pressure in master bath', description: 'Pressure drops significantly between 7 AM and 9 AM.', status: 'open', assignedTo: 'Mahesh Plumber', comments: [], createdAt: hoursAgo(14) } },
    { col: 'tickets', id: 2, payload: { ticketNumber: 'TKT-302', unitId: 1, flatNumber: 'A-101', category: 'lift', priority: 'urgent', title: 'Tower A Lift #2 door sensor delay', description: 'Door occasionally takes 8 seconds to close.', status: 'in_progress', assignedTo: 'KONE AMC Team', comments: [], createdAt: hoursAgo(26) } },
    { col: 'amenities', id: 1, payload: { name: 'Clubhouse Banquet Hall', code: 'CLUB', description: 'AC hall for family functions & meetings', location: 'Podium Level', capacity: 80, hourlyRate: '500.00', dailyRate: '4500.00', openTime: '08:00', closeTime: '22:00', bookingMode: 'both', isActive: true } },
    { col: 'amenities', id: 2, payload: { name: 'Swimming Pool', code: 'POOL', description: 'Temperature-controlled lap pool', location: 'Club Terrace', capacity: 25, hourlyRate: '0.00', dailyRate: '0.00', openTime: '06:00', closeTime: '21:00', bookingMode: 'hourly', isActive: true } },
    { col: 'amenities', id: 3, payload: { name: 'Badminton Court', code: 'BDM', description: 'Indoor wooden-floor court', location: 'Sports Wing', capacity: 8, hourlyRate: '150.00', dailyRate: '0.00', openTime: '06:00', closeTime: '22:00', bookingMode: 'hourly', isActive: true } },
    { col: 'amenityBookings', id: 1, payload: { amenityId: 3, amenityName: 'Badminton Court', unitId: 2, flatNumber: 'A-102', bookingDate: daysAhead(1), startTime: '18:00', endTime: '19:00', slotType: 'hourly', amount: '150.00', status: 'confirmed', purpose: 'Evening match' } },
    { col: 'notices', id: 1, payload: { title: 'Annual Overhead Tank Cleaning — Saturday 9 AM', body: 'Water supply will be paused from 9:00 AM to 2:00 PM this Saturday for scheduled tank sanitization across Towers A–F.', category: 'maintenance', priority: 'high', isPinned: true, attachmentUrl: null, createdByName: actorName, createdAt: hoursAgo(8) } },
    { col: 'notices', id: 2, payload: { title: 'Car Windshield QR Stickers Mandatory from 1st Jan', body: 'All resident vehicles across all 600 flats must carry the SocietyMitra QR sticker for automated boom-barrier access.', category: 'security', priority: 'critical', isPinned: true, attachmentUrl: null, createdByName: actorName, createdAt: hoursAgo(20) } },
    { col: 'communityPosts', id: 1, payload: { unitId: 2, flatNumber: 'A-102', authorName: 'Priya Nair', postType: 'recommendation', title: 'Looking for a reliable piano teacher nearby', content: 'Any recommendations for weekend keyboard/piano classes for a 9-year-old?', likesCount: 4, createdAt: hoursAgo(12) } },
    { col: 'polls', id: 1, payload: { question: 'Should we install 2 additional 11kW EV chargers in Zone B?', description: 'Funded from the green-energy reserve without increasing monthly maintenance.', optionsJson: ['Yes — install immediately', 'No — review next quarter', 'Conduct usage survey first'], votes: [{ userId: 'seed-1', optionIndex: 0 }, { userId: 'seed-2', optionIndex: 0 }, { userId: 'seed-3', optionIndex: 2 }], isActive: true, expiresAt: daysAhead(14) } },
    { col: 'documents', id: 1, payload: { title: 'Society Bye-Laws & House Rules 2026', category: 'rwa', description: 'Updated RWA rules for parking, renovation, and common areas.', fileName: 'Greenfield-ByeLaws-2026.pdf', fileUrl: '#document-preview', visibility: 'all', uploadedByName: actorName } },
    { col: 'meetings', id: 1, payload: { title: 'Q4 Annual General Meeting (AGM)', meetingType: 'agm', meetingDate: daysAhead(12), startTime: '10:30', venue: 'Clubhouse Banquet Hall', agenda: '1. Annual budget approval\n2. EV charger expansion\n3. Solar rooftop AMC renewal', minutes: '', resolution: '', attendeesCount: 0, status: 'scheduled' } },

    // Vendors & COA
    { col: 'vendors', id: 1, payload: { name: 'Apex Guarding Services', serviceCategory: 'security', contactPerson: 'Col. R. Singh', phone: '+91 98200 55001', email: 'billing@apexguard.example', gstNumber: '27AABCA1234F1Z5', monthlyFee: '45000.00', status: 'active', contractEnd: daysAhead(180) } },
    { col: 'vendors', id: 2, payload: { name: 'KONE Elevators AMC', serviceCategory: 'lift', contactPerson: 'Suresh Menon', phone: '+91 98200 55002', email: 'amc@kone.example', gstNumber: '27AABCK5678G1Z2', monthlyFee: '18000.00', status: 'active', contractEnd: daysAhead(240) } },
    { col: 'vendorBills', id: 1, payload: { vendorId: 1, vendorName: 'Apex Guarding Services', billNumber: 'VB-2026-1201', category: 'security', billingPeriod: 'Dec 2026', description: 'Security guards shift coverage (12 guards)', subtotal: '38135.59', gstAmount: '6864.41', tdsAmount: '0.00', totalAmount: '45000.00', paidAmount: '45000.00', billDate: daysAgo(6), dueDate: daysAgo(1), status: 'paid', items: [] } },
    { col: 'vendorBills', id: 2, payload: { vendorId: 2, vendorName: 'KONE Elevators AMC', billNumber: 'VB-2026-1202', category: 'lift', billingPeriod: 'Dec 2026', description: 'Quarterly preventive maintenance invoice', subtotal: '15254.24', gstAmount: '2745.76', tdsAmount: '0.00', totalAmount: '18000.00', paidAmount: '0.00', billDate: daysAgo(2), dueDate: daysAhead(13), status: 'approved', items: [] } },
    { col: 'chartOfAccounts', id: 1, payload: { code: '1001', name: 'HDFC Society Current A/C', accountType: 'asset', isActive: true } },
    { col: 'chartOfAccounts', id: 2, payload: { code: '1101', name: 'Maintenance Receivable', accountType: 'asset', isActive: true } },
    { col: 'chartOfAccounts', id: 3, payload: { code: '2001', name: 'Sinking Fund Reserve', accountType: 'liability', isActive: true } },
    { col: 'chartOfAccounts', id: 4, payload: { code: '4001', name: 'Monthly Maintenance Income', accountType: 'income', isActive: true } },
    { col: 'chartOfAccounts', id: 5, payload: { code: '5001', name: 'Security & Guarding Expense', accountType: 'expense', isActive: true } },
    { col: 'auditLogs', id: 1, payload: { actorName, actorRole: 'admin', action: 'workspace.initialized', entityType: 'workspace', entityId: 1, summary: 'Loaded 10 societies with 600 flats each (6,000 total managed flats) into Cloud Firestore.' } },
  ];

  await upsertSeedRecords(items);
  await markWorkspaceSeeded(DEFAULT_SOCIETY_NAME);
  return { seeded: true, count: items.length };
}
