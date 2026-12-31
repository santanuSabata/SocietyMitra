export type EnterpriseRole =
  | 'super_admin'
  | 'admin'
  | 'secretary'
  | 'treasurer'
  | 'security_guard'
  | 'facility_manager'
  | 'resident'
  | 'vendor';

export type PermissionAction = 'view' | 'create' | 'edit' | 'approve' | 'delete';

export interface RoleDefinition {
  role: EnterpriseRole;
  label: string;
  shortLabel: string;
  scope: 'platform' | 'society' | 'unit' | 'vendor';
  description: string;
  permissions: Record<string, PermissionAction[]>;
}

export const ENTERPRISE_MODULES = [
  'societies',
  'subscriptions',
  'buildings_flats',
  'residents_kyc',
  'billing',
  'accounting',
  'complaints',
  'visitors_security',
  'facility_assets',
  'amenities',
  'notices_comms',
  'documents',
  'meetings',
  'vendors_work',
  'reports',
  'audit_logs',
] as const;

export type EnterpriseModule = (typeof ENTERPRISE_MODULES)[number];

export const MODULE_DISPLAY_NAMES: Record<EnterpriseModule, string> = {
  societies: 'Societies & Tenants',
  subscriptions: 'SaaS Plans & Payments',
  buildings_flats: 'Buildings & Flats',
  residents_kyc: 'Residents, Family & KYC',
  billing: 'Maintenance Billing',
  accounting: 'Double-Entry Accounting',
  complaints: 'Complaints & Helpdesk',
  visitors_security: 'Visitors & Security',
  facility_assets: 'Assets & Housekeeping',
  amenities: 'Amenities Booking',
  notices_comms: 'Notices & Broadcasts',
  documents: 'Documents & Records',
  meetings: 'Meetings & AGM',
  vendors_work: 'Vendors & Work Orders',
  reports: 'Reports & Analytics',
  audit_logs: 'Audit Logs',
};

export const ROLE_HIERARCHY: RoleDefinition[] = [
  {
    role: 'super_admin',
    label: 'Super Admin (SaaS Owner)',
    shortLabel: 'Super Admin',
    scope: 'platform',
    description: 'Manage all societies, subscriptions, platform revenue, feature access, and global audit logs.',
    permissions: {
      societies: ['view', 'create', 'edit', 'approve', 'delete'],
      subscriptions: ['view', 'create', 'edit', 'approve', 'delete'],
      reports: ['view'],
      audit_logs: ['view'],
      complaints: ['view', 'edit'],
    },
  },
  {
    role: 'admin',
    label: 'Society Admin / RWA President',
    shortLabel: 'RWA Admin',
    scope: 'society',
    description: 'Complete society management across buildings, billing, residents, staff, complaints, and expenses.',
    permissions: {
      buildings_flats: ['view', 'create', 'edit', 'delete'],
      residents_kyc: ['view', 'create', 'edit', 'approve', 'delete'],
      billing: ['view', 'create', 'edit', 'approve', 'delete'],
      accounting: ['view', 'create', 'edit', 'approve'],
      complaints: ['view', 'create', 'edit', 'approve'],
      visitors_security: ['view', 'create', 'edit', 'approve'],
      facility_assets: ['view', 'create', 'edit', 'approve'],
      amenities: ['view', 'create', 'edit', 'approve', 'delete'],
      notices_comms: ['view', 'create', 'edit', 'approve', 'delete'],
      documents: ['view', 'create', 'edit', 'delete'],
      meetings: ['view', 'create', 'edit', 'delete'],
      vendors_work: ['view', 'create', 'edit', 'approve'],
      reports: ['view'],
      audit_logs: ['view'],
    },
  },
  {
    role: 'secretary',
    label: 'Society Secretary',
    shortLabel: 'Secretary',
    scope: 'society',
    description: 'Manage residents, communications, meetings, complaints, notices, and official society records.',
    permissions: {
      residents_kyc: ['view', 'create', 'edit', 'approve'],
      complaints: ['view', 'edit', 'approve'],
      notices_comms: ['view', 'create', 'edit', 'delete'],
      documents: ['view', 'create', 'edit'],
      meetings: ['view', 'create', 'edit'],
      amenities: ['view', 'approve'],
      reports: ['view'],
    },
  },
  {
    role: 'treasurer',
    label: 'Society Treasurer / Accountant',
    shortLabel: 'Treasurer',
    scope: 'society',
    description: 'Manage income/expenses, generate invoices, track dues, receipts, bank accounts, and statements.',
    permissions: {
      billing: ['view', 'create', 'edit', 'approve'],
      accounting: ['view', 'create', 'edit', 'approve'],
      vendors_work: ['view', 'approve'],
      reports: ['view'],
      documents: ['view', 'create'],
    },
  },
  {
    role: 'security_guard',
    label: 'Security Guard',
    shortLabel: 'Security',
    scope: 'society',
    description: 'Manage visitor entry/exit, deliveries, vehicles, emergency alerts, and staff attendance.',
    permissions: {
      visitors_security: ['view', 'create', 'edit'],
      notices_comms: ['view'],
      complaints: ['view', 'create'],
    },
  },
  {
    role: 'facility_manager',
    label: 'Facility Manager',
    shortLabel: 'Facility Mgr',
    scope: 'society',
    description: 'Manage housekeeping, maintenance staff, society assets, AMCs, and preventive service requests.',
    permissions: {
      facility_assets: ['view', 'create', 'edit', 'approve'],
      complaints: ['view', 'edit'],
      vendors_work: ['view', 'create', 'edit'],
      amenities: ['view', 'edit'],
      notices_comms: ['view'],
    },
  },
  {
    role: 'resident',
    label: 'Resident / Owner / Tenant',
    shortLabel: 'Resident',
    scope: 'unit',
    description: 'View flat, pay dues, download receipts, submit complaints, register visitors, book amenities, vote.',
    permissions: {
      buildings_flats: ['view'],
      residents_kyc: ['view', 'edit'],
      billing: ['view'],
      complaints: ['view', 'create'],
      visitors_security: ['view', 'create', 'approve'],
      amenities: ['view', 'create'],
      notices_comms: ['view'],
      documents: ['view'],
      meetings: ['view'],
    },
  },
  {
    role: 'vendor',
    label: 'Vendor / Service Provider',
    shortLabel: 'Vendor',
    scope: 'vendor',
    description: 'View assigned work orders, update job status, submit invoices, and track payment status.',
    permissions: {
      vendors_work: ['view', 'edit'],
      complaints: ['view'],
      notices_comms: ['view'],
    },
  },
];

