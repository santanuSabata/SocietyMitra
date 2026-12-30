import { Response } from 'express';
import { count, desc, eq, ne, sql } from 'drizzle-orm';
import {
  db,
  units,
  residents,
  vehicles,
  visitorLogs,
  staffAttendance,
  parkingSlots,
  parkingSessions,
  maintenanceInvoices,
  payments,
  societyExpenses,
  helpdeskTickets,
  notices,
  gateEvents,
} from '../../../src/db';
import { AuthRequest } from '../middleware/auth';
import { env } from '../config/env';

export async function getDashboardOverview(req: AuthRequest, res: Response) {
  const [
    [unitTotal],
    [occupiedTotal],
    [residentTotal],
    [vehicleTotal],
    [visitorsInside],
    [staffInside],
    [openTickets],
    [overstaySessions],
    slotBreakdown,
    invoiceSummary,
    [expenseTotal],
    [collectedTotal],
    recentNotices,
    recentEvents,
  ] = await Promise.all([
    db.select({ value: count() }).from(units),
    db
      .select({ value: count() })
      .from(units)
      .where(ne(units.occupancyStatus, 'vacant')),
    db.select({ value: count() }).from(residents),
    db.select({ value: count() }).from(vehicles),
    db.select({ value: count() }).from(visitorLogs).where(eq(visitorLogs.status, 'inside')),
    db.select({ value: count() }).from(staffAttendance).where(eq(staffAttendance.status, 'inside')),
    db
      .select({ value: count() })
      .from(helpdeskTickets)
      .where(sql`${helpdeskTickets.status} IN ('open', 'in_progress')`),
    db.select({ value: count() }).from(parkingSessions).where(eq(parkingSessions.status, 'overstay')),
    db
      .select({
        status: parkingSlots.status,
        value: count(),
      })
      .from(parkingSlots)
      .groupBy(parkingSlots.status),
    db
      .select({
        status: maintenanceInvoices.status,
        count: count(),
        total: sql<string>`COALESCE(SUM(${maintenanceInvoices.totalAmount}), 0)`,
      })
      .from(maintenanceInvoices)
      .groupBy(maintenanceInvoices.status),
    db
      .select({ total: sql<string>`COALESCE(SUM(${societyExpenses.amount}), 0)` })
      .from(societyExpenses),
    db
      .select({ total: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
      .from(payments),
    db.select().from(notices).orderBy(desc(notices.isPinned), desc(notices.createdAt)).limit(4),
    db.select().from(gateEvents).orderBy(desc(gateEvents.createdAt)).limit(6),
  ]);

  let pendingAmount = 0;
  let overdueAmount = 0;
  let paidCount = 0;
  let totalInvoices = 0;
  for (const row of invoiceSummary) {
    totalInvoices += row.count;
    if (row.status === 'pending' || row.status === 'partial') pendingAmount += Number(row.total);
    if (row.status === 'overdue') overdueAmount += Number(row.total);
    if (row.status === 'paid') paidCount += row.count;
  }

  let totalSlots = 0;
  let occupiedSlots = 0;
  let availableSlots = 0;
  for (const s of slotBreakdown) {
    totalSlots += s.value;
    if (s.status === 'occupied') occupiedSlots += s.value;
    if (s.status === 'available') availableSlots += s.value;
  }

  const response: Record<string, unknown> = {
    societyName: env.societyName,
    kpis: {
      totalUnits: unitTotal.value,
      occupiedUnits: occupiedTotal.value,
      totalResidents: residentTotal.value,
      totalVehicles: vehicleTotal.value,
      visitorsInside: visitorsInside.value,
      staffInside: staffInside.value,
      openTickets: openTickets.value,
      overstayAlerts: overstaySessions.value,
      totalParkingSlots: totalSlots,
      occupiedParkingSlots: occupiedSlots,
      availableParkingSlots: availableSlots,
      totalCollected: Number(collectedTotal.total),
      totalExpenses: Number(expenseTotal.total),
      netBalance: Number(collectedTotal.total) - Number(expenseTotal.total),
      pendingDues: pendingAmount + overdueAmount,
      overdueDues: overdueAmount,
      collectionRate: totalInvoices > 0 ? Math.round((paidCount / totalInvoices) * 100) : 0,
    },
    recentNotices,
    recentEvents,
  };

  if (req.user?.unitId) {
    const [myUnit] = await db.select().from(units).where(eq(units.id, req.user.unitId));
    const myPending = await db
      .select({ total: sql<string>`COALESCE(SUM(${maintenanceInvoices.totalAmount}), 0)` })
      .from(maintenanceInvoices)
      .where(
        sql`${maintenanceInvoices.unitId} = ${req.user.unitId} AND ${maintenanceInvoices.status} IN ('pending', 'overdue', 'partial')`
      );
    const [myTickets] = await db
      .select({ value: count() })
      .from(helpdeskTickets)
      .where(
        sql`${helpdeskTickets.unitId} = ${req.user.unitId} AND ${helpdeskTickets.status} IN ('open', 'in_progress')`
      );
    const [myVehicles] = await db
      .select({ value: count() })
      .from(vehicles)
      .where(eq(vehicles.unitId, req.user.unitId));

    response.myFlat = {
      unit: myUnit,
      pendingDues: Number(myPending[0]?.total || 0),
      openTickets: myTickets.value,
      vehicleCount: myVehicles.value,
    };
  }

  res.json(response);
}
