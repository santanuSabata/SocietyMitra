import { z } from 'zod';

export type UserRole = 'super_admin' | 'admin' | 'resident' | 'gatekeeper';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  unitId: number | null;
  flatNumber?: string | null;
  avatarUrl?: string | null;
}

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2).max(120),
  phone: z.string().min(8).max(20),
  role: z.enum(['super_admin', 'admin', 'resident', 'gatekeeper']).optional().default('resident'),
  unitId: z.number().int().positive().nullable().optional(),
});

export const createTowerSchema = z.object({
  societyName: z.string().min(2).max(120).optional().default('Greenfield Heights CHS'),
  name: z.string().min(2).max(80),
  code: z.string().min(1).max(16),
  totalFloors: z.coerce.number().int().min(1).max(100),
});

export const createUnitSchema = z.object({
  towerId: z.coerce.number().int().positive(),
  flatNumber: z.string().min(1).max(24),
  floor: z.coerce.number().int().min(0).max(100),
  areaSqft: z.coerce.number().int().min(200).max(15000),
  bhkType: z.string().min(2).max(16).default('2BHK'),
  occupancyStatus: z.enum(['owner_occupied', 'tenant_occupied', 'vacant']).default('vacant'),
  intercomExt: z.string().max(16).optional(),
  monthlyParkingFee: z.coerce.number().min(0).default(300),
});

export const createResidentSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  fullName: z.string().min(2).max(120),
  relation: z.enum(['owner', 'tenant', 'family_member']).default('owner'),
  phone: z.string().min(8).max(24),
  email: z.string().email().optional().or(z.literal('')),
  isPrimary: z.boolean().optional().default(false),
  moveInDate: z.string().optional(),
  emergencyContact: z.string().max(24).optional(),
});

export const createVehicleSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  vehicleType: z.enum(['car', 'two_wheeler', 'ev']),
  registrationNumber: z.string().min(4).max(32),
  makeModel: z.string().min(2).max(80),
  color: z.string().max(32).optional(),
  stickerTag: z.string().max(32).optional(),
  rfidTag: z.string().max(48).optional(),
});

export const createStaffSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().min(8).max(24),
  role: z.enum(['maid', 'cook', 'driver', 'gardener', 'newspaper', 'milkman']),
  assignedUnits: z.array(z.string()).default([]),
});

export const createInviteSchema = z.object({
  unitId: z.coerce.number().int().positive().optional(),
  visitorName: z.string().min(2).max(120),
  visitorPhone: z.string().max(24).optional(),
  purpose: z.enum(['guest', 'delivery', 'vendor', 'cab']).default('guest'),
  vehiclePlate: z.string().max(32).optional(),
  inviteType: z.enum(['single_use', 'recurring']).default('single_use'),
  validHours: z.coerce.number().int().min(1).max(720).default(24),
});

export const walkInVisitorSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  visitorName: z.string().min(2).max(120),
  visitorPhone: z.string().min(8).max(24),
  purpose: z.enum(['guest', 'delivery', 'vendor', 'cab']).default('guest'),
  vehiclePlate: z.string().max(32).optional(),
  vehicleType: z.enum(['car', 'two_wheeler', 'ev']).optional().default('car'),
  parkingSlotId: z.coerce.number().int().positive().nullable().optional(),
  notes: z.string().max(500).optional(),
});

export const denyVisitorSchema = z.object({
  unitId: z.coerce.number().int().positive(),
  visitorName: z.string().min(2).max(120),
  visitorPhone: z.string().min(8).max(24),
  purpose: z.enum(['guest', 'delivery', 'vendor', 'cab']).default('guest'),
  denialReason: z.string().min(3).max(400),
  vehiclePlate: z.string().max(32).optional(),
});

export const verifyOtpSchema = z.object({
  passCode: z.string().trim().length(6),
  parkingSlotId: z.coerce.number().int().positive().nullable().optional(),
  vehiclePlate: z.string().max(32).optional(),
});

