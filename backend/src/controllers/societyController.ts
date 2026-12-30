import { Request, Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import { db, towers, units, residents, vehicles, dailyStaff, staffAttendance } from '../../../src/db';
import {
  createTowerSchema,
  createUnitSchema,
  createResidentSchema,
  createVehicleSchema,
  createStaffSchema,
  emergencyContacts,
} from '../../../src/types';
import { generateStaffPassCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

// ---- Towers ----
export async function listTowers(_req: Request, res: Response) {
  const rows = await db.select().from(towers).orderBy(asc(towers.code));
  res.json({ towers: rows });
}

export async function createTower(req: Request, res: Response) {
  const parsed = createTowerSchema.parse(req.body);
  const [created] = await db.insert(towers).values(parsed).returning();
  res.status(201).json({ tower: created });
}

// ---- Units ----
export async function listUnits(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: units.id,
      towerId: units.towerId,
      towerName: towers.name,
      towerCode: towers.code,
      flatNumber: units.flatNumber,
      floor: units.floor,
      areaSqft: units.areaSqft,
      bhkType: units.bhkType,
      occupancyStatus: units.occupancyStatus,
      intercomExt: units.intercomExt,
      monthlyParkingFee: units.monthlyParkingFee,
    })
    .from(units)
    .innerJoin(towers, eq(units.towerId, towers.id))
    .orderBy(asc(units.flatNumber));

  res.json({ units: rows });
}

export async function createUnit(req: Request, res: Response) {
  const parsed = createUnitSchema.parse(req.body);
  const [created] = await db
    .insert(units)
    .values({
      ...parsed,
      monthlyParkingFee: parsed.monthlyParkingFee.toFixed(2),
    })
    .returning();
  res.status(201).json({ unit: created });
}

export async function updateUnit(req: Request, res: Response) {
  const id = Number(req.params.id);
  const parsed = createUnitSchema.partial().parse(req.body);
  const updateData: Record<string, unknown> = { ...parsed };
  if (parsed.monthlyParkingFee !== undefined) {
    updateData.monthlyParkingFee = parsed.monthlyParkingFee.toFixed(2);
  }
  const [updated] = await db.update(units).set(updateData).where(eq(units.id, id)).returning();
  if (!updated) throw new HttpError(404, 'Unit not found');
  res.json({ unit: updated });
}

export async function getMyFlat(req: AuthRequest, res: Response) {
  if (!req.user?.unitId) {
    res.json({ unit: null, residents: [], vehicles: [], staff: [] });
    return;
  }
  const [unit] = await db
    .select({
      id: units.id,
      flatNumber: units.flatNumber,
      floor: units.floor,
      areaSqft: units.areaSqft,
      bhkType: units.bhkType,
      occupancyStatus: units.occupancyStatus,
      intercomExt: units.intercomExt,
      monthlyParkingFee: units.monthlyParkingFee,
      towerName: towers.name,
      societyName: towers.societyName,
    })
    .from(units)
    .innerJoin(towers, eq(units.towerId, towers.id))
    .where(eq(units.id, req.user.unitId));

  const flatResidents = await db
    .select()
    .from(residents)
    .where(eq(residents.unitId, req.user.unitId));
  const flatVehicles = await db
    .select()
    .from(vehicles)
    .where(eq(vehicles.unitId, req.user.unitId));
  const allStaff = await db.select().from(dailyStaff);
  const flatStaff = unit
    ? allStaff.filter((s) => (s.assignedUnits || []).includes(unit.flatNumber))
    : [];

  res.json({ unit, residents: flatResidents, vehicles: flatVehicles, staff: flatStaff });
}