export function hasPermission(
  role: EnterpriseRole,
  module: EnterpriseModule,
  action: PermissionAction
): boolean {
  const def = ROLE_HIERARCHY.find((r) => r.role === role);
  if (!def) return false;
  return Boolean(def.permissions[module]?.includes(action));
}

/**
 * Strict multi-tenant isolation helper — prevents any society administrator or
 * member from accessing another society's records.
 */
export function filterByTenant<T extends { tenantId?: string | number | null }>(
  records: T[],
  actorTenantId: string | number,
  isSuperAdmin = false
): T[] {
  if (isSuperAdmin) return records;
  const target = String(actorTenantId).trim();
  return records.filter((r) => String(r.tenantId ?? '').trim() === target);
}

export function assertTenantAccess(
  recordTenantId: string | number | null | undefined,
  actorTenantId: string | number,
  isSuperAdmin = false
): boolean {
  if (isSuperAdmin) return true;
  if (recordTenantId === null || recordTenantId === undefined || recordTenantId === '') return false;
  return String(recordTenantId).trim() === String(actorTenantId).trim();
}

export interface JournalLineInput {
  accountCode: string;
  accountName: string;
  accountType: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalValidationResult {
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  error?: string;
}

/**
 * Prevents unbalanced, empty, negative, or single-sided double-entry journal postings.
 */
export function validateJournalEntry(lines: JournalLineInput[]): JournalValidationResult {
  if (!Array.isArray(lines) || lines.length < 2) {
    return {
      valid: false,
      totalDebit: 0,
      totalCredit: 0,
      difference: 0,
      error: 'A journal entry requires at least two lines (debit and credit).',
    };
  }

  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of lines) {
    const dr = Number(line.debit || 0);
    const cr = Number(line.credit || 0);
    if (!String(line.accountCode || '').trim() || !String(line.accountName || '').trim()) {
      return {
        valid: false,
        totalDebit,
        totalCredit,
        difference: Number((totalDebit - totalCredit).toFixed(2)),
        error: 'Every journal line must specify an account.',
      };
    }
    if (dr < 0 || cr < 0) {
      return {
        valid: false,
        totalDebit,
        totalCredit,
        difference: Number((totalDebit - totalCredit).toFixed(2)),
        error: 'Debit and credit amounts cannot be negative.',
      };
    }
    if (dr > 0 && cr > 0) {
      return {
        valid: false,
        totalDebit,
        totalCredit,
        difference: Number((totalDebit - totalCredit).toFixed(2)),
        error: `Line for ${line.accountName} cannot have both debit and credit values.`,
      };
    }
    totalDebit += dr;
    totalCredit += cr;
  }

