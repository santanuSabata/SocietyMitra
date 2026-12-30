import { Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import {
  db,
  units,
  towers,
  vehicles,
  visitorInvites,
  visitorLogs,
  gateEvents,
  dailyStaff,
  staffAttendance,
  parkingSlots,
  parkingSessions,
  users,
} from '../../../src/db';
import {
  createInviteSchema,
  walkInVisitorSchema,
  denyVisitorSchema,
  verifyOtpSchema,
} from '../../../src/types';
import {
  generateSixDigitOtp,
  generateQrDataUrl,
  generateTicketCode,
  createVehicleQrPayload,
  verifyVehicleQrSignature,
  VehicleQrPayload,
} from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { env } from '../config/env';

// ---- Pre-Approved Visitor Invites ----
export async function listInvites(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: visitorInvites.id,
      unitId: visitorInvites.unitId,
      flatNumber: units.flatNumber,
      visitorName: visitorInvites.visitorName,
      visitorPhone: visitorInvites.visitorPhone,
      purpose: visitorInvites.purpose,
      vehiclePlate: visitorInvites.vehiclePlate,
      inviteType: visitorInvites.inviteType,
      passCode: visitorInvites.passCode,
      qrPayload: visitorInvites.qrPayload,
      validFrom: visitorInvites.validFrom,
      validUntil: visitorInvites.validUntil,
      status: visitorInvites.status,
      createdAt: visitorInvites.createdAt,
    })
    .from(visitorInvites)
    .innerJoin(units, eq(visitorInvites.unitId, units.id));

  const rows =
    req.user?.role === 'resident' && req.user.unitId
      ? await baseQuery
          .where(eq(visitorInvites.unitId, req.user.unitId))
          .orderBy(desc(visitorInvites.createdAt))
      : await baseQuery.orderBy(desc(visitorInvites.createdAt));

  res.json({ invites: rows });
}

export async function createInvite(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createInviteSchema.parse(req.body);
  const unitId =
    req.user.role === 'resident' ? req.user.unitId : parsed.unitId ?? req.user.unitId;
  if (!unitId) throw new HttpError(400, 'Please specify a valid flat/unit.');

  const [unit] = await db.select().from(units).where(eq(units.id, unitId));
  if (!unit) throw new HttpError(404, 'Unit not found');

  const passCode = generateSixDigitOtp();
  const validFrom = new Date();
  const validUntil = new Date(validFrom.getTime() + parsed.validHours * 3600 * 1000);
  const qrPayload = JSON.stringify({
    code: passCode,
    flat: unit.flatNumber,
    name: parsed.visitorName,
    purpose: parsed.purpose,
    society: env.societyName,
  });

  const [created] = await db
    .insert(visitorInvites)
    .values({
      unitId,
      createdByUserId: req.user.id,
      visitorName: parsed.visitorName,
      visitorPhone: parsed.visitorPhone || null,
      purpose: parsed.purpose,
      vehiclePlate: parsed.vehiclePlate ? parsed.vehiclePlate.toUpperCase() : null,
      inviteType: parsed.inviteType,
      passCode,
      qrPayload,
      validFrom,
      validUntil,
      status: 'active',
    })
    .returning();

  const qrDataUrl = await generateQrDataUrl(qrPayload);
  res.status(201).json({
    invite: { ...created, flatNumber: unit.flatNumber },
    qrDataUrl,
  });
}

export async function getInviteQr(req: Request, res: Response) {
  const id = Number(req.params.id);
  const [invite] = await db
    .select({
      id: visitorInvites.id,
      passCode: visitorInvites.passCode,
      qrPayload: visitorInvites.qrPayload,
      visitorName: visitorInvites.visitorName,
      purpose: visitorInvites.purpose,
      validUntil: visitorInvites.validUntil,
      status: visitorInvites.status,
      flatNumber: units.flatNumber,
    })
    .from(visitorInvites)
    .innerJoin(units, eq(visitorInvites.unitId, units.id))
    .where(eq(visitorInvites.id, id));

  if (!invite) throw new HttpError(404, 'Invite not found');
  const qrDataUrl = await generateQrDataUrl(invite.qrPayload);
  res.json({ invite, qrDataUrl });
}

