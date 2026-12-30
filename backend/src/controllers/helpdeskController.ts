import { Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import { db, helpdeskTickets, ticketComments, units, users } from '../../../src/db';
import { createTicketSchema, updateTicketSchema } from '../../../src/types';
import { generateTicketCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

export async function listTickets(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: helpdeskTickets.id,
      ticketNumber: helpdeskTickets.ticketNumber,
      unitId: helpdeskTickets.unitId,
      flatNumber: units.flatNumber,
      createdByName: users.name,
      category: helpdeskTickets.category,
      priority: helpdeskTickets.priority,
      title: helpdeskTickets.title,
      description: helpdeskTickets.description,
      photoUrl: helpdeskTickets.photoUrl,
      assignedTo: helpdeskTickets.assignedTo,
      status: helpdeskTickets.status,
      resolvedAt: helpdeskTickets.resolvedAt,
      createdAt: helpdeskTickets.createdAt,
      updatedAt: helpdeskTickets.updatedAt,
    })
    .from(helpdeskTickets)
    .innerJoin(units, eq(helpdeskTickets.unitId, units.id))
    .innerJoin(users, eq(helpdeskTickets.createdByUserId, users.id));

  const rows =
    req.user?.role === 'resident' && req.user.unitId
      ? await baseQuery
          .where(eq(helpdeskTickets.unitId, req.user.unitId))
          .orderBy(desc(helpdeskTickets.createdAt))
      : await baseQuery.orderBy(desc(helpdeskTickets.createdAt));

  res.json({ tickets: rows });
}

export async function getTicketDetail(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [ticket] = await db
    .select({
      id: helpdeskTickets.id,
      ticketNumber: helpdeskTickets.ticketNumber,
      unitId: helpdeskTickets.unitId,
      flatNumber: units.flatNumber,
      createdByName: users.name,
      category: helpdeskTickets.category,
      priority: helpdeskTickets.priority,
      title: helpdeskTickets.title,
      description: helpdeskTickets.description,
      photoUrl: helpdeskTickets.photoUrl,
      assignedTo: helpdeskTickets.assignedTo,
      status: helpdeskTickets.status,
      resolvedAt: helpdeskTickets.resolvedAt,
      createdAt: helpdeskTickets.createdAt,
    })
    .from(helpdeskTickets)
    .innerJoin(units, eq(helpdeskTickets.unitId, units.id))
    .innerJoin(users, eq(helpdeskTickets.createdByUserId, users.id))
    .where(eq(helpdeskTickets.id, id));

  if (!ticket) throw new HttpError(404, 'Ticket not found');
  const comments = await db
    .select({
      id: ticketComments.id,
      comment: ticketComments.comment,
      isInternal: ticketComments.isInternal,
      createdAt: ticketComments.createdAt,
      authorName: users.name,
      authorRole: users.role,
    })
    .from(ticketComments)
    .innerJoin(users, eq(ticketComments.userId, users.id))
    .where(eq(ticketComments.ticketId, id))
    .orderBy(asc(ticketComments.createdAt));

  res.json({ ticket, comments });
}

export async function createTicket(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createTicketSchema.parse(req.body);
  const unitId =
    req.user.role === 'resident' ? req.user.unitId : parsed.unitId ?? req.user.unitId;
  if (!unitId) throw new HttpError(400, 'Please select a flat/unit for this complaint.');

  const ticketNumber = generateTicketCode('TKT');
  const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;

  const [created] = await db
    .insert(helpdeskTickets)
    .values({
      ticketNumber,
      unitId,
      createdByUserId: req.user.id,
      category: parsed.category,
      priority: parsed.priority,
      title: parsed.title,
      description: parsed.description,
      photoUrl,
      status: 'open',
    })
    .returning();

  res.status(201).json({ ticket: created });
}

export async function updateTicket(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const parsed = updateTicketSchema.parse(req.body);
  const updates: Record<string, unknown> = {
    ...parsed,
    updatedAt: new Date(),
  };
  if (parsed.status === 'resolved' || parsed.status === 'closed') {
    updates.resolvedAt = new Date();
  }
  const [updated] = await db
    .update(helpdeskTickets)
    .set(updates)
    .where(eq(helpdeskTickets.id, id))
    .returning();
  if (!updated) throw new HttpError(404, 'Ticket not found');
  res.json({ ticket: updated });
}

export async function addTicketComment(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const ticketId = Number(req.params.id);
  const commentText = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
  if (!commentText) throw new HttpError(400, 'Comment text is required.');

  const [created] = await db
    .insert(ticketComments)
    .values({
      ticketId,
      userId: req.user.id,
      comment: commentText,
      isInternal: Boolean(req.body?.isInternal && req.user.role === 'admin'),
    })
    .returning();

  res.status(201).json({ comment: created });
}
