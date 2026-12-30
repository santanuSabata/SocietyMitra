import { and, eq, lt, ne } from 'drizzle-orm';
import { db, parkingSessions, parkingSlots, gateEvents } from '../../../src/db';
import { env } from '../config/env';

/**
 * Checks active parking sessions in visitor/EV zones and marks overstays + calculates accrued fees.
 */
export async function runParkingOverstayCheck() {
  const now = new Date();
  const activeSessions = await db
    .select({
      session: parkingSessions,
      slot: parkingSlots,
    })
    .from(parkingSessions)
    .innerJoin(parkingSlots, eq(parkingSessions.slotId, parkingSlots.id))
    .where(ne(parkingSessions.status, 'closed'));

  let flaggedCount = 0;

  for (const { session, slot } of activeSessions) {
    const minutesParked = Math.floor((now.getTime() - session.entryTime.getTime()) / 60000);
    const freeMinutes = slot.freeWindowMinutes || env.freeVisitorParkingMinutes;
    const ratePerHour = Number(slot.hourlyRate) || env.visitorOvertimeRatePerHour;

    if (minutesParked > freeMinutes) {
      const billableHours = Math.ceil((minutesParked - freeMinutes) / 60);
      const fee = slot.zone === 'A' ? 0 : Number((billableHours * ratePerHour).toFixed(2));
      const isOverstay = slot.zone === 'V' && minutesParked > freeMinutes;

      const nextStatus = isOverstay ? 'overstay' : session.status;
      if (nextStatus === 'overstay' && session.status !== 'overstay') {
        flaggedCount += 1;
        await db.insert(gateEvents).values({
          gateName: 'Main Exit',
          action: 'alert',
          referenceType: 'parking_session',
          referenceId: session.id,
          summary: `Overstay alert: ${session.vehiclePlate} at ${slot.slotCode} (${minutesParked} mins)`,
        });
      }

      await db
        .update(parkingSessions)
        .set({
          status: nextStatus,
          feeAmount: fee.toFixed(2),
          paymentStatus: fee > 0 ? 'pending' : 'free',
        })
        .where(
          and(eq(parkingSessions.id, session.id), ne(parkingSessions.status, 'closed'))
        );
    }
  }

  return { checked: activeSessions.length, newlyFlagged: flaggedCount };
}

/**
 * Expire visitor invites whose validUntil timestamp has passed.
 */
export async function expireStaleInvites() {
  const { visitorInvites } = await import('../../../src/db');
  const now = new Date();
  const expired = await db
    .update(visitorInvites)
    .set({ status: 'expired' })
    .where(and(eq(visitorInvites.status, 'active'), lt(visitorInvites.validUntil, now)))
    .returning({ id: visitorInvites.id });
  return { expiredCount: expired.length };
}
