import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  db,
  towers,
  units,
  users,
  residents,
  vehicles,
  dailyStaff,
  staffAttendance,
  parkingSlots,
  parkingSessions,
  visitorInvites,
  visitorLogs,
  gateEvents,
  maintenanceInvoices,
  payments,
  societyExpenses,
  helpdeskTickets,
  ticketComments,
  amenities,
  amenityBookings,
  notices,
  communityPosts,
  polls,
  pollVotes,
} from '../../../src/db';
import { env } from '../config/env';

const execFileAsync = promisify(execFile);

export async function createDatabaseBackup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonFileName = `societymitra-snapshot-${stamp}.json`;
  const jsonFilePath = path.join(env.backupDir, jsonFileName);

  const [
    towersRows,
    unitsRows,
    usersRows,
    residentsRows,
    vehiclesRows,
    staffRows,
    attendanceRows,
    slotsRows,
    sessionsRows,
    invitesRows,
    visitorLogsRows,
    gateEventsRows,
    invoicesRows,
    paymentsRows,
    expensesRows,
    ticketsRows,
    commentsRows,
    amenitiesRows,
    bookingsRows,
    noticesRows,
    postsRows,
    pollsRows,
    pollVotesRows,
  ] = await Promise.all([
    db.select().from(towers),
    db.select().from(units),
    db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        phone: users.phone,
        role: users.role,
        unitId: users.unitId,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users),
    db.select().from(residents),
    db.select().from(vehicles),
    db.select().from(dailyStaff),
    db.select().from(staffAttendance),
    db.select().from(parkingSlots),
    db.select().from(parkingSessions),
    db.select().from(visitorInvites),
    db.select().from(visitorLogs),
    db.select().from(gateEvents),
    db.select().from(maintenanceInvoices),
    db.select().from(payments),
    db.select().from(societyExpenses),
    db.select().from(helpdeskTickets),
    db.select().from(ticketComments),
    db.select().from(amenities),
    db.select().from(amenityBookings),
    db.select().from(notices),
    db.select().from(communityPosts),
    db.select().from(polls),
    db.select().from(pollVotes),
  ]);

  const snapshot = {
    meta: {
      app: 'SocietyMitra',
      society: env.societyName,
      createdAt: new Date().toISOString(),
      version: '1.0.0',
    },
    tables: {
      towers: towersRows,
      units: unitsRows,
      users: usersRows,
      residents: residentsRows,
      vehicles: vehiclesRows,
      daily_staff: staffRows,
      staff_attendance: attendanceRows,
      parking_slots: slotsRows,
      parking_sessions: sessionsRows,
      visitor_invites: invitesRows,
      visitor_logs: visitorLogsRows,
      gate_events: gateEventsRows,
      maintenance_invoices: invoicesRows,
      payments: paymentsRows,
      society_expenses: expensesRows,
      helpdesk_tickets: ticketsRows,
      ticket_comments: commentsRows,
      amenities: amenitiesRows,
      amenity_bookings: bookingsRows,
      notices: noticesRows,
      community_posts: postsRows,
      polls: pollsRows,
      poll_votes: pollVotesRows,
    },
  };

  fs.writeFileSync(jsonFilePath, JSON.stringify(snapshot, null, 2), 'utf8');

  let sqlFileName: string | null = null;
  let pgDumpNote: string | null = null;
  try {
    const candidateSql = `societymitra-pgdump-${stamp}.sql`;
    const sqlPath = path.join(env.backupDir, candidateSql);
    await execFileAsync('pg_dump', ['--no-owner', '--no-privileges', env.databaseUrl, '-f', sqlPath]);
    sqlFileName = candidateSql;
  } catch (err) {
    pgDumpNote = `JSON snapshot saved. pg_dump skipped (${(err as Error).message.split('\n')[0]})`;
  }

  return {
    jsonFileName,
    sqlFileName,
    note: pgDumpNote || 'Both JSON snapshot and PostgreSQL SQL dump generated successfully.',
    createdAt: snapshot.meta.createdAt,
  };
}

export function listBackups() {
  if (!fs.existsSync(env.backupDir)) return [];
  return fs
    .readdirSync(env.backupDir)
    .filter((f) => f.endsWith('.json') || f.endsWith('.sql') || f.endsWith('.dump'))
    .map((name) => {
      const stat = fs.statSync(path.join(env.backupDir, name));
      return { name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
