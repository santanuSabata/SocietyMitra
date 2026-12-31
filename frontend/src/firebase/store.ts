import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db } from './config';
import { handleFirestoreError, OperationType } from './errors';

export type WorkspaceCollection =
  | 'towers'
  | 'units'
  | 'residents'
  | 'vehicles'
  | 'dailyStaff'
  | 'staffAttendance'
  | 'parkingSlots'
  | 'parkingSessions'
  | 'visitorInvites'
  | 'visitorLogs'
  | 'gateEvents'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'tickets'
  | 'amenities'
  | 'amenityBookings'
  | 'notices'
  | 'communityPosts'
  | 'polls'
  | 'documents'
  | 'meetings'
  | 'vendors'
  | 'vendorBills'
  | 'vendorPayments'
  | 'blacklist'
  | 'auditLogs'
  | 'chartOfAccounts'
  | 'journalEntries'
  | 'saasPlans'
  | 'saasTenants'
  | 'saasPayments'
  | 'paymentSettings'
  | 'emailLogs';

export type RoleType = 'super_admin' | 'admin' | 'resident' | 'gatekeeper';

export interface StoredUserProfile {
  uid: string;
  email: string;
  name: string;
  phone: string;
  role: RoleType;
  activeViewRole: RoleType;
  unitId: number | null;
  flatNumber: string | null;
  avatarUrl: string | null;
}

export type AnyRecord = { id: number } & Record<string, any>;

const BOOTSTRAP_ADMIN_EMAIL = 'sabatasantanu@gmail.com';
export const DEFAULT_SOCIETY_NAME = 'Greenfield Heights CHS';

function getUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in with Google to access your society database.');
  return uid;
}

export function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  return new Date().toISOString();
}

const inflightInit = new Map<
  string,
  Promise<{ profile: StoredUserProfile; seeded: boolean; societyName: string }>
>();

