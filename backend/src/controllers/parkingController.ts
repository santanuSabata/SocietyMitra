import { Request, Response } from 'express';
import { asc, desc, eq, ne } from 'drizzle-orm';
import { db, parkingSlots, parkingSessions, units, gateEvents } from '../../../src/db';
import { createParkingSessionSchema } from '../../../src/types';
import { generateTicketCode } from '../services/otpService';
import { runParkingOverstayCheck } from '../jobs';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { env } from '../config/env';

export async function getParkingMap(_req: Request, res: Response) {
  const slots = await db
    .select({
      id: parkingSlots.id,
      slotCode: parkingSlots.slotCode,
      zone: parkingSlots.zone,
      label: parkingSlots.label,
      slotType: parkingSlots.slotType,
      unitId: parkingSlots.unitId,
      flatNumber: units.flatNumber,
      status: parkingSlots.status,
      hourlyRate: parkingSlots.hourlyRate,
      freeWindowMinutes: parkingSlots.freeWindowMinutes,
    })
    .from(parkingSlots)
    .leftJoin(units, eq(parkingSlots.unitId, units.id))
    .orderBy(asc(parkingSlots.zone), asc(parkingSlots.slotCode));

  const activeSessions = await db
    .select({
      id: parkingSessions.id,
      slotId: parkingSessions.slotId,
      vehiclePlate: parkingSessions.vehiclePlate,
      vehicleType: parkingSessions.vehicleType,
      ticketCode: parkingSessions.ticketCode,
      entryTime: parkingSessions.entryTime,
      expectedExitTime: parkingSessions.expectedExitTime,
      feeAmount: parkingSessions.feeAmount,
      paymentStatus: parkingSessions.paymentStatus,
      status: parkingSessions.status,
      notes: parkingSessions.notes,
    })
    .from(parkingSessions)
    .where(ne(parkingSessions.status, 'closed'));

  const sessionBySlot = new Map(activeSessions.map((s) => [s.slotId, s]));

  const enriched = slots.map((slot) => ({
    ...slot,
    activeSession: sessionBySlot.get(slot.id) || null,
  }));

  res.json({
    slots: enriched,
    rules: {
      freeVisitorParkingMinutes: env.freeVisitorParkingMinutes,
      visitorOvertimeRatePerHour: env.visitorOvertimeRatePerHour,
    },
  });
}

export async function listParkingSessions(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: parkingSessions.id,
      slotId: parkingSessions.slotId,
      slotCode: parkingSlots.slotCode,
      zone: parkingSlots.zone,
      flatNumber: units.flatNumber,
      vehiclePlate: parkingSessions.vehiclePlate,
      vehicleType: parkingSessions.vehicleType,
      ticketCode: parkingSessions.ticketCode,
      entryTime: parkingSessions.entryTime,
      exitTime: parkingSessions.exitTime,
      expectedExitTime: parkingSessions.expectedExitTime,
      feeAmount: parkingSessions.feeAmount,
      paymentStatus: parkingSessions.paymentStatus,
      status: parkingSessions.status,
      notes: parkingSessions.notes,
    })
    .from(parkingSessions)
    .innerJoin(parkingSlots, eq(parkingSessions.slotId, parkingSlots.id))
    .leftJoin(units, eq(parkingSessions.unitId, units.id))
    .orderBy(desc(parkingSessions.entryTime))
    .limit(100);

  res.json({ sessions: rows });
}