export async function cancelInvite(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [invite] = await db.select().from(visitorInvites).where(eq(visitorInvites.id, id));
  if (!invite) throw new HttpError(404, 'Invite not found');
  if (req.user?.role === 'resident' && invite.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only cancel invites for your own flat.');
  }
  const [updated] = await db
    .update(visitorInvites)
    .set({ status: 'cancelled' })
    .where(eq(visitorInvites.id, id))
    .returning();
  res.json({ invite: updated });
}

// ---- OTP Verification & Gate Check-In ----
export async function checkOtpPreview(req: Request, res: Response) {
  const passCode = String(req.body?.passCode || '').trim();
  if (!/^\d{6}$/.test(passCode)) {
    throw new HttpError(400, 'Please enter a valid 6-digit Gate Pass OTP.');
  }

  const [invite] = await db
    .select({
      id: visitorInvites.id,
      passCode: visitorInvites.passCode,
      visitorName: visitorInvites.visitorName,
      visitorPhone: visitorInvites.visitorPhone,
      purpose: visitorInvites.purpose,
      vehiclePlate: visitorInvites.vehiclePlate,
      inviteType: visitorInvites.inviteType,
      validFrom: visitorInvites.validFrom,
      validUntil: visitorInvites.validUntil,
      status: visitorInvites.status,
      unitId: visitorInvites.unitId,
      flatNumber: units.flatNumber,
    })
    .from(visitorInvites)
    .innerJoin(units, eq(visitorInvites.unitId, units.id))
    .where(and(eq(visitorInvites.passCode, passCode), eq(visitorInvites.status, 'active')));

  if (!invite) {
    throw new HttpError(404, 'Invalid or already used 6-digit Gate Pass Code.');
  }
  if (new Date() > invite.validUntil) {
    await db
      .update(visitorInvites)
      .set({ status: 'expired' })
      .where(eq(visitorInvites.id, invite.id));
    throw new HttpError(400, 'This Gate Pass Code has expired.');
  }

  res.json({ invite });
}