async function ensureWorkspaceAndProfileInner(fbUser: FirebaseUser): Promise<{
  profile: StoredUserProfile;
  seeded: boolean;
  societyName: string;
}> {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const wsPath = `workspaces/${uid}`;
  const userRef = doc(db, 'users', uid);
  const wsRef = doc(db, 'workspaces', uid);

  let userExists = false;
  let existingUserData: Record<string, any> | null = null;
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      userExists = true;
      existingUserData = userSnap.data();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let profile: StoredUserProfile;
  if (userExists && existingUserData) {
    const d = existingUserData;
    profile = {
      uid,
      email: String(d.email || fbUser.email || ''),
      name: String(d.name || fbUser.displayName || 'Society User'),
      phone: String(d.phone || fbUser.phoneNumber || ''),
      role: (d.role as RoleType) || 'resident',
      activeViewRole: (d.activeViewRole as RoleType) || (d.role as RoleType) || 'admin',
      unitId: typeof d.unitId === 'number' ? d.unitId : 2,
      flatNumber: typeof d.flatNumber === 'string' ? d.flatNumber : 'A-102',
      avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : fbUser.photoURL || null,
    };
  } else {
    const isBootstrapAdmin =
      fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    const baseRole: RoleType = isBootstrapAdmin ? 'super_admin' : 'resident';
    const defaultViewRole: RoleType = 'admin';
    const cleanAvatar = fbUser.photoURL ? fbUser.photoURL.slice(0, 1024) : null;
    const newProfile = {
      uid,
      email: (fbUser.email || `${uid}@societymitra.local`).slice(0, 160),
      name: (fbUser.displayName || 'Society Member').slice(0, 120),
      phone: (fbUser.phoneNumber || '+91 98000 00000').slice(0, 32),
      role: baseRole,
      activeViewRole: defaultViewRole,
      unitId: 2,
      flatNumber: 'A-102',
      avatarUrl: cleanAvatar,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, newProfile);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
    profile = {
      uid,
      email: newProfile.email,
      name: newProfile.name,
      phone: newProfile.phone,
      role: baseRole,
      activeViewRole: defaultViewRole,
      unitId: 2,
      flatNumber: 'A-102',
      avatarUrl: cleanAvatar,
    };
  }

  let wsExists = false;
  let existingWsData: Record<string, any> | null = null;
  try {
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      wsExists = true;
      existingWsData = wsSnap.data();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }

  let seeded = false;
  let societyName = DEFAULT_SOCIETY_NAME;
  if (wsExists && existingWsData) {
    seeded = Boolean(existingWsData.seeded);
    societyName = String(existingWsData.societyName || DEFAULT_SOCIETY_NAME);
  } else {
    try {
      await setDoc(wsRef, {
        ownerId: uid,
        societyName: DEFAULT_SOCIETY_NAME,
        seeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, wsPath);
    }
  }

  return { profile, seeded, societyName };
}

export async function ensureWorkspaceAndProfile(fbUser: FirebaseUser): Promise<{
  profile: StoredUserProfile;
  seeded: boolean;
  societyName: string;
}> {
  const uid = fbUser.uid;
  const active = inflightInit.get(uid);
  if (active) return active;
  const promise = ensureWorkspaceAndProfileInner(fbUser).finally(() => {
    inflightInit.delete(uid);
  });
  inflightInit.set(uid, promise);
  return promise;
}

export async function updateUserProfileDoc(updates: {
  name?: string;
  phone?: string;
  activeViewRole?: RoleType;
  avatarUrl?: string | null;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Please sign in with Google to update your profile.');
  await ensureWorkspaceAndProfile(fbUser);
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) clean.name = updates.name.slice(0, 120);
    if (updates.phone !== undefined) clean.phone = updates.phone.slice(0, 32);
    if (updates.activeViewRole !== undefined) clean.activeViewRole = updates.activeViewRole;
    if (updates.avatarUrl !== undefined) {
      clean.avatarUrl = updates.avatarUrl ? updates.avatarUrl.slice(0, 1024) : null;
    }
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function getWorkspaceMeta(): Promise<{ seeded: boolean; societyName: string }> {
  const uid = getUid();
  const wsPath = `workspaces/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', uid));
    if (!snap.exists()) return { seeded: false, societyName: DEFAULT_SOCIETY_NAME };
    const d = snap.data();
    return {
      seeded: Boolean(d.seeded),
      societyName: String(d.societyName || DEFAULT_SOCIETY_NAME),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }
}

export async function markWorkspaceSeeded(societyName = DEFAULT_SOCIETY_NAME) {
  const uid = getUid();
  const wsPath = `workspaces/${uid}`;
  try {
    await updateDoc(doc(db, 'workspaces', uid), {
      societyName: societyName.slice(0, 140),
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, wsPath);
  }
}

export async function listRecords<T extends AnyRecord = AnyRecord>(
  colName: WorkspaceCollection,
  maxItems = 200
): Promise<T[]> {
  const uid = getUid();
  const path = `workspaces/${uid}/${colName}`;
  try {
    const q = query(
      collection(db, 'workspaces', uid, colName),
      where('ownerId', '==', uid),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => {
      const data = d.data();
      const payload = (data.payload || {}) as Record<string, unknown>;
      return {
        ...payload,
        id: Number(data.numId),
        createdAt: payload.createdAt || tsToIso(data.createdAt),
        updatedAt: payload.updatedAt || tsToIso(data.updatedAt),
      } as unknown as T;
    });
    return rows.sort((a, b) => b.id - a.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getRecord<T extends AnyRecord = AnyRecord>(
  colName: WorkspaceCollection,
  numId: number
): Promise<T | null> {
  const uid = getUid();
  const path = `workspaces/${uid}/${colName}/${numId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', uid, colName, String(numId)));
    if (!snap.exists()) return null;
    const data = snap.data();
    const payload = (data.payload || {}) as Record<string, unknown>;
    return {
      ...payload,
      id: Number(data.numId),
      createdAt: payload.createdAt || tsToIso(data.createdAt),
      updatedAt: payload.updatedAt || tsToIso(data.updatedAt),
    } as unknown as T;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

function sanitizePayload(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'id' || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export async function nextRecordId(colName: WorkspaceCollection): Promise<number> {
  const rows = await listRecords(colName, 200);
  let maxId = 0;
  for (const r of rows) {
    if (r.id > maxId) maxId = r.id;
  }
  return maxId + 1;
}

export async function createRecord<T extends AnyRecord = AnyRecord>(
  colName: WorkspaceCollection,
  payload: Record<string, unknown>,
  explicitId?: number
): Promise<T> {
  const uid = getUid();
  const numId = explicitId ?? (await nextRecordId(colName));
  const path = `workspaces/${uid}/${colName}/${numId}`;
  const nowIso = new Date().toISOString();
  const cleanPayload = sanitizePayload({
    ...payload,
    createdAt: payload.createdAt || nowIso,
    updatedAt: nowIso,
  });
  try {
    await setDoc(doc(db, 'workspaces', uid, colName, String(numId)), {
      ownerId: uid,
      numId,
      payload: cleanPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...cleanPayload, id: numId } as T;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateRecord<T extends AnyRecord = AnyRecord>(
  colName: WorkspaceCollection,
  numId: number,
  patch: Record<string, unknown>
): Promise<T> {
  const uid = getUid();
  const path = `workspaces/${uid}/${colName}/${numId}`;
  try {
    const existing = await getRecord<T>(colName, numId);
    if (!existing) throw new Error(`Record ${colName}/${numId} not found`);
    const merged = sanitizePayload({
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(doc(db, 'workspaces', uid, colName, String(numId)), {
      payload: merged,
      updatedAt: serverTimestamp(),
    });
    return { ...merged, id: numId } as T;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRecord(colName: WorkspaceCollection, numId: number): Promise<void> {
  const uid = getUid();
  const path = `workspaces/${uid}/${colName}/${numId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, colName, String(numId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function batchSeedRecords(
  items: { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[]
): Promise<void> {
  const uid = getUid();
  const chunkSize = 40;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of slice) {
      const ref = doc(db, 'workspaces', uid, item.col, String(item.id));
      const nowIso = new Date().toISOString();
      batch.set(ref, {
        ownerId: uid,
        numId: item.id,
        payload: sanitizePayload({
          ...item.payload,
          createdAt: item.payload.createdAt || nowIso,
          updatedAt: nowIso,
        }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}`);
    }
  }
}

export async function upsertSeedRecords(
  items: { col: WorkspaceCollection; id: number; payload: Record<string, unknown> }[]
): Promise<void> {
  const uid = getUid();
  const uniqueCols = Array.from(new Set(items.map((i) => i.col)));
  const existingMap = new Map<WorkspaceCollection, Set<number>>();
  await Promise.all(
    uniqueCols.map(async (col) => {
      const rows = await listRecords(col, 200);
      existingMap.set(col, new Set(rows.map((r) => r.id)));
    })
  );

  const chunkSize = 40;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of slice) {
      const ref = doc(db, 'workspaces', uid, item.col, String(item.id));
      const nowIso = new Date().toISOString();
      const cleanPayload = sanitizePayload({
        ...item.payload,
        createdAt: item.payload.createdAt || nowIso,
        updatedAt: nowIso,
      });
      if (existingMap.get(item.col)?.has(item.id)) {
        batch.update(ref, {
          payload: cleanPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          ownerId: uid,
          numId: item.id,
          payload: cleanPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}`);
    }
  }
}

