export type ParkingFloorCode = 'B2' | 'B1' | 'G' | 'P1';

export type ParkingZoneCode = 'A' | 'B' | 'C' | 'V';

export interface ParkingSessionSummary {
  id: number;
  slotId?: number;
  slotCode?: string;
  vehiclePlate: string;
  vehicleType: string;
  ticketCode: string;
  entryTime: string;
  feeAmount: string;
  paymentStatus: string;
  status: string;
  notes?: string;
}

export interface ParkingSlotRecord {
  id: number;
  slotCode: string;
  floor?: ParkingFloorCode | string;
  zone: ParkingZoneCode | string;
  label: string;
  slotType: string;
  unitId?: number | null;
  flatNumber: string | null;
  status: string;
  hourlyRate: string;
  freeWindowMinutes: number;
  activeSession: ParkingSessionSummary | null;
}

export interface ParkingFloorMeta {
  code: ParkingFloorCode;
  name: string;
  shortLabel: string;
  subtitle: string;
  levelIndex: number; // 0 = lowest (B2), 3 = highest (P1)
  elevationBase: number;
  accentHex: string;
  defaultZone: ParkingZoneCode;
}

export const PARKING_FLOORS: ParkingFloorMeta[] = [
  {
    code: 'B2',
    name: 'Basement 2',
    shortLabel: 'B2',
    subtitle: 'EV Fast-Charging & Resident SUV Bays',
    levelIndex: 0,
    elevationBase: 0,
    accentHex: '#0284c7',
    defaultZone: 'B',
  },
  {
    code: 'B1',
    name: 'Basement 1',
    shortLabel: 'B1',
    subtitle: 'Resident Covered Parking (Towers A–F)',
    levelIndex: 1,
    elevationBase: 1,
    accentHex: '#059669',
    defaultZone: 'A',
  },
  {
    code: 'G',
    name: 'Ground Level',
    shortLabel: 'G',
    subtitle: 'Main Gate, Visitor & Delivery Bays',
    levelIndex: 2,
    elevationBase: 2,
    accentHex: '#d97706',
    defaultZone: 'V',
  },
  {
    code: 'P1',
    name: 'Podium Level 1',
    shortLabel: 'P1',
    subtitle: 'Two-Wheelers & Overflow Covered Bays',
    levelIndex: 3,
    elevationBase: 3,
    accentHex: '#7c3aed',
    defaultZone: 'C',
  },
];

export const FLOOR_ORDER: ParkingFloorCode[] = ['B2', 'B1', 'G', 'P1'];

export function getFloorMeta(code: string | undefined): ParkingFloorMeta {
  return PARKING_FLOORS.find((f) => f.code === code) || PARKING_FLOORS[2];
}

export function normalizeFloorCode(slot: Pick<ParkingSlotRecord, 'floor' | 'zone' | 'slotCode' | 'slotType'>): ParkingFloorCode {
  const raw = String(slot.floor || '').toUpperCase().trim();
  if (raw === 'B2' || raw === 'B1' || raw === 'G' || raw === 'P1') {
    return raw;
  }
  const code = String(slot.slotCode || '').toUpperCase();
  if (code.startsWith('B2-')) return 'B2';
  if (code.startsWith('B1-')) return 'B1';
  if (code.startsWith('G-')) return 'G';
  if (code.startsWith('P1-')) return 'P1';

  const zone = String(slot.zone || '').toUpperCase();
  if (zone === 'B' || slot.slotType === 'ev_bay') return 'B2';
  if (zone === 'A') return 'B1';
  if (zone === 'C' || slot.slotType === 'two_wheeler') return 'P1';
  return 'G';
}

export interface BayPlacement {
  slot: ParkingSlotRecord;
  floor: ParkingFloorCode;
  row: 0 | 1;
  col: number;
  x: number;
  z: number;
  rotY: number; // rotation so vehicle front faces the driving aisle
  width: number;
  depth: number;
}

export interface FloorDeckDimensions {
  width: number;
  depth: number;
  aisleWidth: number;
  baySpacingX: number;
  rowZ: number;
  columns: number;
}