export async function verifyOtpCheckIn(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const rawParkingId = req.body?.parkingSlotId;
  const parsed = verifyOtpSchema.parse({
    passCode: req.body?.passCode,
    parkingSlotId:
      rawParkingId === '' || rawParkingId === undefined || rawParkingId === null
        ? null
        : Number(rawParkingId),
    vehiclePlate: req.body?.vehiclePlate || undefined,
  });
  const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;

  const [invite] = await db
    .select()
    .from(visitorInvites)
    .where(
      and(eq(visitorInvites.passCode, parsed.passCode), eq(visitorInvites.status, 'active'))
    );

  if (!invite) {
    throw new HttpError(404, 'Invalid or already used 6-digit Gate Pass Code.');
  }
  if (new Date() > invite.validUntil) {
    await db
      .update(visitorInvites)
      .set({ status: 'expired' })
      .where(eq(visitorInvites.id, invite.id));
    throw new HttpError(400, 'This Gate Pass Code has expired.');
  }

  const plate = (parsed.vehiclePlate || invite.vehiclePlate || '').toUpperCase().trim() || null;

  const [log] = await db
    .insert(visitorLogs)
    .values({
      inviteId: invite.id,
      unitId: invite.unitId,
      visitorName: invite.visitorName,
      visitorPhone: invite.visitorPhone || 'Pre-Approved',
      purpose: invite.purpose,
      vehiclePlate: plate,
      photoUrl,
      guardUserId: req.user.id,
      parkingSlotId: parsed.parkingSlotId ?? null,
      status: 'inside',
      notes: 'Verified via 6-digit OTP Gate Pass + camera photo',
    })
    .returning();

  if (invite.inviteType === 'single_use') {
    await db
      .update(visitorInvites)
      .set({ status: 'used' })
      .where(eq(visitorInvites.id, invite.id));
  }

  if (parsed.parkingSlotId && plate) {
    const [slot] = await db
      .select()
      .from(parkingSlots)
      .where(eq(parkingSlots.id, parsed.parkingSlotId));
    if (slot) {
      await db
        .update(parkingSlots)
        .set({ status: 'occupied' })
        .where(eq(parkingSlots.id, slot.id));
      await db.insert(parkingSessions).values({
        slotId: slot.id,
        visitorLogId: log.id,
        vehiclePlate: plate,
        vehicleType: 'car',
        unitId: invite.unitId,
        ticketCode: generateTicketCode('PK-V'),
        expectedExitTime: new Date(Date.now() + slot.freeWindowMinutes * 60000),
        status: 'active',
        paymentStatus: 'free',
        notes: `Pre-approved guest ${invite.visitorName}`,
      });
    }
  }

  const [unit] = await db.select().from(units).where(eq(units.id, invite.unitId));
  await db.insert(gateEvents).values({
    gateName: 'Main Entry',
    action: 'opened',
    actorUserId: req.user.id,
    referenceType: 'visitor_log',
    referenceId: log.id,
    summary: `OTP verified (${parsed.passCode}): ${invite.visitorName} entered for ${unit?.flatNumber || 'Flat'}`,
  });

  res.status(201).json({ visitorLog: log, flatNumber: unit?.flatNumber });
}

// ---- Walk-in Visitor Logs ----
export async function listVisitorLogs(req: AuthRequest, res: Response) {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;

  const baseQuery = db
    .select({
      id: visitorLogs.id,
      unitId: visitorLogs.unitId,
      flatNumber: units.flatNumber,
      visitorName: visitorLogs.visitorName,
      visitorPhone: visitorLogs.visitorPhone,
      purpose: visitorLogs.purpose,
      vehiclePlate: visitorLogs.vehiclePlate,
      photoUrl: visitorLogs.photoUrl,
      guardName: users.name,
      parkingSlotId: visitorLogs.parkingSlotId,
      parkingSlotCode: parkingSlots.slotCode,
      entryTime: visitorLogs.entryTime,
      exitTime: visitorLogs.exitTime,
      status: visitorLogs.status,
      denialReason: visitorLogs.denialReason,
      notes: visitorLogs.notes,
    })
    .from(visitorLogs)
    .innerJoin(units, eq(visitorLogs.unitId, units.id))
    .innerJoin(users, eq(visitorLogs.guardUserId, users.id))
    .leftJoin(parkingSlots, eq(visitorLogs.parkingSlotId, parkingSlots.id));

  let rows;
  if (req.user?.role === 'resident' && req.user.unitId) {
    rows = await baseQuery
      .where(eq(visitorLogs.unitId, req.user.unitId))
      .orderBy(desc(visitorLogs.entryTime));
  } else if (statusFilter && ['pending_approval', 'inside', 'exited', 'denied'].includes(statusFilter)) {
    rows = await baseQuery
      .where(eq(visitorLogs.status, statusFilter as 'inside' | 'exited' | 'denied' | 'pending_approval'))
      .orderBy(desc(visitorLogs.entryTime));
  } else {
    rows = await baseQuery.orderBy(desc(visitorLogs.entryTime));
  }

  res.json({ logs: rows });
}

