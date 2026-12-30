import { Request, Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db, notices, communityPosts, polls, pollVotes, users, units } from '../../../src/db';
import {
  createNoticeSchema,
  createCommunityPostSchema,
  createPollSchema,
} from '../../../src/types';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

// ---- Notices ----
export async function listNotices(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: notices.id,
      title: notices.title,
      body: notices.body,
      category: notices.category,
      priority: notices.priority,
      isPinned: notices.isPinned,
      attachmentUrl: notices.attachmentUrl,
      createdByName: users.name,
      expiresAt: notices.expiresAt,
      createdAt: notices.createdAt,
    })
    .from(notices)
    .innerJoin(users, eq(notices.createdByUserId, users.id))
    .orderBy(desc(notices.isPinned), desc(notices.createdAt));

  res.json({ notices: rows });
}

export async function createNotice(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createNoticeSchema.parse({
    ...req.body,
    isPinned: req.body?.isPinned === 'true' || req.body?.isPinned === true,
  });
  const attachmentUrl = req.file ? `/uploads/${req.file.filename}` : null;

  const [created] = await db
    .insert(notices)
    .values({
      title: parsed.title,
      body: parsed.body,
      category: parsed.category,
      priority: parsed.priority,
      isPinned: parsed.isPinned,
      attachmentUrl,
      createdByUserId: req.user.id,
      expiresAt: parsed.expiresAt || null,
    })
    .returning();
  res.status(201).json({ notice: created });
}

export async function deleteNotice(req: Request, res: Response) {
  const id = Number(req.params.id);
  await db.delete(notices).where(eq(notices.id, id));
  res.json({ deleted: true });
}

// ---- Community Feed ----
export async function listCommunityPosts(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: communityPosts.id,
      postType: communityPosts.postType,
      title: communityPosts.title,
      content: communityPosts.content,
      likesCount: communityPosts.likesCount,
      authorName: users.name,
      authorRole: users.role,
      flatNumber: units.flatNumber,
      createdAt: communityPosts.createdAt,
    })
    .from(communityPosts)
    .innerJoin(users, eq(communityPosts.authorUserId, users.id))
    .leftJoin(units, eq(communityPosts.unitId, units.id))
    .orderBy(desc(communityPosts.createdAt));

  res.json({ posts: rows });
}

export async function createCommunityPost(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createCommunityPostSchema.parse(req.body);
  const [created] = await db
    .insert(communityPosts)
    .values({
      unitId: req.user.unitId ?? null,
      authorUserId: req.user.id,
      postType: parsed.postType,
      title: parsed.title,
      content: parsed.content,
    })
    .returning();
  res.status(201).json({ post: created });
}

export async function likeCommunityPost(req: Request, res: Response) {
  const id = Number(req.params.id);
  const [updated] = await db
    .update(communityPosts)
    .set({ likesCount: sql`${communityPosts.likesCount} + 1` })
    .where(eq(communityPosts.id, id))
    .returning();
  if (!updated) throw new HttpError(404, 'Post not found');
  res.json({ post: updated });
}

// ---- Polls ----
export async function listPolls(req: AuthRequest, res: Response) {
  const allPolls = await db.select().from(polls).orderBy(desc(polls.createdAt));
  const allVotes = await db.select().from(pollVotes);

  const enriched = allPolls.map((poll) => {
    const votesForPoll = allVotes.filter((v) => v.pollId === poll.id);
    const totalVotes = votesForPoll.length;
    const myVote = req.user
      ? votesForPoll.find((v) => v.userId === req.user!.id)?.optionIndex ?? null
      : null;

    const options = (poll.optionsJson || []).map((label, idx) => {
      const count = votesForPoll.filter((v) => v.optionIndex === idx).length;
      return {
        index: idx,
        label,
        votes: count,
        percentage: totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0,
      };
    });

    return {
      id: poll.id,
      question: poll.question,
      description: poll.description,
      isActive: poll.isActive,
      expiresAt: poll.expiresAt,
      createdAt: poll.createdAt,
      totalVotes,
      myVote,
      options,
    };
  });

  res.json({ polls: enriched });
}

export async function createPoll(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = createPollSchema.parse(req.body);
  const [created] = await db
    .insert(polls)
    .values({
      question: parsed.question,
      description: parsed.description || null,
      optionsJson: parsed.options,
      createdByUserId: req.user.id,
      expiresAt: parsed.expiresAt || null,
      isActive: true,
    })
    .returning();
  res.status(201).json({ poll: created });
}

export async function votePoll(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const pollId = Number(req.params.id);
  const optionIndex = Number(req.body?.optionIndex);

  const [poll] = await db.select().from(polls).where(eq(polls.id, pollId));
  if (!poll || !poll.isActive) throw new HttpError(404, 'Poll not found or closed');
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.optionsJson.length) {
    throw new HttpError(400, 'Invalid poll option');
  }

  const existing = await db
    .select()
    .from(pollVotes)
    .where(sql`${pollVotes.pollId} = ${pollId} AND ${pollVotes.userId} = ${req.user.id}`);

  if (existing.length > 0) {
    await db
      .update(pollVotes)
      .set({ optionIndex })
      .where(eq(pollVotes.id, existing[0].id));
  } else {
    await db.insert(pollVotes).values({
      pollId,
      userId: req.user.id,
      optionIndex,
    });
  }

  res.json({ voted: true, optionIndex });
}