export async function createParkingSession(req: AuthRequest, res: Response) {
  const parsed = createParkingSessionSchema.parse(req.body);
  const [slot] = await db.select().from(parkingSlots).where(eq(parkingSlots.id, parsed.slotId));
  if (!slot) throw new HttpError(404, 'Parking slot not found');
  if (slot.status === 'occupied') {
    throw new HttpError(409, `Slot ${slot.slotCode} is already occupied.`);
  }

  const ticketCode = generateTicketCode(`PK-${slot.zone}`);
  const expectedExitTime = new Date(Date.now() + slot.freeWindowMinutes * 60000);

  const [session] = await db
    .insert(parkingSessions)
    .values({
      slotId: slot.id,
      vehiclePlate: parsed.vehiclePlate.toUpperCase().trim(),
      vehicleType: parsed.vehicleType,
      unitId: parsed.unitId ?? slot.unitId ?? null,
      ticketCode,
      expectedExitTime,
      feeAmount: '0.00',
      paymentStatus: 'free',
      status: 'active',
      notes: parsed.notes || null,
    })
    .returning();

  await db
    .update(parkingSlots)
    .set({ status: 'occupied' })
    .where(eq(parkingSlots.id, slot.id));

  await db.insert(gateEvents).values({
    gateName: 'Main Entry',
    action: 'opened',
    actorUserId: req.user?.id ?? null,
    referenceType: 'parking_session',
    referenceId: session.id,
    summary: `Parking assigned: ${session.vehiclePlate} → ${slot.slotCode} (${ticketCode})`,
  });

  res.status(201).json({ session, slot });
}

export async function closeParkingSession(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [session] = await db.select().from(parkingSessions).where(eq(parkingSessions.id, id));
  if (!session) throw new HttpError(404, 'Parking session not found');
  if (session.status === 'closed') {
    res.json({ session });
    return;
  }

  const [slot] = await db.select().from(parkingSlots).where(eq(parkingSlots.id, session.slotId));
  const exitTime = new Date();
  const minutesParked = Math.max(
    1,
    Math.ceil((exitTime.getTime() - session.entryTime.getTime()) / 60000)
  );
  const freeMins = slot?.freeWindowMinutes ?? env.freeVisitorParkingMinutes;
  const hourlyRate = Number(slot?.hourlyRate ?? env.visitorOvertimeRatePerHour);

  let fee = 0;
  if (slot?.zone !== 'A' && minutesParked > freeMins && hourlyRate > 0) {
    fee = Number((Math.ceil((minutesParked - freeMins) / 60) * hourlyRate).toFixed(2));
  }

  const [updated] = await db
    .update(parkingSessions)
    .set({
      exitTime,
      feeAmount: fee.toFixed(2),
      paymentStatus: fee > 0 ? 'paid' : 'free',
      status: 'closed',
    })
    .where(eq(parkingSessions.id, id))
    .returning();

  if (slot) {
    await db
      .update(parkingSlots)
      .set({ status: slot.unitId ? 'reserved' : 'available' })
      .where(eq(parkingSlots.id, slot.id));
  }

  await db.insert(gateEvents).values({
    gateName: 'Main Exit',
    action: 'closed',
    actorUserId: req.user?.id ?? null,
    referenceType: 'parking_session',
    referenceId: session.id,
    summary: `Vehicle ${session.vehiclePlate} exited ${slot?.slotCode || ''} — Fee ₹${fee}`,
  });

  res.json({ session: updated, minutesParked, calculatedFee: fee });
}

export async function triggerOverstayCheck(_req: Request, res: Response) {
  const result = await runParkingOverstayCheck();
  res.json(result);
}

export async function updateParkingSlot(req: Request, res: Response) {
  const id = Number(req.params.id);
  const status = req.body?.status;
  const hourlyRate = req.body?.hourlyRate;
  const freeWindowMinutes = req.body?.freeWindowMinutes;

  const updates: Record<string, unknown> = {};
  if (status && ['available', 'occupied', 'reserved', 'maintenance'].includes(status)) {
    updates.status = status;
  }
  if (hourlyRate !== undefined) updates.hourlyRate = Number(hourlyRate).toFixed(2);
  if (freeWindowMinutes !== undefined) updates.freeWindowMinutes = Number(freeWindowMinutes);

  const [updated] = await db
    .update(parkingSlots)
    .set(updates)
    .where(eq(parkingSlots.id, id))
    .returning();
  if (!updated) throw new HttpError(404, 'Parking slot not found');
  res.json({ slot: updated });
}