export async function walkInCheckIn(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = walkInVisitorSchema.parse(req.body);
  const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const plate = parsed.vehiclePlate ? parsed.vehiclePlate.toUpperCase().trim() : null;

  const [unit] = await db.select().from(units).where(eq(units.id, parsed.unitId));
  if (!unit) throw new HttpError(404, 'Unit not found');

  const [log] = await db
    .insert(visitorLogs)
    .values({
      unitId: parsed.unitId,
      visitorName: parsed.visitorName,
      visitorPhone: parsed.visitorPhone,
      purpose: parsed.purpose,
      vehiclePlate: plate,
      photoUrl,
      guardUserId: req.user.id,
      parkingSlotId: parsed.parkingSlotId ?? null,
      status: 'inside',
      notes: parsed.notes || null,
    })
    .returning();

  let parkingTicket: string | null = null;
  if (parsed.parkingSlotId) {
    const [slot] = await db
      .select()
      .from(parkingSlots)
      .where(eq(parkingSlots.id, parsed.parkingSlotId));
    if (slot) {
      parkingTicket = generateTicketCode('PK-V');
      await db
        .update(parkingSlots)
        .set({ status: 'occupied' })
        .where(eq(parkingSlots.id, slot.id));
      await db.insert(parkingSessions).values({
        slotId: slot.id,
        visitorLogId: log.id,
        vehiclePlate: plate || `VIS-${log.id}`,
        vehicleType: parsed.vehicleType,
        unitId: parsed.unitId,
        ticketCode: parkingTicket,
        expectedExitTime: new Date(Date.now() + slot.freeWindowMinutes * 60000),
        paymentStatus: 'free',
        status: 'active',
        notes: `Walk-in visitor ${parsed.visitorName}`,
      });
    }
  }

  await db.insert(gateEvents).values({
    gateName: 'Main Entry',
    action: 'opened',
    actorUserId: req.user.id,
    referenceType: 'visitor_log',
    referenceId: log.id,
    summary: `Walk-in ${parsed.purpose}: ${parsed.visitorName} → ${unit.flatNumber}${parkingTicket ? ` (Slot ticket ${parkingTicket})` : ''}`,
  });

  res.status(201).json({ visitorLog: log, parkingTicket });
}

export async function checkOutVisitor(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const id = Number(req.params.id);
  const [existing] = await db.select().from(visitorLogs).where(eq(visitorLogs.id, id));
  if (!existing) throw new HttpError(404, 'Visitor log not found');
  if (existing.status === 'exited') {
    res.json({ visitorLog: existing, parkingFee: 0 });
    return;
  }

  const exitTime = new Date();
  const [updated] = await db
    .update(visitorLogs)
    .set({ status: 'exited', exitTime })
    .where(eq(visitorLogs.id, id))
    .returning();

  let parkingFee = 0;
  // Auto-checkout linked parking session and release slot
  const linkedSessions = await db
    .select()
    .from(parkingSessions)
    .where(and(eq(parkingSessions.visitorLogId, id)));

  for (const session of linkedSessions) {
    if (session.status !== 'closed') {
      const [slot] = await db
        .select()
        .from(parkingSlots)
        .where(eq(parkingSlots.id, session.slotId));
      const minutes = Math.max(1, Math.ceil((exitTime.getTime() - session.entryTime.getTime()) / 60000));
      const freeMins = slot?.freeWindowMinutes ?? env.freeVisitorParkingMinutes;
      const rate = Number(slot?.hourlyRate ?? env.visitorOvertimeRatePerHour);
      if (minutes > freeMins && rate > 0) {
        const extraHrs = Math.ceil((minutes - freeMins) / 60);
        parkingFee = Number((extraHrs * rate).toFixed(2));
      }
      await db
        .update(parkingSessions)
        .set({
          exitTime,
          feeAmount: parkingFee.toFixed(2),
          paymentStatus: parkingFee > 0 ? 'paid' : 'free',
          status: 'closed',
        })
        .where(eq(parkingSessions.id, session.id));

      if (slot) {
        await db
          .update(parkingSlots)
          .set({ status: 'available' })
          .where(eq(parkingSlots.id, slot.id));
      }
    }
  }

  await db.insert(gateEvents).values({
    gateName: 'Main Exit',
    action: 'closed',
    actorUserId: req.user.id,
    referenceType: 'visitor_log',
    referenceId: id,
    summary: `Visitor ${existing.visitorName} exited${parkingFee > 0 ? ` (Parking fee ₹${parkingFee} settled)` : ''}`,
  });

  res.json({ visitorLog: updated, parkingFee });
}