export function computeBayPositions(
  slots: ParkingSlotRecord[],
  floorCode: ParkingFloorCode
): { placements: BayPlacement[]; dimensions: FloorDeckDimensions } {
  const sorted = [...slots].sort((a, b) =>
    String(a.slotCode).localeCompare(String(b.slotCode), undefined, { numeric: true })
  );

  // At least 6 columns so every floor deck maintains uniform architectural proportions
  const count = sorted.length;
  const columns = Math.max(6, Math.ceil(count / 2));
  const baySpacingX = 3.2;
  const bayDepth = 5.2;
  const aisleWidth = 6.2;
  const rowZ = aisleWidth / 2 + bayDepth / 2; // 5.7m from center

  const spanX = (columns - 1) * baySpacingX;
  const startX = -spanX / 2;

  const placements: BayPlacement[] = sorted.map((slot, index) => {
    const row: 0 | 1 = index < columns ? 0 : 1;
    const col = row === 0 ? index : index - columns;
    const isTwoWheeler = slot.slotType === 'two_wheeler';
    const x = startX + col * baySpacingX;
    const z = row === 0 ? -rowZ : rowZ;
    // Row 0 sits at -Z and faces +Z (rotY = 0); Row 1 sits at +Z and faces -Z (rotY = Math.PI)
    const rotY = row === 0 ? 0 : Math.PI;
    return {
      slot,
      floor: floorCode,
      row,
      col,
      x,
      z,
      rotY,
      width: isTwoWheeler ? 2.4 : 2.75,
      depth: isTwoWheeler ? 3.8 : 4.9,
    };
  });

  const deckWidth = columns * baySpacingX + 7.2; // extra margin for ramps / walkways
  const deckDepth = aisleWidth + bayDepth * 2 + 4.4;

  return {
    placements,
    dimensions: {
      width: deckWidth,
      depth: deckDepth,
      aisleWidth,
      baySpacingX,
      rowZ,
      columns,
    },
  };
}

export interface FloorStats {
  floor: ParkingFloorCode | 'ALL';
  total: number;
  available: number;
  occupied: number;
  reserved: number;
  maintenance: number;
  overstay: number;
  evCount: number;
  occupancyRate: number;
}

export function getEffectiveSlotStatus(
  slot: Pick<ParkingSlotRecord, 'status' | 'activeSession'>
): 'available' | 'occupied' | 'reserved' | 'maintenance' | 'overstay' {
  if (slot.activeSession?.status === 'overstay') return 'overstay';
  if (slot.status === 'maintenance') return 'maintenance';
  if (slot.status === 'reserved') return 'reserved';
  if (slot.activeSession || slot.status === 'occupied') return 'occupied';
  return 'available';
}

export function calculateFloorStats(
  slots: ParkingSlotRecord[],
  floor: ParkingFloorCode | 'ALL' = 'ALL'
): FloorStats {
  const scoped =
    floor === 'ALL' ? slots : slots.filter((s) => normalizeFloorCode(s) === floor);

  let available = 0;
  let occupied = 0;
  let reserved = 0;
  let maintenance = 0;
  let overstay = 0;
  let evCount = 0;

  for (const s of scoped) {
    const eff = getEffectiveSlotStatus(s);
    if (eff === 'available') available += 1;
    else if (eff === 'occupied') occupied += 1;
    else if (eff === 'reserved') reserved += 1;
    else if (eff === 'maintenance') maintenance += 1;
    else if (eff === 'overstay') {
      occupied += 1;
      overstay += 1;
    }
    if (s.slotType === 'ev_bay') evCount += 1;
  }

  const total = scoped.length;
  const occupancyRate = total > 0 ? Math.round((occupied / total) * 100) : 0;

  return {
    floor,
    total,
    available,
    occupied,
    reserved,
    maintenance,
    overstay,
    evCount,
    occupancyRate,
  };
}

