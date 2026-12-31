import {
  AnyRecord,
  createRecord,
  deleteRecord,
  listRecords,
  updateRecord,
} from './store';

/**
 * Stores additive enterprise module records inside the already-permitted
 * `documents` collection with distinct `category` tags (`sm_ext_*`) so we
 * never break existing firestore.rules or existing collections.
 */
export type ExtCategory =
  | 'sm_ext_role_assignment'
  | 'sm_ext_facility_asset'
  | 'sm_ext_work_order'
  | 'sm_ext_broadcast'
  | 'sm_ext_resident_ext'
  | 'sm_ext_access_pass'
  | 'sm_ext_member_invite';

export async function listExtRecords<T extends AnyRecord = AnyRecord>(
  category: ExtCategory
): Promise<T[]> {
  const all = await listRecords('documents', 200);
  return all.filter((d) => d.category === category) as T[];
}

export async function createExtRecord<T extends AnyRecord = AnyRecord>(
  category: ExtCategory,
  title: string,
  payload: Record<string, unknown>
): Promise<T> {
  return createRecord<T>('documents', {
    ...payload,
    category,
    title,
    visibility: 'admin',
    fileName: `${category}.json`,
    fileUrl: `#${category}`,
  });
}

export async function updateExtRecord<T extends AnyRecord = AnyRecord>(
  id: number,
  patch: Record<string, unknown>
): Promise<T> {
  return updateRecord<T>('documents', id, patch);
}

export async function deleteExtRecord(id: number): Promise<void> {
  return deleteRecord('documents', id);
}