export async function denyVisitor(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = denyVisitorSchema.parse(req.body);
  const [unit] = await db.select().from(units).where(eq(units.id, parsed.unitId));
  if (!unit) throw new HttpError(404, 'Unit not found');

  const [log] = await db
    .insert(visitorLogs)
    .values({
      unitId: parsed.unitId,
      visitorName: parsed.visitorName,
      visitorPhone: parsed.visitorPhone,
      purpose: parsed.purpose,
      vehiclePlate: parsed.vehiclePlate ? parsed.vehiclePlate.toUpperCase() : null,
      guardUserId: req.user.id,
      status: 'denied',
      denialReason: parsed.denialReason,
      exitTime: new Date(),
    })
    .returning();

  await db.insert(gateEvents).values({
    gateName: 'Main Entry',
    action: 'denied',
    actorUserId: req.user.id,
    referenceType: 'visitor_log',
    referenceId: log.id,
    summary: `Denied entry: ${parsed.visitorName} for ${unit.flatNumber} — ${parsed.denialReason}`,
  });

  res.status(201).json({ visitorLog: log });
}

// ---- Daily Staff Attendance ----
export async function checkInStaff(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const staffId = Number(req.params.staffId);
  const [staff] = await db.select().from(dailyStaff).where(eq(dailyStaff.id, staffId));
  if (!staff) throw new HttpError(404, 'Staff member not found');

  const existing = await db
    .select()
    .from(staffAttendance)
    .where(and(eq(staffAttendance.staffId, staffId), eq(staffAttendance.status, 'inside')));
  if (existing.length > 0) {
    throw new HttpError(409, `${staff.fullName} is already marked inside.`);
  }

  const [record] = await db
    .insert(staffAttendance)
    .values({
      staffId,
      checkedInBy: req.user.id,
      status: 'inside',
      notes: req.body?.notes || null,
    })
    .returning();

  await db.insert(gateEvents).values({
    gateName: 'Service Gate',
    action: 'opened',
    actorUserId: req.user.id,
    referenceType: 'staff',
    referenceId: staffId,
    summary: `Staff check-in: ${staff.fullName} (${staff.role}, ${staff.passCode})`,
  });

  res.status(201).json({ attendance: record });
}

export async function checkOutStaff(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const staffId = Number(req.params.staffId);
  const [active] = await db
    .select()
    .from(staffAttendance)
    .where(and(eq(staffAttendance.staffId, staffId), eq(staffAttendance.status, 'inside')));
  if (!active) throw new HttpError(404, 'No active check-in found for this staff member.');

  const [updated] = await db
    .update(staffAttendance)
    .set({
      status: 'exited',
      exitTime: new Date(),
      checkedOutBy: req.user.id,
    })
    .where(eq(staffAttendance.id, active.id))
    .returning();

  const [staff] = await db.select().from(dailyStaff).where(eq(dailyStaff.id, staffId));
  await db.insert(gateEvents).values({
    gateName: 'Service Gate',
    action: 'closed',
    actorUserId: req.user.id,
    referenceType: 'staff',
    referenceId: staffId,
    summary: `Staff check-out: ${staff?.fullName || staffId}`,
  });

  res.json({ attendance: updated });
}