export const createParkingSessionSchema = z.object({
  slotId: z.coerce.number().int().positive(),
  vehiclePlate: z.string().min(3).max(32),
  vehicleType: z.enum(['car', 'two_wheeler', 'ev']).default('car'),
  unitId: z.coerce.number().int().positive().nullable().optional(),
  notes: z.string().max(300).optional(),
});

export const generateInvoicesSchema = z.object({
  billingMonth: z.coerce.number().int().min(1).max(12),
  billingYear: z.coerce.number().int().min(2020).max(2040),
  baseAmount: z.coerce.number().min(0).default(1500),
  perSqftRate: z.coerce.number().min(0).default(2.5),
  waterCharge: z.coerce.number().min(0).default(400),
  sinkingFund: z.coerce.number().min(0).default(500),
  latePenalty: z.coerce.number().min(0).default(0),
  dueDate: z.string(),
});

export const recordPaymentSchema = z.object({
  invoiceId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive(),
  method: z.enum(['upi', 'card', 'netbanking', 'cash', 'cheque']).default('upi'),
  transactionRef: z.string().max(80).optional(),
  notes: z.string().max(300).optional(),
});

export const createExpenseSchema = z.object({
  category: z.enum([
    'security',
    'housekeeping',
    'lift',
    'electricity',
    'water',
    'repairs',
    'landscaping',
    'admin',
    'other',
  ]),
  vendorName: z.string().min(2).max(120),
  description: z.string().min(3).max(500),
  amount: z.coerce.number().positive(),
  expenseDate: z.string(),
  status: z.enum(['paid', 'pending']).default('paid'),
  invoiceRef: z.string().max(64).optional(),
});

export const createTicketSchema = z.object({
  unitId: z.coerce.number().int().positive().optional(),
  category: z.enum([
    'plumbing',
    'electrical',
    'lift',
    'security',
    'housekeeping',
    'parking',
    'other',
  ]),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(1500),
});

export const updateTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  assignedTo: z.string().max(120).optional(),
});

export const createBookingSchema = z.object({
  amenityId: z.coerce.number().int().positive(),
  unitId: z.coerce.number().int().positive().optional(),
  bookingDate: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  slotType: z.enum(['hourly', 'daily']).default('hourly'),
  purpose: z.string().max(160).optional(),
});

export const createNoticeSchema = z.object({
  title: z.string().min(3).max(180),
  body: z.string().min(5).max(4000),
  category: z.enum(['general', 'urgent', 'maintenance', 'event', 'finance', 'security']).default('general'),
  priority: z.enum(['normal', 'high', 'critical']).default('normal'),
  isPinned: z.boolean().optional().default(false),
  expiresAt: z.string().optional(),
});

export const createCommunityPostSchema = z.object({
  postType: z.enum(['discussion', 'lost_found', 'recommendation', 'alert']).default('discussion'),
  title: z.string().min(3).max(160),
  content: z.string().min(5).max(3000),
});

export const createPollSchema = z.object({
  question: z.string().min(5).max(240),
  description: z.string().max(500).optional(),
  options: z.array(z.string().min(1).max(100)).min(2).max(6),
  expiresAt: z.string().optional(),
});

export const emergencyContacts = [
  { name: 'Main Security Gate', role: '24×7 Security Desk', phone: '+91 98200 10101', ext: '100' },
  { name: 'Fire Brigade', role: 'Emergency Services', phone: '101', ext: '101' },
  { name: 'Ambulance / Medical', role: 'Emergency Services', phone: '108', ext: '108' },
  { name: 'Police Control Room', role: 'Emergency Services', phone: '100', ext: '112' },
  { name: 'Ramesh Kulkarni', role: 'RWA President (A-101)', phone: '+91 98201 22334', ext: '101' },
  { name: 'Suresh Verma', role: 'Society Electrician', phone: '+91 98204 55667', ext: '152' },
  { name: 'Mahesh Yadav', role: 'Society Plumber', phone: '+91 98204 77889', ext: '153' },
  { name: 'Otis Lift Helpline', role: 'Elevator Maintenance', phone: '1800-103-6847', ext: '155' },
];
