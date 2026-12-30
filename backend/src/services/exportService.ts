import fs from 'fs';
import path from 'path';
import { desc, eq } from 'drizzle-orm';
import {
  db,
  units,
  maintenanceInvoices,
  visitorLogs,
  parkingSessions,
  parkingSlots,
  helpdeskTickets,
} from '../../../src/db';
import { env } from '../config/env';

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize CSV formula injection (CWE-1236)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function writeCsv(prefix: string, headers: string[], rows: unknown[][]) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${prefix}-${timestamp}.csv`;
  const filePath = path.join(env.exportDir, fileName);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  fs.writeFileSync(filePath, lines.join('\r\n'), 'utf8');
  return { fileName, filePath, rowCount: rows.length };
}

export async function exportBillingReport() {
  const rows = await db
    .select({
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      flatNumber: units.flatNumber,
      billingMonth: maintenanceInvoices.billingMonth,
      billingYear: maintenanceInvoices.billingYear,
      baseAmount: maintenanceInvoices.baseAmount,
      areaCharge: maintenanceInvoices.areaCharge,
      waterCharge: maintenanceInvoices.waterCharge,
      parkingCharge: maintenanceInvoices.parkingCharge,
      sinkingFund: maintenanceInvoices.sinkingFund,
      latePenalty: maintenanceInvoices.latePenalty,
      totalAmount: maintenanceInvoices.totalAmount,
      dueDate: maintenanceInvoices.dueDate,
      status: maintenanceInvoices.status,
    })
    .from(maintenanceInvoices)
    .innerJoin(units, eq(maintenanceInvoices.unitId, units.id))
    .orderBy(desc(maintenanceInvoices.generatedAt));

  return writeCsv(
    'maintenance-billing-report',
    [
      'Invoice #',
      'Flat',
      'Month',
      'Year',
      'Base',
      'Area Charge',
      'Water',
      'Parking',
      'Sinking Fund',
      'Late Penalty',
      'Total (INR)',
      'Due Date',
      'Status',
    ],
    rows.map((r) => [
      r.invoiceNumber,
      r.flatNumber,
      r.billingMonth,
      r.billingYear,
      r.baseAmount,
      r.areaCharge,
      r.waterCharge,
      r.parkingCharge,
      r.sinkingFund,
      r.latePenalty,
      r.totalAmount,
      r.dueDate,
      r.status,
    ])
  );
}

export async function exportGateLogReport() {
  const rows = await db
    .select({
      id: visitorLogs.id,
      visitorName: visitorLogs.visitorName,
      visitorPhone: visitorLogs.visitorPhone,
      flatNumber: units.flatNumber,
      purpose: visitorLogs.purpose,
      vehiclePlate: visitorLogs.vehiclePlate,
      entryTime: visitorLogs.entryTime,
      exitTime: visitorLogs.exitTime,
      status: visitorLogs.status,
      denialReason: visitorLogs.denialReason,
    })
    .from(visitorLogs)
    .innerJoin(units, eq(visitorLogs.unitId, units.id))
    .orderBy(desc(visitorLogs.entryTime));

  return writeCsv(
    'visitor-gate-log',
    [
      'Log ID',
      'Visitor Name',
      'Phone',
      'Flat',
      'Purpose',
      'Vehicle Plate',
      'Entry Time',
      'Exit Time',
      'Status',
      'Denial Reason',
    ],
    rows.map((r) => [
      r.id,
      r.visitorName,
      r.visitorPhone,
      r.flatNumber,
      r.purpose,
      r.vehiclePlate || '',
      r.entryTime.toISOString(),
      r.exitTime ? r.exitTime.toISOString() : '',
      r.status,
      r.denialReason || '',
    ])
  );
}

export async function exportParkingReport() {
  const rows = await db
    .select({
      ticketCode: parkingSessions.ticketCode,
      slotCode: parkingSlots.slotCode,
      zone: parkingSlots.zone,
      vehiclePlate: parkingSessions.vehiclePlate,
      vehicleType: parkingSessions.vehicleType,
      entryTime: parkingSessions.entryTime,
      exitTime: parkingSessions.exitTime,
      feeAmount: parkingSessions.feeAmount,
      paymentStatus: parkingSessions.paymentStatus,
      status: parkingSessions.status,
    })
    .from(parkingSessions)
    .innerJoin(parkingSlots, eq(parkingSessions.slotId, parkingSlots.id))
    .orderBy(desc(parkingSessions.entryTime));

  return writeCsv(
    'parking-sessions-report',
    [
      'Ticket Code',
      'Slot',
      'Zone',
      'Vehicle Plate',
      'Type',
      'Entry Time',
      'Exit Time',
      'Fee (INR)',
      'Payment Status',
      'Session Status',
    ],
    rows.map((r) => [
      r.ticketCode,
      r.slotCode,
      r.zone,
      r.vehiclePlate,
      r.vehicleType,
      r.entryTime.toISOString(),
      r.exitTime ? r.exitTime.toISOString() : '',
      r.feeAmount,
      r.paymentStatus,
      r.status,
    ])
  );
}

export async function exportHelpdeskReport() {
  const rows = await db
    .select({
      ticketNumber: helpdeskTickets.ticketNumber,
      flatNumber: units.flatNumber,
      category: helpdeskTickets.category,
      priority: helpdeskTickets.priority,
      title: helpdeskTickets.title,
      assignedTo: helpdeskTickets.assignedTo,
      status: helpdeskTickets.status,
      createdAt: helpdeskTickets.createdAt,
      resolvedAt: helpdeskTickets.resolvedAt,
    })
    .from(helpdeskTickets)
    .innerJoin(units, eq(helpdeskTickets.unitId, units.id))
    .orderBy(desc(helpdeskTickets.createdAt));

  return writeCsv(
    'helpdesk-sla-report',
    [
      'Ticket #',
      'Flat',
      'Category',
      'Priority',
      'Title',
      'Assigned To',
      'Status',
      'Created At',
      'Resolved At',
    ],
    rows.map((r) => [
      r.ticketNumber,
      r.flatNumber,
      r.category,
      r.priority,
      r.title,
      r.assignedTo || 'Unassigned',
      r.status,
      r.createdAt.toISOString(),
      r.resolvedAt ? r.resolvedAt.toISOString() : '',
    ])
  );
}

export function listExports() {
  if (!fs.existsSync(env.exportDir)) return [];
  return fs
    .readdirSync(env.exportDir)
    .filter((f) => f.endsWith('.csv'))
    .map((name) => {
      const stat = fs.statSync(path.join(env.exportDir, name));
      return { name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