// ---- Gate Events ----
export async function listGateEvents(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: gateEvents.id,
      gateName: gateEvents.gateName,
      action: gateEvents.action,
      actorName: users.name,
      referenceType: gateEvents.referenceType,
      referenceId: gateEvents.referenceId,
      summary: gateEvents.summary,
      createdAt: gateEvents.createdAt,
    })
    .from(gateEvents)
    .leftJoin(users, eq(gateEvents.actorUserId, users.id))
    .orderBy(desc(gateEvents.createdAt))
    .limit(50);

  res.json({ events: rows });
}

export async function logManualGateEvent(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const gateName = String(req.body?.gateName || 'Main Entry');
  const action = (['opened', 'closed', 'denied', 'alert'].includes(req.body?.action)
    ? req.body.action
    : 'opened') as 'opened' | 'closed' | 'denied' | 'alert';
  const summary = String(req.body?.summary || `Barrier ${action} manually at ${gateName}`);

  const [created] = await db
    .insert(gateEvents)
    .values({
      gateName,
      action,
      actorUserId: req.user.id,
      referenceType: 'manual_barrier',
      summary,
    })
    .returning();
  res.status(201).json({ event: created });
}

// ==================== CAR QR CODE GATE AUTOMATION ====================

export async function getVehicleQrPass(req: AuthRequest, res: Response) {
  const vehicleId = Number(req.params.id);
  const [row] = await db
    .select({
      id: vehicles.id,
      unitId: vehicles.unitId,
      flatNumber: units.flatNumber,
      towerName: towers.name,
      vehicleType: vehicles.vehicleType,
      registrationNumber: vehicles.registrationNumber,
      makeModel: vehicles.makeModel,
      color: vehicles.color,
      stickerTag: vehicles.stickerTag,
      rfidTag: vehicles.rfidTag,
    })
    .from(vehicles)
    .innerJoin(units, eq(vehicles.unitId, units.id))
    .innerJoin(towers, eq(units.towerId, towers.id))
    .where(eq(vehicles.id, vehicleId));

  if (!row) throw new HttpError(404, 'Vehicle not found');
  if (req.user?.role === 'resident' && row.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only view QR passes for vehicles linked to your flat.');
  }

  const payload = createVehicleQrPayload(row);
  const qrPayloadString = JSON.stringify(payload);
  const qrDataUrl = await generateQrDataUrl(qrPayloadString);

  res.json({
    vehicle: row,
    payload,
    qrPayloadString,
    qrDataUrl,
  });
}