// ---- Residents ----
export async function listResidents(req: Request, res: Response) {
  const unitId = req.query.unitId ? Number(req.query.unitId) : undefined;
  const query = db
    .select({
      id: residents.id,
      unitId: residents.unitId,
      flatNumber: units.flatNumber,
      fullName: residents.fullName,
      relation: residents.relation,
      phone: residents.phone,
      email: residents.email,
      isPrimary: residents.isPrimary,
      moveInDate: residents.moveInDate,
      emergencyContact: residents.emergencyContact,
      kycDocUrl: residents.kycDocUrl,
    })
    .from(residents)
    .innerJoin(units, eq(residents.unitId, units.id));

  const rows = unitId
    ? await query.where(eq(residents.unitId, unitId)).orderBy(asc(residents.fullName))
    : await query.orderBy(asc(units.flatNumber), asc(residents.fullName));

  res.json({ residents: rows });
}

export async function createResident(req: Request, res: Response) {
  const parsed = createResidentSchema.parse(req.body);
  const kycDocUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const [created] = await db
    .insert(residents)
    .values({
      ...parsed,
      email: parsed.email || null,
      moveInDate: parsed.moveInDate || null,
      kycDocUrl,
    })
    .returning();
  res.status(201).json({ resident: created });
}

// ---- Vehicles ----
export async function listVehicles(req: Request, res: Response) {
  const unitId = req.query.unitId ? Number(req.query.unitId) : undefined;
  const query = db
    .select({
      id: vehicles.id,
      unitId: vehicles.unitId,
      flatNumber: units.flatNumber,
      vehicleType: vehicles.vehicleType,
      registrationNumber: vehicles.registrationNumber,
      makeModel: vehicles.makeModel,
      color: vehicles.color,
      stickerTag: vehicles.stickerTag,
      rfidTag: vehicles.rfidTag,
      createdAt: vehicles.createdAt,
    })
    .from(vehicles)
    .innerJoin(units, eq(vehicles.unitId, units.id));

  const rows = unitId
    ? await query.where(eq(vehicles.unitId, unitId))
    : await query.orderBy(desc(vehicles.createdAt));

  res.json({ vehicles: rows });
}

export async function createVehicle(req: AuthRequest, res: Response) {
  const body = { ...req.body };
  if (req.user?.role === 'resident' && req.user.unitId) {
    body.unitId = req.user.unitId;
  }
  const parsed = createVehicleSchema.parse(body);
  const [created] = await db
    .insert(vehicles)
    .values({
      ...parsed,
      registrationNumber: parsed.registrationNumber.toUpperCase().trim(),
    })
    .returning();
  res.status(201).json({ vehicle: created });
}

export async function deleteVehicle(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(vehicles).where(eq(vehicles.id, id));
  if (!existing) throw new HttpError(404, 'Vehicle not found');
  if (req.user?.role === 'resident' && existing.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only remove vehicles registered to your own flat.');
  }
  await db.delete(vehicles).where(eq(vehicles.id, id));
  res.json({ deleted: true });
}

// ---- Daily Staff ----
export async function listDailyStaff(_req: Request, res: Response) {
  const staffRows = await db.select().from(dailyStaff).orderBy(asc(dailyStaff.fullName));
  const activeAttendance = await db
    .select()
    .from(staffAttendance)
    .where(eq(staffAttendance.status, 'inside'));

  const insideMap = new Map(activeAttendance.map((a) => [a.staffId, a]));

  res.json({
    staff: staffRows.map((s) => ({
      ...s,
      isInside: insideMap.has(s.id),
      activeAttendance: insideMap.get(s.id) || null,
    })),
  });
}

export async function createDailyStaff(req: Request, res: Response) {
  const parsed = createStaffSchema.parse(req.body);
  const passCode = generateStaffPassCode();
  const [created] = await db
    .insert(dailyStaff)
    .values({
      fullName: parsed.fullName,
      phone: parsed.phone,
      role: parsed.role,
      assignedUnits: parsed.assignedUnits,
      passCode,
      photoUrl: req.file ? `/uploads/${req.file.filename}` : null,
    })
    .returning();
  res.status(201).json({ staff: created });
}

export async function getEmergencyDirectory(_req: Request, res: Response) {
  res.json({ contacts: emergencyContacts });
}
