import { escapeCsvField } from './kycCsv';

export type MemberRelation = 'owner' | 'tenant' | 'family_member' | 'committee_member';
export type MembershipStatus = 'pending' | 'approved' | 'rejected' | 'inactive';

export interface MemberRelationDef {
  key: MemberRelation;
  label: string;
}

export const MEMBER_RELATIONS: MemberRelationDef[] = [
  { key: 'owner', label: 'Flat Owner' },
  { key: 'tenant', label: 'Tenant' },
  { key: 'family_member', label: 'Family Member' },
  { key: 'committee_member', label: 'Committee Member' },
];

export const MEMBER_STATUSES: { key: MembershipStatus; label: string }[] = [
  { key: 'pending', label: 'Pending Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'inactive', label: 'Inactive' },
];

export interface MemberRegistrationInput {
  tenantId: number | string;
  societyName?: string;
  flatNumber: string;
  fullName: string;
  relation: MemberRelation | string;
  phone: string;
  email?: string;
  emergencyContact?: string;
  moveInDate?: string;
  vehicleNumber?: string;
}

export interface SocietySummaryLite {
  id: number;
  name: string;
  city?: string;
  currentFlats?: number;
}

export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type LoginActivationStatus = 'inactive' | 'active' | 'suspended';
export type MemberDocType =
  | 'id_proof'
  | 'ownership_deed'
  | 'rental_agreement'
  | 'address_proof'
  | 'photo'
  | 'vehicle_rc'
  | 'other';

export interface MemberDocTypeDef {
  key: MemberDocType;
  label: string;
}

export const MEMBER_DOC_TYPES: MemberDocTypeDef[] = [
  { key: 'id_proof', label: 'Government ID Proof' },
  { key: 'ownership_deed', label: 'Ownership / Sale Deed' },
  { key: 'rental_agreement', label: 'Rental / Leave & License Agreement' },
  { key: 'address_proof', label: 'Address / Utility Proof' },
  { key: 'photo', label: 'Member Photo' },
  { key: 'vehicle_rc', label: 'Vehicle RC' },
  { key: 'other', label: 'Supporting Document' },
];

export interface AttachedMemberDocument {
  id: string;
  docType: MemberDocType;
  fileName: string;
  fileSize?: number;
  fileUrl?: string;
  refLast4?: string;
  uploadedAt: string;
  uploadedBy?: string;
  verified: boolean;
}

export interface MemberInviteRecord {
  id: number;
  token: string;
  tenantId: number;
  societyName: string;
  flatNumber?: string;
  relation: MemberRelation;
  recipientName?: string;
  recipientEmail?: string;
  recipientPhone?: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  status: 'active' | 'used' | 'expired' | 'revoked';
  createdByName?: string;
  createdAt?: string;
  lastUsedByName?: string;
  lastUsedAt?: string;
}

export interface MemberRecordLite {
  id: number;
  tenantId?: number;
  societyName?: string;
  memberCode?: string;
  flatNumber: string;
  fullName: string;
  relation: string;
  phone: string;
  email?: string | null;
  membershipStatus?: string;
  verificationStatus?: VerificationStatus | string;
  loginStatus?: LoginActivationStatus | string;
  verifiedAt?: string | null;
  verifiedByName?: string | null;
  verificationNotes?: string | null;
  loginActivatedAt?: string | null;
  inviteToken?: string | null;
  linkedUserUid?: string | null;
  attachedDocs?: AttachedMemberDocument[];
  emergencyContact?: string | null;
  moveInDate?: string | null;
  vehicleNumber?: string | null;
  isPrimary?: boolean;
  createdAt?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_UPLOAD_EXT = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function normalizePhoneDigits(phone: string): string {
  return String(phone || '').replace(/\D/g, '');
}

export function normalizeVerificationStatus(status: unknown, fallbackMembership?: unknown): VerificationStatus {
  const s = String(status || '').toLowerCase();
  if (s === 'pending' || s === 'verified' || s === 'rejected') return s;
  const mem = String(fallbackMembership || '').toLowerCase();
  if (mem === 'approved') return 'verified';
  if (mem === 'rejected') return 'rejected';
  return 'pending';
}

export function normalizeLoginStatus(status: unknown, fallbackMembership?: unknown): LoginActivationStatus {
  const s = String(status || '').toLowerCase();
  if (s === 'inactive' || s === 'active' || s === 'suspended') return s;
  const mem = String(fallbackMembership || '').toLowerCase();
  if (mem === 'inactive') return 'suspended';
  return 'inactive';
}

export function maskReferenceLast4(raw: string): string {
  const clean = String(raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!clean) return '';
  return clean.slice(-4);
}

export function generateInviteToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure random generator is unavailable in this environment.');
  }
  const chars = Array.from(bytes, (b) => SAFE_TOKEN_ALPHABET[b % SAFE_TOKEN_ALPHABET.length]);
  return `SMINV-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function buildMemberInviteUrl(origin: string, token: string): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const safeToken = encodeURIComponent(String(token || '').trim().toUpperCase());
  return `${cleanOrigin}/member-join?token=${safeToken}`;
}

export function isValidInviteTokenFormat(token: string): boolean {
  return /^SMINV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(token || '').trim().toUpperCase());
}

export function evaluateInviteStatus(
  invite: Pick<MemberInviteRecord, 'status' | 'expiresAt' | 'maxUses' | 'usedCount'>,
  now = new Date()
): { valid: boolean; status: MemberInviteRecord['status']; reason: string } {
  if (invite.status === 'revoked') {
    return { valid: false, status: 'revoked', reason: 'This registration link has been revoked by the society admin.' };
  }
  const expiryMs = Date.parse(invite.expiresAt || '');
  if (!Number.isFinite(expiryMs) || expiryMs <= now.getTime()) {
    return { valid: false, status: 'expired', reason: 'This registration link has expired. Ask your society admin for a fresh link.' };
  }
  const maxUses = Math.max(1, Number(invite.maxUses || 1));
  const usedCount = Math.max(0, Number(invite.usedCount || 0));
  if (usedCount >= maxUses || invite.status === 'used') {
    return { valid: false, status: 'used', reason: 'This registration link has already reached its usage limit.' };
  }
  return { valid: true, status: 'active', reason: 'Valid invite link.' };
}

export function isSafeAttachmentUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateAttachmentFile(file: { name: string; size?: number }): { valid: boolean; error?: string } {
  const name = String(file.name || '').trim();
  if (!name) return { valid: false, error: 'File name is required.' };
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  if (!ALLOWED_UPLOAD_EXT.has(ext)) {
    return { valid: false, error: 'Allowed file formats: PDF, JPG, JPEG, PNG, or WEBP.' };
  }
  if (typeof file.size === 'number' && file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File size must be 5 MB or smaller.' };
  }
  return { valid: true };
}

export function canActivateMemberLogin(member: {
  verificationStatus?: unknown;
  membershipStatus?: unknown;
  email?: string | null;
  flatNumber?: string | null;
}): { allowed: boolean; reason?: string } {
  const vStatus = normalizeVerificationStatus(member.verificationStatus, member.membershipStatus);
  if (vStatus !== 'verified') {
    return {
      allowed: false,
      reason: 'Complete member verification before activating their login account.',
    };
  }
  if (!member.flatNumber || !String(member.flatNumber).trim() || String(member.flatNumber).trim() === '—') {
    return {
      allowed: false,
      reason: 'Attach a valid flat / unit number before activating login.',
    };
  }
  if (!member.email || !EMAIL_RE.test(String(member.email).trim())) {
    return {
      allowed: false,
      reason: 'Attach a valid login email address before activating login.',
    };
  }
  return { allowed: true };
}

export function validateMemberRegistration(input: MemberRegistrationInput): ValidationResult {
  const errors: Record<string, string> = {};
  const tid = Number(input.tenantId);
  if (!Number.isFinite(tid) || tid <= 0) {
    errors.tenantId = 'Please select a society.';
  }
  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  }
  if (!input.flatNumber || input.flatNumber.trim().length < 1) {
    errors.flatNumber = 'Flat / unit number is required.';
  }
  const digits = normalizePhoneDigits(input.phone);
  if (digits.length < 10 || digits.length > 13) {
    errors.phone = 'Enter a valid 10-digit mobile number.';
  }
  if (input.email && input.email.trim().length > 0 && !EMAIL_RE.test(input.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  const allowedRelations = new Set<string>(MEMBER_RELATIONS.map((r) => r.key));
  if (!allowedRelations.has(String(input.relation || ''))) {
    errors.relation = 'Select a valid member role.';
  }
  if (input.emergencyContact && input.emergencyContact.trim().length > 0) {
    const ecDigits = normalizePhoneDigits(input.emergencyContact);
    if (ecDigits.length < 10 || ecDigits.length > 13) {
      errors.emergencyContact = 'Emergency contact must be a valid phone number.';
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function generateMemberCode(tenantId: number, suffix: number | string): string {
  const cleanTenant = Math.max(1, Number(tenantId) || 1);
  const cleanSuffix = String(suffix).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-4).padStart(4, '0');
  return `MEM-S${cleanTenant}-${cleanSuffix}`;
}

export function normalizeMemberStatus(status: unknown): MembershipStatus {
  const s = String(status || 'approved').toLowerCase();
  if (s === 'pending' || s === 'approved' || s === 'rejected' || s === 'inactive') {
    return s;
  }
  return 'approved';
}

export function filterMembersBySociety(
  members: MemberRecordLite[],
  filters: { tenantId?: number | 'ALL'; status?: MembershipStatus | 'ALL'; search?: string }
): MemberRecordLite[] {
  const q = String(filters.search || '').trim().toLowerCase();
  return members.filter((m) => {
    const memberTenant = Number(m.tenantId || 1);
    if (filters.tenantId && filters.tenantId !== 'ALL' && memberTenant !== Number(filters.tenantId)) {
      return false;
    }
    const status = normalizeMemberStatus(m.membershipStatus);
    if (filters.status && filters.status !== 'ALL' && status !== filters.status) {
      return false;
    }
    if (!q) return true;
    return (
      String(m.fullName || '').toLowerCase().includes(q) ||
      String(m.flatNumber || '').toLowerCase().includes(q) ||
      String(m.phone || '').toLowerCase().includes(q) ||
      String(m.email || '').toLowerCase().includes(q) ||
      String(m.memberCode || '').toLowerCase().includes(q) ||
      String(m.societyName || '').toLowerCase().includes(q)
    );
  });
}

export interface SocietyMemberCoverage {
  tenantId: number;
  societyName: string;
  city: string;
  totalMembers: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  registrationRequired: boolean;
}

export function computeSocietyCoverage(
  societies: SocietySummaryLite[],
  members: MemberRecordLite[]
): SocietyMemberCoverage[] {
  return societies.map((soc) => {
    const socMembers = members.filter((m) => Number(m.tenantId || 1) === Number(soc.id));
    const approvedCount = socMembers.filter((m) => normalizeMemberStatus(m.membershipStatus) === 'approved').length;
    const pendingCount = socMembers.filter((m) => normalizeMemberStatus(m.membershipStatus) === 'pending').length;
    const rejectedCount = socMembers.filter((m) => normalizeMemberStatus(m.membershipStatus) === 'rejected').length;
    return {
      tenantId: soc.id,
      societyName: soc.name,
      city: soc.city || '',
      totalMembers: socMembers.length,
      approvedCount,
      pendingCount,
      rejectedCount,
      registrationRequired: approvedCount === 0,
    };
  });
}

export const MEMBER_CSV_HEADERS = [
  'Member Code',
  'Society',
  'Flat Number',
  'Full Name',
  'Relation',
  'Phone',
  'Email',
  'Status',
  'Verification',
  'Login Status',
  'Attached Docs',
  'Move-In Date',
  'Emergency Contact',
  'Vehicle Number',
];

export function exportMembersToCsv(members: MemberRecordLite[]): string {
  const lines = [
    MEMBER_CSV_HEADERS.map(escapeCsvField).join(','),
    ...members.map((m) =>
      [
        m.memberCode || `MEM-${m.id}`,
        m.societyName || `Society #${m.tenantId || 1}`,
        m.flatNumber,
        m.fullName,
        m.relation,
        m.phone,
        m.email || '',
        normalizeMemberStatus(m.membershipStatus),
        normalizeVerificationStatus(m.verificationStatus, m.membershipStatus),
        normalizeLoginStatus(m.loginStatus, m.membershipStatus),
        Array.isArray(m.attachedDocs) ? m.attachedDocs.length : 0,
        m.moveInDate || '',
        m.emergencyContact || '',
        m.vehicleNumber || '',
      ]
        .map(escapeCsvField)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}