export async function scanCarQrGate(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const rawQr = typeof req.body?.qrPayload === 'string' ? req.body.qrPayload.trim() : '';
  const manualPlate =
    typeof req.body?.plate === 'string' ? req.body.plate.toUpperCase().trim() : '';
  const requestedDirection =
    req.body?.direction === 'entry' || req.body?.direction === 'exit'
      ? (req.body.direction as 'entry' | 'exit')
      : 'auto';

  let lookupVehicleId: number | null = null;
  let lookupPlate: string | null = null;
  let authMethod: 'qr' | 'manual_plate' = 'manual_plate';

  if (rawQr) {
    let parsed: Partial<VehicleQrPayload>;
    try {
      parsed = JSON.parse(rawQr) as Partial<VehicleQrPayload>;
    } catch {
      await db.insert(gateEvents).values({
        gateName: 'Auto QR Barrier',
        action: 'denied',
        actorUserId: req.user.id,
        referenceType: 'vehicle',
        summary: `Denied: Unrecognized QR payload scanned (${rawQr.slice(0, 40)})`,
      });
      res.status(403).json({
        decision: 'DENIED',
        reason: 'INVALID_QR_FORMAT',
        barrier: 'Barrier LOCKED',
        message: 'Unrecognized QR code format. Expected a SocietyMitra Vehicle QR Pass.',
      });
      return;
    }

    if (!verifyVehicleQrSignature(parsed)) {
      await db.insert(gateEvents).values({
        gateName: 'Auto QR Barrier',
        action: 'denied',
        actorUserId: req.user.id,
        referenceType: 'vehicle',
        summary: `Denied: Tampered or invalid HMAC signature on Vehicle QR (${parsed.plate || 'unknown'})`,
      });
      res.status(403).json({
        decision: 'DENIED',
        reason: 'INVALID_SIGNATURE',
        barrier: 'Barrier LOCKED',
        message: 'Security check failed: Invalid or forged Vehicle QR signature.',
      });
      return;
    }

    lookupVehicleId = parsed.vehicleId!;
    lookupPlate = parsed.plate!.toUpperCase().trim();
    authMethod = 'qr';
  } else if (manualPlate) {
    lookupPlate = manualPlate;
    authMethod = 'manual_plate';
  } else {
    throw new HttpError(400, 'Provide either a scanned qrPayload or a vehicle plate number.');
  }

  const [vehicle] = await db
    .select({
      id: vehicles.id,
      unitId: vehicles.unitId,
      flatNumber: units.flatNumber,
      towerName: towers.name,
      vehicleType: vehicles.vehicleType,
      registrationNumber: vehicles.registrationNumber,
      makeModel: vehicles.makeModel,
      color: vehicles.color,
      stickerTag: vehicles.stickerTag,
      rfidTag: vehicles.rfidTag,
    })
    .from(vehicles)
    .innerJoin(units, eq(vehicles.unitId, units.id))
    .innerJoin(towers, eq(units.towerId, towers.id))
    .where(
      lookupVehicleId
        ? eq(vehicles.id, lookupVehicleId)
        : eq(vehicles.registrationNumber, lookupPlate!)
    );

  if (!vehicle) {
    await db.insert(gateEvents).values({
      gateName: 'Auto QR Barrier',
      action: 'denied',
      actorUserId: req.user.id,
      referenceType: 'vehicle',
      summary: `Denied: Unregistered vehicle ${lookupPlate || 'Unknown'}`,
    });
    res.status(403).json({
      decision: 'DENIED',
      reason: 'UNAUTHORIZED_VEHICLE',
      barrier: 'Barrier LOCKED',
      message: `Vehicle ${lookupPlate || ''} is not registered in Greenfield Heights CHS.`,
    });
    return;
  }

  // Check for active parking session for this vehicle plate
  const activeRows = await db
    .select({
      session: parkingSessions,
      slot: parkingSlots,
    })
    .from(parkingSessions)
    .innerJoin(parkingSlots, eq(parkingSessions.slotId, parkingSlots.id))
    .where(eq(parkingSessions.vehiclePlate, vehicle.registrationNumber));

  const activeEntry = activeRows.find((r) => r.session.status !== 'closed');

  const isExit =
    requestedDirection === 'exit' || (requestedDirection === 'auto' && Boolean(activeEntry));

  if (isExit && activeEntry) {
    const exitTime = new Date();
    const minutesParked = Math.max(
      1,
      Math.ceil((exitTime.getTime() - activeEntry.session.entryTime.getTime()) / 60000)
    );
    const freeMins = activeEntry.slot.freeWindowMinutes ?? env.freeVisitorParkingMinutes;
    const rate = Number(activeEntry.slot.hourlyRate || 0);
    let fee = 0;
    if (activeEntry.slot.zone !== 'A' && minutesParked > freeMins && rate > 0) {
      fee = Number((Math.ceil((minutesParked - freeMins) / 60) * rate).toFixed(2));
    }

    const [closedSession] = await db
      .update(parkingSessions)
      .set({
        exitTime,
        feeAmount: fee.toFixed(2),
        paymentStatus: fee > 0 ? 'paid' : 'free',
        status: 'closed',
      })
      .where(eq(parkingSessions.id, activeEntry.session.id))
      .returning();

    await db
      .update(parkingSlots)
      .set({ status: activeEntry.slot.unitId ? 'reserved' : 'available' })
      .where(eq(parkingSlots.id, activeEntry.slot.id));

    await db.insert(gateEvents).values({
      gateName: 'Main Exit (Auto QR)',
      action: 'closed',
      actorUserId: req.user.id,
      referenceType: 'vehicle',
      referenceId: vehicle.id,
      summary: `AUTO EXIT: ${vehicle.registrationNumber} (${vehicle.flatNumber}) left ${activeEntry.slot.slotCode} after ${minutesParked}m${fee > 0 ? ` • Fee ₹${fee}` : ''} [${authMethod}]`,
    });

    res.json({
      decision: 'EXIT_ALLOWED',
      barrier: 'Main Exit Barrier — OPENED',
      authMethod,
      vehicle,
      slot: activeEntry.slot,
      session: closedSession,
      durationMinutes: minutesParked,
      fee,
      message: `Goodbye ${vehicle.flatNumber}! Exit barrier opened for ${vehicle.registrationNumber}.`,
    });
    return;
  }

  // ENTRY FLOW: find linked slot first, else available slot matching vehicle type, else any available non-visitor slot
  const allSlots = await db.select().from(parkingSlots);
  const preferredZone =
    vehicle.vehicleType === 'ev' ? 'B' : vehicle.vehicleType === 'two_wheeler' ? 'C' : 'A';

  let targetSlot =
    allSlots.find((s) => s.unitId === vehicle.unitId && s.status !== 'occupied' && s.status !== 'maintenance') ||
    allSlots.find((s) => s.zone === preferredZone && s.status === 'available') ||
    allSlots.find((s) => s.zone !== 'V' && s.status === 'available') ||
    allSlots.find((s) => s.status === 'available');

  let session = null;
  if (targetSlot) {
    const ticketCode = generateTicketCode(`QR-${targetSlot.zone}`);
    const [created] = await db
      .insert(parkingSessions)
      .values({
        slotId: targetSlot.id,
        vehiclePlate: vehicle.registrationNumber,
        vehicleType: vehicle.vehicleType,
        unitId: vehicle.unitId,
        ticketCode,
        expectedExitTime: new Date(Date.now() + targetSlot.freeWindowMinutes * 60000),
        feeAmount: '0.00',
        paymentStatus: 'free',
        status: 'active',
        notes: `Automated ${authMethod === 'qr' ? 'QR pass' : 'plate'} entry`,
      })
      .returning();
    session = created;

    await db
      .update(parkingSlots)
      .set({ status: 'occupied' })
      .where(eq(parkingSlots.id, targetSlot.id));
  }

  await db.insert(gateEvents).values({
    gateName: 'Main Entry (Auto QR)',
    action: 'opened',
    actorUserId: req.user.id,
    referenceType: 'vehicle',
    referenceId: vehicle.id,
    summary: `AUTO ENTRY: ${vehicle.registrationNumber} (${vehicle.flatNumber})${targetSlot ? ` → Bay ${targetSlot.slotCode}` : ' (no bay assigned)'} [${authMethod}]`,
  });

  res.status(201).json({
    decision: 'ENTRY_ALLOWED',
    barrier: 'Main Entry Barrier — OPENED',
    authMethod,
    vehicle,
    slot: targetSlot || null,
    session,
    message: `Welcome ${vehicle.flatNumber}! Entry barrier opened for ${vehicle.registrationNumber}.`,
  });
}

export async function listCarQrHistory(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: gateEvents.id,
      gateName: gateEvents.gateName,
      action: gateEvents.action,
      actorName: users.name,
      referenceId: gateEvents.referenceId,
      summary: gateEvents.summary,
      createdAt: gateEvents.createdAt,
    })
    .from(gateEvents)
    .leftJoin(users, eq(gateEvents.actorUserId, users.id))
    .where(eq(gateEvents.referenceType, 'vehicle'))
    .orderBy(desc(gateEvents.createdAt))
    .limit(30);

  res.json({ events: rows });
}
