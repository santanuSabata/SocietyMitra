import {
  pgTable,
  pgEnum,
  serial,
  integer,
  varchar,
  text,
  boolean,
  numeric,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ==================== ENUMS ====================

export const userRoleEnum = pgEnum('user_role', ['super_admin', 'admin', 'resident', 'gatekeeper']);
export const tenantStatusEnum = pgEnum('tenant_status', ['active', 'trial', 'suspended']);
export const occupancyStatusEnum = pgEnum('occupancy_status', [
  'owner_occupied',
  'tenant_occupied',
  'vacant',
]);
export const residentRelationEnum = pgEnum('resident_relation', [
  'owner',
  'tenant',
  'family_member',
]);
export const vehicleTypeEnum = pgEnum('vehicle_type', ['car', 'two_wheeler', 'ev']);
export const staffRoleEnum = pgEnum('staff_role', [
  'maid',
  'cook',
  'driver',
  'gardener',
  'newspaper',
  'milkman',
]);
export const staffStatusEnum = pgEnum('staff_status', ['active', 'inactive']);
export const attendanceStatusEnum = pgEnum('attendance_status', ['inside', 'exited']);

export const parkingZoneEnum = pgEnum('parking_zone', ['A', 'B', 'C', 'V']);
export const parkingSlotTypeEnum = pgEnum('parking_slot_type', [
  'covered_car',
  'ev_bay',
  'two_wheeler',
  'visitor',
]);
export const parkingSlotStatusEnum = pgEnum('parking_slot_status', [
  'available',
  'occupied',
  'reserved',
  'maintenance',
]);
export const parkingSessionStatusEnum = pgEnum('parking_session_status', [
  'active',
  'overstay',
  'closed',
]);
export const parkingPaymentStatusEnum = pgEnum('parking_payment_status', [
  'free',
  'pending',
  'paid',
]);

export const visitorPurposeEnum = pgEnum('visitor_purpose', [
  'guest',
  'delivery',
  'vendor',
  'cab',
]);
export const inviteTypeEnum = pgEnum('invite_type', ['single_use', 'recurring']);
export const inviteStatusEnum = pgEnum('invite_status', [
  'active',
  'used',
  'expired',
  'cancelled',
]);
export const visitorLogStatusEnum = pgEnum('visitor_log_status', [
  'pending_approval',
  'inside',
  'exited',
  'denied',
]);
export const gateActionEnum = pgEnum('gate_action', ['opened', 'closed', 'denied', 'alert']);

export const invoiceStatusEnum = pgEnum('invoice_status', [
  'pending',
  'partial',
  'paid',
  'overdue',
]);
export const paymentMethodEnum = pgEnum('payment_method', [
  'upi',
  'card',
  'netbanking',
  'cash',
  'cheque',
]);
export const expenseCategoryEnum = pgEnum('expense_category', [
  'security',
  'housekeeping',
  'lift',
  'electricity',
  'water',
  'repairs',
  'landscaping',
  'admin',
  'other',
]);
export const expenseStatusEnum = pgEnum('expense_status', ['paid', 'pending']);

export const ticketCategoryEnum = pgEnum('ticket_category', [
  'plumbing',
  'electrical',
  'lift',
  'security',
  'housekeeping',
  'parking',
  'other',
]);
export const ticketPriorityEnum = pgEnum('ticket_priority', [
  'low',
  'medium',
  'high',
  'urgent',
]);
export const ticketStatusEnum = pgEnum('ticket_status', [
  'open',
  'in_progress',
  'resolved',
  'closed',
]);

export const amenityBookingModeEnum = pgEnum('amenity_booking_mode', [
  'hourly',
  'daily',
  'both',
]);
export const bookingStatusEnum = pgEnum('booking_status', [
  'confirmed',
  'cancelled',
  'completed',
]);

export const noticeCategoryEnum = pgEnum('notice_category', [
  'general',
  'urgent',
  'maintenance',
  'event',
  'finance',
  'security',
]);
export const noticePriorityEnum = pgEnum('notice_priority', ['normal', 'high', 'critical']);
export const postTypeEnum = pgEnum('post_type', [
  'discussion',
  'lost_found',
  'recommendation',
  'alert',
]);

// ==================== SOCIETY STRUCTURE ====================

export const towers = pgTable('towers', {
  id: serial('id').primaryKey(),
  societyName: varchar('society_name', { length: 120 }).notNull().default('Greenfield Heights CHS'),
  name: varchar('name', { length: 80 }).notNull(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  totalFloors: integer('total_floors').notNull().default(4),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const units = pgTable('units', {
  id: serial('id').primaryKey(),
  towerId: integer('tower_id')
    .notNull()
    .references(() => towers.id, { onDelete: 'cascade' }),
  flatNumber: varchar('flat_number', { length: 24 }).notNull().unique(),
  floor: integer('floor').notNull(),
  areaSqft: integer('area_sqft').notNull(),
  bhkType: varchar('bhk_type', { length: 16 }).notNull().default('2BHK'),
  occupancyStatus: occupancyStatusEnum('occupancy_status').notNull().default('vacant'),
  intercomExt: varchar('intercom_ext', { length: 16 }),
  monthlyParkingFee: numeric('monthly_parking_fee', { precision: 10, scale: 2 })
    .notNull()
    .default('300.00'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 160 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 24 }).notNull(),
  role: userRoleEnum('role').notNull().default('resident'),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
  avatarUrl: text('avatar_url'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const residents = pgTable('residents', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  relation: residentRelationEnum('relation').notNull().default('owner'),
  phone: varchar('phone', { length: 24 }).notNull(),
  email: varchar('email', { length: 160 }),
  isPrimary: boolean('is_primary').notNull().default(false),
  moveInDate: date('move_in_date'),
  emergencyContact: varchar('emergency_contact', { length: 24 }),
  kycDocUrl: text('kyc_doc_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  vehicleType: vehicleTypeEnum('vehicle_type').notNull(),
  registrationNumber: varchar('registration_number', { length: 32 }).notNull().unique(),
  makeModel: varchar('make_model', { length: 80 }).notNull(),
  color: varchar('color', { length: 32 }),
  stickerTag: varchar('sticker_tag', { length: 32 }),
  rfidTag: varchar('rfid_tag', { length: 48 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dailyStaff = pgTable('daily_staff', {
  id: serial('id').primaryKey(),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 24 }).notNull(),
  role: staffRoleEnum('role').notNull(),
  passCode: varchar('pass_code', { length: 16 }).notNull().unique(),
  photoUrl: text('photo_url'),
  assignedUnits: jsonb('assigned_units').$type<string[]>().notNull().default([]),
  status: staffStatusEnum('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const staffAttendance = pgTable('staff_attendance', {
  id: serial('id').primaryKey(),
  staffId: integer('staff_id')
    .notNull()
    .references(() => dailyStaff.id, { onDelete: 'cascade' }),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
  checkedInBy: integer('checked_in_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  checkedOutBy: integer('checked_out_by').references(() => users.id, { onDelete: 'set null' }),
  entryTime: timestamp('entry_time').defaultNow().notNull(),
  exitTime: timestamp('exit_time'),
  notes: text('notes'),
  status: attendanceStatusEnum('status').notNull().default('inside'),
});

// ==================== PARKING ====================

export const parkingSlots = pgTable('parking_slots', {
  id: serial('id').primaryKey(),
  slotCode: varchar('slot_code', { length: 20 }).notNull().unique(),
  zone: parkingZoneEnum('zone').notNull(),
  label: varchar('label', { length: 64 }).notNull(),
  slotType: parkingSlotTypeEnum('slot_type').notNull(),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
  status: parkingSlotStatusEnum('status').notNull().default('available'),
  hourlyRate: numeric('hourly_rate', { precision: 10, scale: 2 }).notNull().default('0.00'),
  freeWindowMinutes: integer('free_window_minutes').notNull().default(120),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== GATE & VISITORS ====================

export const visitorInvites = pgTable('visitor_invites', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  createdByUserId: integer('created_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  visitorName: varchar('visitor_name', { length: 120 }).notNull(),
  visitorPhone: varchar('visitor_phone', { length: 24 }),
  purpose: visitorPurposeEnum('purpose').notNull().default('guest'),
  vehiclePlate: varchar('vehicle_plate', { length: 32 }),
  inviteType: inviteTypeEnum('invite_type').notNull().default('single_use'),
  passCode: varchar('pass_code', { length: 10 }).notNull(),
  qrPayload: text('qr_payload').notNull(),
  validFrom: timestamp('valid_from').defaultNow().notNull(),
  validUntil: timestamp('valid_until').notNull(),
  status: inviteStatusEnum('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const visitorLogs = pgTable('visitor_logs', {
  id: serial('id').primaryKey(),
  inviteId: integer('invite_id').references(() => visitorInvites.id, { onDelete: 'set null' }),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  visitorName: varchar('visitor_name', { length: 120 }).notNull(),
  visitorPhone: varchar('visitor_phone', { length: 24 }).notNull(),
  purpose: visitorPurposeEnum('purpose').notNull().default('guest'),
  vehiclePlate: varchar('vehicle_plate', { length: 32 }),
  photoUrl: text('photo_url'),
  idDocUrl: text('id_doc_url'),
  guardUserId: integer('guard_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  parkingSlotId: integer('parking_slot_id').references(() => parkingSlots.id, {
    onDelete: 'set null',
  }),
  entryTime: timestamp('entry_time').defaultNow().notNull(),
  exitTime: timestamp('exit_time'),
  status: visitorLogStatusEnum('status').notNull().default('inside'),
  denialReason: text('denial_reason'),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const parkingSessions = pgTable('parking_sessions', {
  id: serial('id').primaryKey(),
  slotId: integer('slot_id')
    .notNull()
    .references(() => parkingSlots.id, { onDelete: 'cascade' }),
  visitorLogId: integer('visitor_log_id').references(() => visitorLogs.id, {
    onDelete: 'set null',
  }),
  vehiclePlate: varchar('vehicle_plate', { length: 32 }).notNull(),
  vehicleType: vehicleTypeEnum('vehicle_type').notNull().default('car'),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
  ticketCode: varchar('ticket_code', { length: 32 }).notNull().unique(),
  entryTime: timestamp('entry_time').defaultNow().notNull(),
  exitTime: timestamp('exit_time'),
  expectedExitTime: timestamp('expected_exit_time'),
  feeAmount: numeric('fee_amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
  paymentStatus: parkingPaymentStatusEnum('payment_status').notNull().default('free'),
  status: parkingSessionStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gateEvents = pgTable('gate_events', {
  id: serial('id').primaryKey(),
  gateName: varchar('gate_name', { length: 48 }).notNull().default('Main Entry'),
  action: gateActionEnum('action').notNull(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  referenceType: varchar('reference_type', { length: 48 }),
  referenceId: integer('reference_id'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== BILLING & ACCOUNTING ====================

export const maintenanceInvoices = pgTable(
  'maintenance_invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: varchar('invoice_number', { length: 40 }).notNull().unique(),
    unitId: integer('unit_id')
      .notNull()
      .references(() => units.id, { onDelete: 'cascade' }),
    billingMonth: integer('billing_month').notNull(),
    billingYear: integer('billing_year').notNull(),
    baseAmount: numeric('base_amount', { precision: 10, scale: 2 }).notNull().default('1500.00'),
    areaCharge: numeric('area_charge', { precision: 10, scale: 2 }).notNull().default('0.00'),
    waterCharge: numeric('water_charge', { precision: 10, scale: 2 }).notNull().default('400.00'),
    parkingCharge: numeric('parking_charge', { precision: 10, scale: 2 }).notNull().default('300.00'),
    sinkingFund: numeric('sinking_fund', { precision: 10, scale: 2 }).notNull().default('500.00'),
    latePenalty: numeric('late_penalty', { precision: 10, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
    dueDate: date('due_date').notNull(),
    status: invoiceStatusEnum('status').notNull().default('pending'),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
  },
  (table) => ({
    unitMonthYearIdx: uniqueIndex('invoice_unit_month_year_idx').on(
      table.unitId,
      table.billingMonth,
      table.billingYear
    ),
  })
);

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  receiptNumber: varchar('receipt_number', { length: 40 }).notNull().unique(),
  invoiceId: integer('invoice_id')
    .notNull()
    .references(() => maintenanceInvoices.id, { onDelete: 'cascade' }),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  method: paymentMethodEnum('method').notNull().default('upi'),
  transactionRef: varchar('transaction_ref', { length: 80 }),
  paidByUserId: integer('paid_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  notes: text('notes'),
});

export const societyExpenses = pgTable('society_expenses', {
  id: serial('id').primaryKey(),
  voucherNumber: varchar('voucher_number', { length: 40 }).notNull().unique(),
  category: expenseCategoryEnum('category').notNull(),
  vendorName: varchar('vendor_name', { length: 120 }).notNull(),
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  expenseDate: date('expense_date').notNull(),
  status: expenseStatusEnum('status').notNull().default('paid'),
  recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  invoiceRef: varchar('invoice_ref', { length: 64 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentSettings = pgTable('payment_settings', {
  id: serial('id').primaryKey(),
  provider: varchar('provider', { length: 32 }).notNull().unique().default('razorpay'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  mode: varchar('mode', { length: 16 }).notNull().default('test'), // 'test' | 'live'
  keyId: varchar('key_id', { length: 120 }).notNull().default(''),
  keySecret: text('key_secret').notNull().default(''),
  webhookSecret: text('webhook_secret').notNull().default(''),
  displayName: varchar('display_name', { length: 120 })
    .notNull()
    .default('Greenfield Heights CHS'),
  currency: varchar('currency', { length: 8 }).notNull().default('INR'),
  themeColor: varchar('theme_color', { length: 16 }).notNull().default('#059669'),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== HELPDESK ====================

export const helpdeskTickets = pgTable('helpdesk_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: varchar('ticket_number', { length: 32 }).notNull().unique(),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  createdByUserId: integer('created_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  category: ticketCategoryEnum('category').notNull(),
  priority: ticketPriorityEnum('priority').notNull().default('medium'),
  title: varchar('title', { length: 160 }).notNull(),
  description: text('description').notNull(),
  photoUrl: text('photo_url'),
  assignedTo: varchar('assigned_to', { length: 120 }),
  status: ticketStatusEnum('status').notNull().default('open'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ==================== SAAS SUPER ADMIN ====================

export interface SaasModules {
  billing: boolean;
  gatekeeper: boolean;
  car_qr: boolean;
  parking: boolean;
  razorpay: boolean;
  helpdesk: boolean;
  amenities: boolean;
  community: boolean;
  reports: boolean;
}

export const saasPlans = pgTable('saas_plans', {
  id: serial('id').primaryKey(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull(),
  description: text('description').notNull(),
  monthlyPrice: numeric('monthly_price', { precision: 10, scale: 2 }).notNull(),
  maxFlats: integer('max_flats').notNull(),
  defaultModulesJson: jsonb('default_modules_json').$type<SaasModules>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const saasTenants = pgTable('saas_tenants', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 140 }).notNull(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  city: varchar('city', { length: 64 }).notNull(),
  state: varchar('state', { length: 64 }).notNull().default('Maharashtra'),
  contactName: varchar('contact_name', { length: 120 }).notNull(),
  contactEmail: varchar('contact_email', { length: 160 }).notNull(),
  contactPhone: varchar('contact_phone', { length: 24 }).notNull(),
  planId: integer('plan_id')
    .notNull()
    .references(() => saasPlans.id, { onDelete: 'restrict' }),
  status: tenantStatusEnum('status').notNull().default('active'),
  flatsLimit: integer('flats_limit').notNull().default(100),
  currentFlats: integer('current_flats').notNull().default(0),
  monthlyPrice: numeric('monthly_price', { precision: 10, scale: 2 }).notNull().default('0.00'),
  modulesJson: jsonb('modules_json').$type<SaasModules>().notNull(),
  renewalDate: date('renewal_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emailLogs = pgTable('email_logs', {
  id: serial('id').primaryKey(),
  toEmail: varchar('to_email', { length: 160 }).notNull(),
  subject: varchar('subject', { length: 240 }).notNull(),
  eventType: varchar('event_type', { length: 64 }).notNull().default('rwa_registration'),
  bodyText: text('body_text').notNull(),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
  status: varchar('status', { length: 24 }).notNull().default('logged_preview'), // sent | logged_preview | failed
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const saasPayments = pgTable('saas_payments', {
  id: serial('id').primaryKey(),
  receiptNumber: varchar('receipt_number', { length: 40 }).notNull().unique(),
  tenantId: integer('tenant_id')
    .notNull()
    .references(() => saasTenants.id, { onDelete: 'cascade' }),
  planName: varchar('plan_name', { length: 64 }).notNull(),
  billingPeriod: varchar('billing_period', { length: 32 }).notNull(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  method: paymentMethodEnum('method').notNull().default('upi'),
  transactionRef: varchar('transaction_ref', { length: 80 }),
  status: invoiceStatusEnum('status').notNull().default('paid'),
  notes: text('notes'),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== ENTERPRISE SAAS MODULES ====================

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'set null' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: varchar('actor_name', { length: 120 }).notNull(),
  actorRole: varchar('actor_role', { length: 32 }).notNull(),
  action: varchar('action', { length: 80 }).notNull(),
  entityType: varchar('entity_type', { length: 64 }).notNull(),
  entityId: integer('entity_id'),
  summary: text('summary').notNull(),
  ipAddress: varchar('ip_address', { length: 64 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chartOfAccounts = pgTable('chart_of_accounts', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  accountType: varchar('account_type', { length: 24 }).notNull(), // asset | liability | equity | income | expense
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const journalEntries = pgTable('journal_entries', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  entryNumber: varchar('entry_number', { length: 40 }).notNull().unique(),
  entryDate: date('entry_date').notNull(),
  description: text('description').notNull(),
  referenceType: varchar('reference_type', { length: 48 }),
  referenceId: integer('reference_id'),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const journalEntryLines = pgTable('journal_entry_lines', {
  id: serial('id').primaryKey(),
  journalEntryId: integer('journal_entry_id')
    .notNull()
    .references(() => journalEntries.id, { onDelete: 'cascade' }),
  accountId: integer('account_id')
    .notNull()
    .references(() => chartOfAccounts.id, { onDelete: 'restrict' }),
  debit: numeric('debit', { precision: 12, scale: 2 }).notNull().default('0.00'),
  credit: numeric('credit', { precision: 12, scale: 2 }).notNull().default('0.00'),
  memo: varchar('memo', { length: 200 }),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 180 }).notNull(),
  category: varchar('category', { length: 48 }).notNull().default('rwa'),
  description: text('description'),
  fileUrl: text('file_url').notNull(),
  fileName: varchar('file_name', { length: 200 }).notNull(),
  visibility: varchar('visibility', { length: 24 }).notNull().default('all'), // all | admin_only | committee
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const meetings = pgTable('meetings', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 180 }).notNull(),
  meetingType: varchar('meeting_type', { length: 32 }).notNull().default('agm'), // agm | sgm | committee | event
  meetingDate: date('meeting_date').notNull(),
  startTime: varchar('start_time', { length: 16 }).notNull().default('10:30'),
  venue: varchar('venue', { length: 160 }).notNull(),
  agenda: text('agenda').notNull(),
  minutes: text('minutes'),
  resolution: text('resolution'),
  attendeesCount: integer('attendees_count').notNull().default(0),
  status: varchar('status', { length: 24 }).notNull().default('scheduled'), // scheduled | completed | cancelled
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 140 }).notNull(),
  serviceCategory: varchar('service_category', { length: 64 }).notNull(),
  contactPerson: varchar('contact_person', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 24 }).notNull(),
  email: varchar('email', { length: 160 }),
  gstNumber: varchar('gst_number', { length: 32 }),
  panNumber: varchar('pan_number', { length: 24 }),
  bankName: varchar('bank_name', { length: 100 }),
  bankAccountNo: varchar('bank_account_no', { length: 48 }),
  ifscCode: varchar('ifsc_code', { length: 24 }),
  upiId: varchar('upi_id', { length: 100 }),
  contractEnd: date('contract_end'),
  monthlyFee: numeric('monthly_fee', { precision: 10, scale: 2 }).notNull().default('0.00'),
  status: varchar('status', { length: 24 }).notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendorBills = pgTable('vendor_bills', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  vendorId: integer('vendor_id')
    .notNull()
    .references(() => vendors.id, { onDelete: 'restrict' }),
  billNumber: varchar('bill_number', { length: 48 }).notNull().unique(),
  category: expenseCategoryEnum('category').notNull().default('other'),
  billingPeriod: varchar('billing_period', { length: 32 }),
  description: text('description').notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull().default('0.00'),
  gstAmount: numeric('gst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  tdsAmount: numeric('tds_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  billDate: date('bill_date').notNull(),
  dueDate: date('due_date').notNull(),
  status: varchar('status', { length: 24 }).notNull().default('pending'), // pending | approved | partial | paid | cancelled
  attachmentUrl: text('attachment_url'),
  expenseId: integer('expense_id').references(() => societyExpenses.id, { onDelete: 'set null' }),
  journalEntryId: integer('journal_entry_id').references(() => journalEntries.id, {
    onDelete: 'set null',
  }),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendorBillItems = pgTable('vendor_bill_items', {
  id: serial('id').primaryKey(),
  billId: integer('bill_id')
    .notNull()
    .references(() => vendorBills.id, { onDelete: 'cascade' }),
  itemType: varchar('item_type', { length: 16 }).notNull().default('service'), // service | product
  itemName: varchar('item_name', { length: 160 }).notNull(),
  description: text('description'),
  hsnSac: varchar('hsn_sac', { length: 24 }),
  quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull().default('1.00'),
  unit: varchar('unit', { length: 24 }).notNull().default('Nos'),
  unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
  lineSubtotal: numeric('line_subtotal', { precision: 12, scale: 2 }).notNull().default('0.00'),
  gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
  gstAmount: numeric('gst_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  tdsRate: numeric('tds_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
  tdsAmount: numeric('tds_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull().default('0.00'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendorPayments = pgTable('vendor_payments', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  billId: integer('bill_id')
    .notNull()
    .references(() => vendorBills.id, { onDelete: 'restrict' }),
  vendorId: integer('vendor_id')
    .notNull()
    .references(() => vendors.id, { onDelete: 'restrict' }),
  voucherNumber: varchar('voucher_number', { length: 48 }).notNull().unique(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMethod: varchar('payment_method', { length: 24 }).notNull().default('neft'), // neft | rtgs | upi | cheque | cash | card
  paymentDate: date('payment_date').notNull(),
  referenceNo: varchar('reference_no', { length: 80 }),
  notes: text('notes'),
  journalEntryId: integer('journal_entry_id').references(() => journalEntries.id, {
    onDelete: 'set null',
  }),
  recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const blacklistedVisitors = pgTable('blacklisted_visitors', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'cascade' }),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  phone: varchar('phone', { length: 24 }).notNull(),
  reason: text('reason').notNull(),
  addedByUserId: integer('added_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  ticketNumber: varchar('ticket_number', { length: 32 }).notNull().unique(),
  tenantId: integer('tenant_id').references(() => saasTenants.id, { onDelete: 'set null' }),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  subject: varchar('subject', { length: 180 }).notNull(),
  message: text('message').notNull(),
  priority: varchar('priority', { length: 24 }).notNull().default('medium'),
  status: varchar('status', { length: 24 }).notNull().default('open'), // open | in_progress | resolved
  reply: text('reply'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ticketComments = pgTable('ticket_comments', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .notNull()
    .references(() => helpdeskTickets.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  comment: text('comment').notNull(),
  isInternal: boolean('is_internal').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== AMENITIES ====================

export const amenities = pgTable('amenities', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  code: varchar('code', { length: 24 }).notNull().unique(),
  description: text('description'),
  location: varchar('location', { length: 120 }),
  capacity: integer('capacity').notNull().default(20),
  hourlyRate: numeric('hourly_rate', { precision: 10, scale: 2 }).notNull().default('0.00'),
  dailyRate: numeric('daily_rate', { precision: 10, scale: 2 }).notNull().default('0.00'),
  openTime: varchar('open_time', { length: 10 }).notNull().default('06:00'),
  closeTime: varchar('close_time', { length: 10 }).notNull().default('22:00'),
  bookingMode: amenityBookingModeEnum('booking_mode').notNull().default('hourly'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const amenityBookings = pgTable('amenity_bookings', {
  id: serial('id').primaryKey(),
  amenityId: integer('amenity_id')
    .notNull()
    .references(() => amenities.id, { onDelete: 'cascade' }),
  unitId: integer('unit_id')
    .notNull()
    .references(() => units.id, { onDelete: 'cascade' }),
  bookedByUserId: integer('booked_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  bookingDate: date('booking_date').notNull(),
  startTime: varchar('start_time', { length: 10 }).notNull(),
  endTime: varchar('end_time', { length: 10 }).notNull(),
  slotType: varchar('slot_type', { length: 16 }).notNull().default('hourly'),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull().default('0.00'),
  status: bookingStatusEnum('status').notNull().default('confirmed'),
  purpose: varchar('purpose', { length: 160 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================== COMMUNITY HUB ====================

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 180 }).notNull(),
  body: text('body').notNull(),
  category: noticeCategoryEnum('category').notNull().default('general'),
  priority: noticePriorityEnum('priority').notNull().default('normal'),
  isPinned: boolean('is_pinned').notNull().default(false),
  attachmentUrl: text('attachment_url'),
  createdByUserId: integer('created_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: date('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityPosts = pgTable('community_posts', {
  id: serial('id').primaryKey(),
  unitId: integer('unit_id').references(() => units.id, { onDelete: 'set null' }),
  authorUserId: integer('author_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  postType: postTypeEnum('post_type').notNull().default('discussion'),
  title: varchar('title', { length: 160 }).notNull(),
  content: text('content').notNull(),
  likesCount: integer('likes_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const polls = pgTable('polls', {
  id: serial('id').primaryKey(),
  question: varchar('question', { length: 240 }).notNull(),
  description: text('description'),
  optionsJson: jsonb('options_json').$type<string[]>().notNull(),
  createdByUserId: integer('created_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: date('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pollVotes = pgTable(
  'poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    pollUserUniqueIdx: uniqueIndex('poll_votes_poll_user_idx').on(table.pollId, table.userId),
  })
);

// ==================== RELATIONS ====================

export const towersRelations = relations(towers, ({ many }) => ({
  units: many(units),
}));

export const unitsRelations = relations(units, ({ one, many }) => ({
  tower: one(towers, { fields: [units.towerId], references: [towers.id] }),
  users: many(users),
  residents: many(residents),
  vehicles: many(vehicles),
  parkingSlots: many(parkingSlots),
  maintenanceInvoices: many(maintenanceInvoices),
  visitorInvites: many(visitorInvites),
  visitorLogs: many(visitorLogs),
  helpdeskTickets: many(helpdeskTickets),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  unit: one(units, { fields: [users.unitId], references: [units.id] }),
  residents: many(residents),
  tickets: many(helpdeskTickets),
  notices: many(notices),
  communityPosts: many(communityPosts),
  pollVotes: many(pollVotes),
}));

export const residentsRelations = relations(residents, ({ one }) => ({
  unit: one(units, { fields: [residents.unitId], references: [units.id] }),
  user: one(users, { fields: [residents.userId], references: [users.id] }),
}));

export const vehiclesRelations = relations(vehicles, ({ one }) => ({
  unit: one(units, { fields: [vehicles.unitId], references: [units.id] }),
}));

export const dailyStaffRelations = relations(dailyStaff, ({ many }) => ({
  attendance: many(staffAttendance),
}));

export const staffAttendanceRelations = relations(staffAttendance, ({ one }) => ({
  staff: one(dailyStaff, { fields: [staffAttendance.staffId], references: [dailyStaff.id] }),
  unit: one(units, { fields: [staffAttendance.unitId], references: [units.id] }),
}));

export const parkingSlotsRelations = relations(parkingSlots, ({ one, many }) => ({
  unit: one(units, { fields: [parkingSlots.unitId], references: [units.id] }),
  sessions: many(parkingSessions),
}));

export const parkingSessionsRelations = relations(parkingSessions, ({ one }) => ({
  slot: one(parkingSlots, { fields: [parkingSessions.slotId], references: [parkingSlots.id] }),
  unit: one(units, { fields: [parkingSessions.unitId], references: [units.id] }),
  visitorLog: one(visitorLogs, {
    fields: [parkingSessions.visitorLogId],
    references: [visitorLogs.id],
  }),
}));

export const visitorInvitesRelations = relations(visitorInvites, ({ one }) => ({
  unit: one(units, { fields: [visitorInvites.unitId], references: [units.id] }),
  createdBy: one(users, { fields: [visitorInvites.createdByUserId], references: [users.id] }),
}));

export const visitorLogsRelations = relations(visitorLogs, ({ one }) => ({
  unit: one(units, { fields: [visitorLogs.unitId], references: [units.id] }),
  invite: one(visitorInvites, {
    fields: [visitorLogs.inviteId],
    references: [visitorInvites.id],
  }),
  guard: one(users, { fields: [visitorLogs.guardUserId], references: [users.id] }),
  parkingSlot: one(parkingSlots, {
    fields: [visitorLogs.parkingSlotId],
    references: [parkingSlots.id],
  }),
}));

export const maintenanceInvoicesRelations = relations(maintenanceInvoices, ({ one, many }) => ({
  unit: one(units, { fields: [maintenanceInvoices.unitId], references: [units.id] }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(maintenanceInvoices, {
    fields: [payments.invoiceId],
    references: [maintenanceInvoices.id],
  }),
  unit: one(units, { fields: [payments.unitId], references: [units.id] }),
}));

export const helpdeskTicketsRelations = relations(helpdeskTickets, ({ one, many }) => ({
  unit: one(units, { fields: [helpdeskTickets.unitId], references: [units.id] }),
  createdBy: one(users, { fields: [helpdeskTickets.createdByUserId], references: [users.id] }),
  comments: many(ticketComments),
}));

export const ticketCommentsRelations = relations(ticketComments, ({ one }) => ({
  ticket: one(helpdeskTickets, {
    fields: [ticketComments.ticketId],
    references: [helpdeskTickets.id],
  }),
  user: one(users, { fields: [ticketComments.userId], references: [users.id] }),
}));

export const amenitiesRelations = relations(amenities, ({ many }) => ({
  bookings: many(amenityBookings),
}));

export const amenityBookingsRelations = relations(amenityBookings, ({ one }) => ({
  amenity: one(amenities, { fields: [amenityBookings.amenityId], references: [amenities.id] }),
  unit: one(units, { fields: [amenityBookings.unitId], references: [units.id] }),
  bookedBy: one(users, { fields: [amenityBookings.bookedByUserId], references: [users.id] }),
}));

export const pollsRelations = relations(polls, ({ many }) => ({
  votes: many(pollVotes),
}));

export const pollVotesRelations = relations(pollVotes, ({ one }) => ({
  poll: one(polls, { fields: [pollVotes.pollId], references: [polls.id] }),
  user: one(users, { fields: [pollVotes.userId], references: [users.id] }),
}));
