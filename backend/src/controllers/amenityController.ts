import { Request, Response } from 'express';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db, amenities, amenityBookings, units, users } from '../../../src/db';
import { createBookingSchema } from '../../../src/types';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

export async function listAmenities(_req: Request, res: Response) {
  const rows = await db.select().from(amenities).orderBy(asc(amenities.name));
  res.json({ amenities: rows });
}

export async function listBookings(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: amenityBookings.id,
      amenityId: amenityBookings.amenityId,
      amenityName: amenities.name,
      unitId: amenityBookings.unitId,
      flatNumber: units.flatNumber,
      bookedByName: users.name,
      bookingDate: amenityBookings.bookingDate,
      startTime: amenityBookings.startTime,
      endTime: amenityBookings.endTime,
      slotType: amenityBookings.slotType,
      amount: amenityBookings.amount,
      status: amenityBookings.status,
      purpose: amenityBookings.purpose,
      createdAt: amenityBookings.createdAt,
    })
    .from(amenityBookings)
    .innerJoin(amenities, eq(amenityBookings.amenityId, amenities.id))
    .innerJoin(units, eq(amenityBookings.unitId, units.id))
    .innerJoin(users, eq(amenityBookings.bookedByUserId, users.id));

  const rows =
    req.user?.role === 'resident' && req.user.unitId
      ? await baseQuery
          .where(eq(amenityBookings.unitId, req.user.unitId))
          .orderBy(desc(amenityBookings.bookingDate))
      : await baseQuery.orderBy(desc(amenityBookings.bookingDate));

  res.json({ bookings: rows });
}

export async function createBooking(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createBookingSchema.parse(req.body);
  const unitId =
    req.user.role === 'resident' ? req.user.unitId : parsed.unitId ?? req.user.unitId;
  if (!unitId) throw new HttpError(400, 'Please specify a valid flat/unit.');

  const [amenity] = await db
    .select()
    .from(amenities)
    .where(eq(amenities.id, parsed.amenityId));
  if (!amenity || !amenity.isActive) throw new HttpError(404, 'Amenity not found or inactive.');

  // Conflict check
  const existing = await db
    .select()
    .from(amenityBookings)
    .where(
      and(
        eq(amenityBookings.amenityId, parsed.amenityId),
        eq(amenityBookings.bookingDate, parsed.bookingDate),
        ne(amenityBookings.status, 'cancelled')
      )
    );

  const hasConflict = existing.some((b) => {
    if (parsed.slotType === 'daily' || b.slotType === 'daily') return true;
    return parsed.startTime < b.endTime && parsed.endTime > b.startTime;
  });

  if (hasConflict) {
    throw new HttpError(409, 'This amenity is already booked for the selected date/time slot.');
  }

  let amount = 0;
  if (parsed.slotType === 'daily') {
    amount = Number(amenity.dailyRate);
  } else {
    const [sh, sm] = parsed.startTime.split(':').map(Number);
    const [eh, em] = parsed.endTime.split(':').map(Number);
    const hrs = Math.max(1, Math.ceil(((eh * 60 + em) - (sh * 60 + sm)) / 60));
    amount = Number((hrs * Number(amenity.hourlyRate)).toFixed(2));
  }

  const [created] = await db
    .insert(amenityBookings)
    .values({
      amenityId: parsed.amenityId,
      unitId,
      bookedByUserId: req.user.id,
      bookingDate: parsed.bookingDate,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      slotType: parsed.slotType,
      amount: amount.toFixed(2),
      status: 'confirmed',
      purpose: parsed.purpose || null,
    })
    .returning();

  res.status(201).json({ booking: created });
}

export async function cancelBooking(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [existing] = await db
    .select()
    .from(amenityBookings)
    .where(eq(amenityBookings.id, id));
  if (!existing) throw new HttpError(404, 'Booking not found');
  if (req.user?.role === 'resident' && existing.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only cancel bookings for your own flat.');
  }
  const [updated] = await db
    .update(amenityBookings)
    .set({ status: 'cancelled' })
    .where(eq(amenityBookings.id, id))
    .returning();
  res.json({ booking: updated });
}