  totalDebit = Number(totalDebit.toFixed(2));
  totalCredit = Number(totalCredit.toFixed(2));
  const difference = Number((totalDebit - totalCredit).toFixed(2));

  if (totalDebit <= 0 || totalCredit <= 0) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: 'Total debits and credits must be greater than zero.',
    };
  }

  if (Math.abs(difference) > 0.009) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: `Unbalanced entry: Debit (${totalDebit.toFixed(2)}) must equal Credit (${totalCredit.toFixed(2)}).`,
    };
  }

  return { valid: true, totalDebit, totalCredit, difference: 0 };
}

export interface TimeSlotBooking {
  id?: number;
  amenityId: number;
  bookingDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Prevents double booking the same amenity on the same date for overlapping time windows.
 */
export function hasBookingConflict(
  existing: TimeSlotBooking[],
  candidate: Omit<TimeSlotBooking, 'status'>
): boolean {
  const candStart = toMinutes(candidate.startTime);
  const candEnd = toMinutes(candidate.endTime);
  if (candEnd <= candStart) return true;

  return existing.some((b) => {
    if (candidate.id && b.id === candidate.id) return false;
    if (String(b.status).toLowerCase() === 'cancelled' || String(b.status).toLowerCase() === 'rejected') {
      return false;
    }
    if (Number(b.amenityId) !== Number(candidate.amenityId)) return false;
    if (String(b.bookingDate) !== String(candidate.bookingDate)) return false;
    const bStart = toMinutes(b.startTime);
    const bEnd = toMinutes(b.endTime);
    return candStart < bEnd && candEnd > bStart;
  });
}

export type BroadcastCategory =
  | 'announcement'
  | 'emergency'
  | 'circular'
  | 'meeting'
  | 'event'
  | 'maintenance_reminder'
  | 'payment_reminder'
  | 'birthday'
  | 'festival';

export interface NotificationTarget {
  scope: 'all' | 'tower' | 'floor' | 'resident';
  towerCode?: string;
  floor?: number;
  flatNumber?: string;
  email?: string;
}

export interface RecipientContext {
  towerCode?: string;
  floor?: number;
  flatNumber?: string;
  email?: string;
}

export function matchesNotificationTarget(
  target: NotificationTarget,
  recipient: RecipientContext
): boolean {
  if (target.scope === 'all') return true;
  if (target.scope === 'tower') {
    return (
      Boolean(target.towerCode) &&
      String(recipient.towerCode || '').toUpperCase() === String(target.towerCode).toUpperCase()
    );
  }
  if (target.scope === 'floor') {
    const towerOk =
      !target.towerCode ||
      String(recipient.towerCode || '').toUpperCase() === String(target.towerCode).toUpperCase();
    return towerOk && Number(recipient.floor) === Number(target.floor);
  }
  if (target.scope === 'resident') {
    const flatMatch =
      Boolean(target.flatNumber) &&
      String(recipient.flatNumber || '').toUpperCase() === String(target.flatNumber).toUpperCase();
    const emailMatch =
      Boolean(target.email) &&
      String(recipient.email || '').trim().toLowerCase() === String(target.email).trim().toLowerCase();
    return flatMatch || emailMatch;
  }
  return false;
}

export type ComplaintStatus =
  | 'submitted'
  | 'assigned'
  | 'in_progress'
  | 'on_hold'
  | 'resolved'
  | 'closed';

const ALLOWED_COMPLAINT_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ['assigned', 'in_progress', 'on_hold', 'closed'],
  assigned: ['in_progress', 'on_hold', 'resolved', 'closed'],
  in_progress: ['on_hold', 'resolved', 'assigned'],
  on_hold: ['in_progress', 'assigned', 'closed'],
  resolved: ['closed', 'in_progress'], // reopening resolved returns to in_progress
  closed: ['in_progress'], // reopening closed returns to in_progress
};

export function canTransitionComplaint(from: ComplaintStatus, to: ComplaintStatus): boolean {
  if (from === to) return true;
  return Boolean(ALLOWED_COMPLAINT_TRANSITIONS[from]?.includes(to));
}

export function makeTenantCode(societyName: string, numericId: number): string {
  const prefix = String(societyName || 'SOC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'X');
  return `SM-${prefix}-${String(numericId).padStart(4, '0')}`;
}
