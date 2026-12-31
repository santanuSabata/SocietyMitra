import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFloorStats,
  computeBayPositions,
  filterParkingSlots,
  generateFloorSampleSlots,
  getEffectiveSlotStatus,
  normalizeFloorCode,
  type ParkingSlotRecord,
} from './parkingLayout';

function makeSlot(overrides: Partial<ParkingSlotRecord> & { id: number; slotCode: string }): ParkingSlotRecord {
  return {
    zone: 'A',
    label: 'Bay',
    slotType: 'covered_car',
    flatNumber: null,
    status: 'available',
    hourlyRate: '0.00',
    freeWindowMinutes: 1440,
    activeSession: null,
    ...overrides,
  };
}

test('normalizeFloorCode maps legacy slots by zone and prefix', () => {
  assert.equal(normalizeFloorCode(makeSlot({ id: 1, slotCode: 'V-01', zone: 'V' })), 'G');
  assert.equal(normalizeFloorCode(makeSlot({ id: 2, slotCode: 'B-EV1', zone: 'B', slotType: 'ev_bay' })), 'B2');
  assert.equal(normalizeFloorCode(makeSlot({ id: 3, slotCode: 'A-P1', zone: 'A' })), 'B1');
  assert.equal(normalizeFloorCode(makeSlot({ id: 4, slotCode: 'C-2W1', zone: 'C', slotType: 'two_wheeler' })), 'P1');
  assert.equal(normalizeFloorCode(makeSlot({ id: 5, slotCode: 'CUSTOM', floor: 'P1', zone: 'A' })), 'P1');
});

test('computeBayPositions places bays in two facing rows across a driving aisle with no overlap', () => {
  const slots = Array.from({ length: 12 }, (_, i) =>
    makeSlot({ id: i + 1, slotCode: `B1-A${String(i + 1).padStart(2, '0')}`, floor: 'B1' })
  );
  const { placements, dimensions } = computeBayPositions(slots, 'B1');
  assert.equal(placements.length, 12);
  assert.equal(dimensions.columns, 6);

  const row0 = placements.filter((p) => p.row === 0);
  const row1 = placements.filter((p) => p.row === 1);
  assert.equal(row0.length, 6);
  assert.equal(row1.length, 6);

  // Row 0 faces +Z (0), Row 1 faces -Z (PI)
  assert.equal(row0[0].rotY, 0);
  assert.equal(row1[0].rotY, Math.PI);
  assert.ok(row1[0].z - row0[0].z > dimensions.aisleWidth);

  // No duplicate coordinates
  const coords = new Set(placements.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`));
  assert.equal(coords.size, 12);
});

test('calculateFloorStats computes counts and occupancy rate accurately', () => {
  const sample: ParkingSlotRecord[] = [
    makeSlot({ id: 1, slotCode: 'B2-EV01', floor: 'B2', zone: 'B', slotType: 'ev_bay', status: 'available' }),
    makeSlot({
      id: 2,
      slotCode: 'B2-EV02',
      floor: 'B2',
      zone: 'B',
      slotType: 'ev_bay',
      status: 'occupied',
      activeSession: {
        id: 1,
        vehiclePlate: 'MH 12 EV 7788',
        vehicleType: 'ev',
        ticketCode: 'PK-1',
        entryTime: '2026-12-30T00:00:00.000Z',
        feeAmount: '0.00',
        paymentStatus: 'free',
        status: 'active',
      },
    }),
    makeSlot({
      id: 3,
      slotCode: 'G-V01',
      floor: 'G',
      zone: 'V',
      slotType: 'visitor',
      status: 'occupied',
      activeSession: {
        id: 2,
        vehiclePlate: 'MH 14 XY 3311',
        vehicleType: 'car',
        ticketCode: 'PK-2',
        entryTime: '2026-12-29T20:00:00.000Z',
        feeAmount: '60.00',
        paymentStatus: 'pending',
        status: 'overstay',
      },
    }),
    makeSlot({ id: 4, slotCode: 'G-V02', floor: 'G', zone: 'V', slotType: 'visitor', status: 'maintenance' }),
  ];

  const allStats = calculateFloorStats(sample, 'ALL');
  assert.equal(allStats.total, 4);
  assert.equal(allStats.available, 1);
  assert.equal(allStats.occupied, 2);
  assert.equal(allStats.overstay, 1);
  assert.equal(allStats.maintenance, 1);
  assert.equal(allStats.evCount, 2);
  assert.equal(allStats.occupancyRate, 50);

  const b2Stats = calculateFloorStats(sample, 'B2');
  assert.equal(b2Stats.total, 2);
  assert.equal(b2Stats.occupied, 1);
  assert.equal(getEffectiveSlotStatus(sample[2]), 'overstay');
});

test('filterParkingSlots filters by floor, status, and search query', () => {
  const sample: ParkingSlotRecord[] = [
    makeSlot({ id: 1, slotCode: 'B2-EV01', floor: 'B2', zone: 'B', status: 'available', flatNumber: 'A-101' }),
    makeSlot({ id: 2, slotCode: 'G-V01', floor: 'G', zone: 'V', status: 'occupied', activeSession: { id: 1, vehiclePlate: 'MH 14 XY 3311', vehicleType: 'car', ticketCode: 'PK-1001', entryTime: '', feeAmount: '60.00', paymentStatus: 'pending', status: 'overstay' } }),
    makeSlot({ id: 3, slotCode: 'P1-2W01', floor: 'P1', zone: 'C', status: 'reserved', flatNumber: 'C-103' }),
  ];

  assert.equal(filterParkingSlots(sample, { floor: 'B2' }).length, 1);
  assert.equal(filterParkingSlots(sample, { status: 'overstay' }).length, 1);
  assert.equal(filterParkingSlots(sample, { status: 'occupied' }).length, 1);
  assert.equal(filterParkingSlots(sample, { query: 'xy 3311' })[0].slotCode, 'G-V01');
  assert.equal(filterParkingSlots(sample, { query: 'c-103' })[0].slotCode, 'P1-2W01');
});

test('generateFloorSampleSlots creates 48 bays evenly across B2, B1, G, P1', () => {
  const bundle = generateFloorSampleSlots(Date.parse('2026-12-30T00:00:00.000Z'));
  assert.equal(bundle.slots.length, 48);
  const byFloor = new Map<string, number>();
  for (const s of bundle.slots) {
    const f = String(s.payload.floor);
    byFloor.set(f, (byFloor.get(f) || 0) + 1);
  }
  assert.equal(byFloor.get('B2'), 12);
  assert.equal(byFloor.get('B1'), 12);
  assert.equal(byFloor.get('G'), 12);
  assert.equal(byFloor.get('P1'), 12);
  assert.ok(bundle.sessions.length >= 20);
});