export function filterParkingSlots(
  slots: ParkingSlotRecord[],
  options: {
    floor?: ParkingFloorCode | 'ALL';
    status?: string;
    query?: string;
  }
): ParkingSlotRecord[] {
  const floor = options.floor || 'ALL';
  const status = (options.status || 'all').toLowerCase();
  const q = (options.query || '').trim().toLowerCase();

  return slots.filter((s) => {
    if (floor !== 'ALL' && normalizeFloorCode(s) !== floor) return false;
    if (status !== 'all') {
      const eff = getEffectiveSlotStatus(s);
      if (status === 'occupied' && eff !== 'occupied' && eff !== 'overstay') return false;
      if (status !== 'occupied' && eff !== status) return false;
    }
    if (q) {
      const haystack = [
        s.slotCode,
        s.label,
        s.flatNumber || '',
        s.floor || normalizeFloorCode(s),
        s.activeSession?.vehiclePlate || '',
        s.activeSession?.ticketCode || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export interface FloorSeedBundle {
  slots: { id: number; payload: Record<string, unknown> }[];
  sessions: { id: number; payload: Record<string, unknown> }[];
}

export function generateFloorSampleSlots(nowMs = Date.now()): FloorSeedBundle {
  const hoursAgo = (h: number) => new Date(nowMs - h * 3600000).toISOString();

  // Keep IDs 1..8 aligned with existing starter seed so visitorLogs / references stay intact
  const slots: { id: number; payload: Record<string, unknown> }[] = [
    // Existing IDs 1..8 upgraded with explicit floor tags
    { id: 1, payload: { slotCode: 'V-01', floor: 'G', zone: 'V', label: 'Visitor Gate Bay 1', slotType: 'visitor', unitId: null, flatNumber: null, status: 'occupied', hourlyRate: '30.00', freeWindowMinutes: 120 } },
    { id: 2, payload: { slotCode: 'V-02', floor: 'G', zone: 'V', label: 'Visitor Gate Bay 2', slotType: 'visitor', unitId: null, flatNumber: null, status: 'available', hourlyRate: '30.00', freeWindowMinutes: 120 } },
    { id: 3, payload: { slotCode: 'B-EV1', floor: 'B2', zone: 'B', label: '7.4kW EV Fast Charger', slotType: 'ev_bay', unitId: 2, flatNumber: 'A-102', status: 'occupied', hourlyRate: '25.00', freeWindowMinutes: 180 } },
    { id: 4, payload: { slotCode: 'B-EV2', floor: 'B2', zone: 'B', label: '7.4kW EV Fast Charger', slotType: 'ev_bay', unitId: null, flatNumber: null, status: 'available', hourlyRate: '25.00', freeWindowMinutes: 180 } },
    { id: 5, payload: { slotCode: 'A-P1', floor: 'B1', zone: 'A', label: 'Tower A Covered 1', slotType: 'covered_car', unitId: 1, flatNumber: 'A-101', status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { id: 6, payload: { slotCode: 'A-P2', floor: 'B1', zone: 'A', label: 'Tower A Covered 2', slotType: 'covered_car', unitId: 2, flatNumber: 'A-102', status: 'occupied', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { id: 7, payload: { slotCode: 'C-2W1', floor: 'P1', zone: 'C', label: 'Two-Wheeler Row 1', slotType: 'two_wheeler', unitId: 1, flatNumber: 'A-101', status: 'available', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
    { id: 8, payload: { slotCode: 'C-2W2', floor: 'P1', zone: 'C', label: 'Two-Wheeler Row 2', slotType: 'two_wheeler', unitId: null, flatNumber: null, status: 'occupied', hourlyRate: '0.00', freeWindowMinutes: 1440 } },
  ];

  const sessions: { id: number; payload: Record<string, unknown> }[] = [
    { id: 1, payload: { slotId: 1, slotCode: 'V-01', vehiclePlate: 'MH 14 XY 3311', vehicleType: 'car', ticketCode: 'PK-1001', entryTime: hoursAgo(3.5), exitTime: null, feeAmount: '60.00', paymentStatus: 'pending', status: 'overstay', notes: 'Guest for A-101' } },
    { id: 2, payload: { slotId: 3, slotCode: 'B-EV1', vehiclePlate: 'MH 12 EV 7788', vehicleType: 'ev', ticketCode: 'PK-1002', entryTime: hoursAgo(1.2), exitTime: null, feeAmount: '0.00', paymentStatus: 'free', status: 'active', notes: 'Charging session' } },
    { id: 3, payload: { slotId: 6, slotCode: 'A-P2', vehiclePlate: 'MH 12 AB 1024', vehicleType: 'car', ticketCode: 'PK-1003', entryTime: hoursAgo(6), exitTime: null, feeAmount: '0.00', paymentStatus: 'free', status: 'active', notes: 'Resident Car QR entry' } },
    { id: 4, payload: { slotId: 8, slotCode: 'C-2W2', vehiclePlate: 'MH 12 CD 4512', vehicleType: 'two_wheeler', ticketCode: 'PK-1004', entryTime: hoursAgo(2.2), exitTime: null, feeAmount: '0.00', paymentStatus: 'free', status: 'active', notes: 'Activa 6G parked' } },
  ];

  let nextSlotId = 9;
  let nextSessionId = 5;

  const extraSpecs: {
    floor: ParkingFloorCode;
    prefix: string;
    zone: ParkingZoneCode;
    slotType: string;
    count: number;
    hourlyRate: string;
    freeWindowMinutes: number;
    labelPrefix: string;
    plates: string[];
    flats: (string | null)[];
    statuses: ('occupied' | 'available' | 'reserved' | 'maintenance' | 'overstay')[];
    vehicleType: string;
  }[] = [
    {
      floor: 'B2',
      prefix: 'B2-EV',
      zone: 'B',
      slotType: 'ev_bay',
      count: 10,
      hourlyRate: '25.00',
      freeWindowMinutes: 180,
      labelPrefix: 'B2 EV Fast Bay',
      plates: ['MH 12 EV 2041', 'MH 12 EV 5510', 'MH 14 EV 9932', 'MH 12 EV 3088', 'KA 01 EV 4419'],
      flats: ['A-204', 'B-102', 'C-301', null, 'D-105', 'A-301', 'B-202', null, 'E-104', 'F-201'],
      statuses: ['occupied', 'available', 'occupied', 'available', 'occupied', 'reserved', 'occupied', 'available', 'maintenance', 'occupied'],
      vehicleType: 'ev',
    },
    {
      floor: 'B1',
      prefix: 'B1-A',
      zone: 'A',
      slotType: 'covered_car',
      count: 10,
      hourlyRate: '0.00',
      freeWindowMinutes: 1440,
      labelPrefix: 'B1 Covered Car Bay',
      plates: ['MH 12 EF 9090', 'MH 12 GH 1182', 'MH 14 JK 4421', 'MH 12 MN 7734', 'MH 12 PQ 2289', 'MH 12 RS 6610'],
      flats: ['B-101', 'B-102', 'C-101', 'C-102', 'D-101', 'D-102', 'E-101', 'E-102', 'F-101', 'F-102'],
      statuses: ['occupied', 'occupied', 'available', 'occupied', 'reserved', 'occupied', 'occupied', 'available', 'occupied', 'available'],
      vehicleType: 'car',
    },
    {
      floor: 'G',
      prefix: 'G-V',
      zone: 'V',
      slotType: 'visitor',
      count: 10,
      hourlyRate: '30.00',
      freeWindowMinutes: 120,
      labelPrefix: 'Ground Visitor Bay',
      plates: ['MH 14 TR 8812', 'MH 04 UV 3341', 'MH 12 WX 5590', 'DL 01 AB 7123'],
      flats: [null, null, null, null, null, null, null, null, null, null],
      statuses: ['occupied', 'available', 'overstay', 'available', 'reserved', 'occupied', 'available', 'maintenance', 'occupied', 'available'],
      vehicleType: 'car',
    },
    {
      floor: 'P1',
      prefix: 'P1-2W',
      zone: 'C',
      slotType: 'two_wheeler',
      count: 10,
      hourlyRate: '0.00',
      freeWindowMinutes: 1440,
      labelPrefix: 'Podium Two-Wheeler',
      plates: ['MH 12 BK 1091', 'MH 12 BK 2045', 'MH 12 BK 3380', 'MH 12 BK 4412', 'MH 12 BK 5509', 'MH 12 BK 6618'],
      flats: ['A-103', 'B-103', 'C-103', 'D-103', 'E-103', 'F-103', 'A-201', 'B-201', 'C-201', null],
      statuses: ['occupied', 'occupied', 'available', 'occupied', 'occupied', 'available', 'occupied', 'reserved', 'occupied', 'available'],
      vehicleType: 'two_wheeler',
    },
  ];

  for (const spec of extraSpecs) {
    let plateIdx = 0;
    for (let i = 0; i < spec.count; i += 1) {
      const slotId = nextSlotId++;
      const slotCode = `${spec.prefix}${String(i + 1).padStart(2, '0')}`;
      const st = spec.statuses[i] || 'available';
      const isActive = st === 'occupied' || st === 'overstay';
      slots.push({
        id: slotId,
        payload: {
          slotCode,
          floor: spec.floor,
          zone: spec.zone,
          label: `${spec.labelPrefix} ${i + 1}`,
          slotType: spec.slotType,
          unitId: null,
          flatNumber: spec.flats[i] ?? null,
          status: isActive ? 'occupied' : st,
          hourlyRate: spec.hourlyRate,
          freeWindowMinutes: spec.freeWindowMinutes,
        },
      });
      if (isActive) {
        const plate = spec.plates[plateIdx % spec.plates.length];
        plateIdx += 1;
        sessions.push({
          id: nextSessionId++,
          payload: {
            slotId,
            slotCode,
            vehiclePlate: plate,
            vehicleType: spec.vehicleType,
            ticketCode: `PK-${1000 + nextSessionId}`,
            entryTime: hoursAgo(st === 'overstay' ? 4.5 : 1 + (i % 5) * 0.8),
            exitTime: null,
            feeAmount: st === 'overstay' ? '90.00' : '0.00',
            paymentStatus: st === 'overstay' ? 'pending' : 'free',
            status: st === 'overstay' ? 'overstay' : 'active',
            notes: st === 'overstay' ? 'Visitor exceeded 2h window' : `${spec.floor} active session`,
          },
        });
      }
    }
  }

  return { slots, sessions };
}
