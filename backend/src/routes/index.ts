import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { upload, excelUpload } from '../config/upload';
import { env } from '../config/env';

import * as authCtrl from '../controllers/authController';
import * as dashCtrl from '../controllers/dashboardController';
import * as socCtrl from '../controllers/societyController';
import * as socImportCtrl from '../controllers/societyImportController';
import * as gateCtrl from '../controllers/gateController';
import * as parkCtrl from '../controllers/parkingController';
import * as billCtrl from '../controllers/billingController';
import * as rzpCtrl from '../controllers/razorpayController';
import * as superCtrl from '../controllers/superAdminController';
import * as superGwCtrl from '../controllers/superAdminGatewayController';
import * as entCtrl from '../controllers/enterpriseController';
import * as vendorCtrl from '../controllers/vendorController';
import * as helpCtrl from '../controllers/helpdeskController';
import * as amenCtrl from '../controllers/amenityController';
import * as commCtrl from '../controllers/communityController';
import * as adminCtrl from '../controllers/adminToolsController';
import * as reportSuiteCtrl from '../controllers/reportSuiteController';
import { checkDbConnection } from '../../../src/db';

const router = Router();

// Health check
router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const cfgPath = path.join(env.projectRoot, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      res.json({
        status: 'ok',
        service: 'SocietyMitra API',
        provider: 'firestore',
        database: 'connected',
        projectId: raw.projectId || null,
        databaseId: raw.firestoreDatabaseId || null,
        environment: env.nodeEnv,
      });
      return;
    }
    const dbOk = await checkDbConnection();
    res.json({
      status: 'ok',
      service: 'SocietyMitra API',
      database: dbOk ? 'connected' : 'disconnected',
      environment: env.nodeEnv,
    });
  })
);

// Auth
router.get('/auth/plans', asyncHandler(authCtrl.listPublicPlans));
router.post('/auth/login', asyncHandler(authCtrl.login));
router.post('/auth/register', asyncHandler(authCtrl.register));
router.post('/auth/register-rwa', asyncHandler(authCtrl.registerRwa));
router.post('/auth/demo-switch', asyncHandler(authCtrl.demoSwitchRole));
router.get('/auth/me', authenticate, asyncHandler(authCtrl.me));
router.patch('/auth/profile', authenticate, asyncHandler(authCtrl.updateProfile));

// Dashboard
router.get('/dashboard/overview', authenticate, asyncHandler(dashCtrl.getDashboardOverview));

// Society Structure
router.get('/towers', authenticate, asyncHandler(socCtrl.listTowers));
router.post('/towers', authenticate, authorize('admin'), asyncHandler(socCtrl.createTower));

router.get('/units', authenticate, asyncHandler(socCtrl.listUnits));
router.get('/units/my-flat', authenticate, asyncHandler(socCtrl.getMyFlat));
router.post('/units', authenticate, authorize('admin'), asyncHandler(socCtrl.createUnit));
router.patch('/units/:id', authenticate, authorize('admin'), asyncHandler(socCtrl.updateUnit));

router.get('/residents', authenticate, asyncHandler(socCtrl.listResidents));
router.post(
  '/residents',
  authenticate,
  authorize('admin'),
  upload.single('kycDoc'),
  asyncHandler(socCtrl.createResident)
);

router.get('/vehicles', authenticate, asyncHandler(socCtrl.listVehicles));
router.get('/vehicles/:id/qr', authenticate, asyncHandler(gateCtrl.getVehicleQrPass));
router.post('/vehicles', authenticate, asyncHandler(socCtrl.createVehicle));
router.delete('/vehicles/:id', authenticate, asyncHandler(socCtrl.deleteVehicle));

router.get('/staff', authenticate, asyncHandler(socCtrl.listDailyStaff));
router.post(
  '/staff',
  authenticate,
  authorize('admin'),
  upload.single('photo'),
  asyncHandler(socCtrl.createDailyStaff)
);

router.get('/directory/emergency', authenticate, asyncHandler(socCtrl.getEmergencyDirectory));

// Society Excel Bulk Import / Template / Export
router.get(
  '/society-import/template',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(socImportCtrl.downloadImportTemplate)
);
router.get(
  '/society-import/export',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(socImportCtrl.exportDirectoryExcel)
);
router.post(
  '/society-import/excel',
  authenticate,
  authorize('admin', 'super_admin'),
  excelUpload.single('file'),
  asyncHandler(socImportCtrl.importSocietyExcel)
);

// Gatekeeper & Visitors
router.get('/gate/invites', authenticate, asyncHandler(gateCtrl.listInvites));
router.post('/gate/invites', authenticate, authorize('admin', 'resident'), asyncHandler(gateCtrl.createInvite));
router.get('/gate/invites/:id/qr', authenticate, asyncHandler(gateCtrl.getInviteQr));
router.patch('/gate/invites/:id/cancel', authenticate, asyncHandler(gateCtrl.cancelInvite));

router.post(
  '/gate/check-otp',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.checkOtpPreview)
);
router.post(
  '/gate/verify-otp',
  authenticate,
  authorize('admin', 'gatekeeper'),
  upload.single('photo'),
  asyncHandler(gateCtrl.verifyOtpCheckIn)
);
router.get('/gate/visitors', authenticate, asyncHandler(gateCtrl.listVisitorLogs));
router.post(
  '/gate/visitors/walk-in',
  authenticate,
  authorize('admin', 'gatekeeper'),
  upload.single('photo'),
  asyncHandler(gateCtrl.walkInCheckIn)
);
router.patch(
  '/gate/visitors/:id/checkout',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.checkOutVisitor)
);
router.post(
  '/gate/visitors/deny',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.denyVisitor)
);

router.post(
  '/gate/staff/:staffId/check-in',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.checkInStaff)
);
router.post(
  '/gate/staff/:staffId/check-out',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.checkOutStaff)
);

router.get('/gate/events', authenticate, asyncHandler(gateCtrl.listGateEvents));
router.post(
  '/gate/events',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.logManualGateEvent)
);

// Car QR Code Gate Automation
router.post(
  '/gate/car-qr/scan',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.scanCarQrGate)
);
router.get(
  '/gate/car-qr/history',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(gateCtrl.listCarQrHistory)
);

// Parking Management
router.get('/parking/map', authenticate, asyncHandler(parkCtrl.getParkingMap));
router.get('/parking/sessions', authenticate, asyncHandler(parkCtrl.listParkingSessions));
router.post(
  '/parking/sessions',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(parkCtrl.createParkingSession)
);
router.patch(
  '/parking/sessions/:id/close',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(parkCtrl.closeParkingSession)
);
router.post(
  '/parking/check-overstays',
  authenticate,
  authorize('admin', 'gatekeeper'),
  asyncHandler(parkCtrl.triggerOverstayCheck)
);
router.patch(
  '/parking/slots/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(parkCtrl.updateParkingSlot)
);

// Billing & Accounting
router.get('/billing/invoices', authenticate, asyncHandler(billCtrl.listInvoices));
router.post(
  '/billing/invoices/generate',
  authenticate,
  authorize('admin'),
  asyncHandler(billCtrl.generateInvoices)
);
router.get('/billing/payments', authenticate, asyncHandler(billCtrl.listPayments));
router.post('/billing/payments', authenticate, asyncHandler(billCtrl.recordPayment));
router.get('/billing/expenses', authenticate, authorize('admin'), asyncHandler(billCtrl.listExpenses));
router.post('/billing/expenses', authenticate, authorize('admin'), asyncHandler(billCtrl.createExpense));
router.get('/billing/summary', authenticate, authorize('admin'), asyncHandler(billCtrl.getAccountingSummary));

// Razorpay Payment Gateway
router.get('/razorpay/config', authenticate, asyncHandler(rzpCtrl.getConfig));
router.get('/razorpay/settings', authenticate, authorize('admin'), asyncHandler(rzpCtrl.getAdminSettings));
router.put('/razorpay/settings', authenticate, authorize('admin'), asyncHandler(rzpCtrl.updateAdminSettings));
router.post('/razorpay/create-order', authenticate, asyncHandler(rzpCtrl.createOrder));
router.post('/razorpay/verify', authenticate, asyncHandler(rzpCtrl.verifyAndRecordPayment));
router.get('/razorpay/transactions', authenticate, asyncHandler(rzpCtrl.listTransactions));

// Helpdesk
router.get('/helpdesk/tickets', authenticate, asyncHandler(helpCtrl.listTickets));
router.get('/helpdesk/tickets/:id', authenticate, asyncHandler(helpCtrl.getTicketDetail));
router.post(
  '/helpdesk/tickets',
  authenticate,
  upload.single('photo'),
  asyncHandler(helpCtrl.createTicket)
);
router.patch(
  '/helpdesk/tickets/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(helpCtrl.updateTicket)
);
router.post('/helpdesk/tickets/:id/comments', authenticate, asyncHandler(helpCtrl.addTicketComment));

// Amenities
router.get('/amenities', authenticate, asyncHandler(amenCtrl.listAmenities));
router.get('/amenities/bookings', authenticate, asyncHandler(amenCtrl.listBookings));
router.post('/amenities/bookings', authenticate, authorize('admin', 'resident'), asyncHandler(amenCtrl.createBooking));
router.patch('/amenities/bookings/:id/cancel', authenticate, asyncHandler(amenCtrl.cancelBooking));

// Community Hub
router.get('/community/notices', authenticate, asyncHandler(commCtrl.listNotices));
router.post(
  '/community/notices',
  authenticate,
  authorize('admin'),
  upload.single('attachment'),
  asyncHandler(commCtrl.createNotice)
);
router.delete('/community/notices/:id', authenticate, authorize('admin'), asyncHandler(commCtrl.deleteNotice));

router.get('/community/posts', authenticate, asyncHandler(commCtrl.listCommunityPosts));
router.post('/community/posts', authenticate, asyncHandler(commCtrl.createCommunityPost));
router.post('/community/posts/:id/like', authenticate, asyncHandler(commCtrl.likeCommunityPost));

router.get('/community/polls', authenticate, asyncHandler(commCtrl.listPolls));
router.post('/community/polls', authenticate, authorize('admin'), asyncHandler(commCtrl.createPoll));
router.post('/community/polls/:id/vote', authenticate, asyncHandler(commCtrl.votePoll));

// Reports, Exports & Backups (Admin only)
router.get('/reports/exports', authenticate, authorize('admin'), asyncHandler(adminCtrl.getExportsList));
router.get('/reports/catalog', authenticate, authorize('admin', 'super_admin'), asyncHandler(reportSuiteCtrl.getReportCatalog));
router.get('/reports/suite/:key', authenticate, authorize('admin', 'super_admin'), asyncHandler(reportSuiteCtrl.previewReport));
router.get('/reports/suite/:key/export/:format', authenticate, authorize('admin', 'super_admin'), asyncHandler(reportSuiteCtrl.downloadFormattedReport));
router.post('/reports/export/:type', authenticate, authorize('admin'), asyncHandler(adminCtrl.generateExport));
router.get('/reports/download/:filename', authenticate, authorize('admin'), asyncHandler(adminCtrl.downloadExportFile));

router.get('/backups', authenticate, authorize('admin'), asyncHandler(adminCtrl.getBackupsList));
router.post('/backups/run', authenticate, authorize('admin'), asyncHandler(adminCtrl.triggerBackup));
router.get('/backups/download/:filename', authenticate, authorize('admin'), asyncHandler(adminCtrl.downloadBackupFile));

// Super Admin SaaS Platform Control Plane
router.get('/super-admin/overview', authenticate, authorize('super_admin'), asyncHandler(superCtrl.getSuperAdminOverview));
router.post('/super-admin/tenants', authenticate, authorize('super_admin'), asyncHandler(superCtrl.createTenant));
router.patch('/super-admin/tenants/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.updateTenant));
router.delete('/super-admin/tenants/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.deleteTenant));

router.get('/super-admin/payments', authenticate, authorize('super_admin'), asyncHandler(superCtrl.listSaasPayments));
router.post('/super-admin/payments', authenticate, authorize('super_admin'), asyncHandler(superCtrl.createSaasPayment));
router.patch('/super-admin/payments/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.updateSaasPayment));
router.delete('/super-admin/payments/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.deleteSaasPayment));

router.post('/super-admin/plans', authenticate, authorize('super_admin'), asyncHandler(superCtrl.createSaasPlan));
router.put('/super-admin/plans/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.updateSaasPlan));
router.delete('/super-admin/plans/:id', authenticate, authorize('super_admin'), asyncHandler(superCtrl.deleteSaasPlan));
router.get('/super-admin/emails', authenticate, authorize('super_admin'), asyncHandler(superCtrl.listEmailNotifications));

// Super Admin's Own Razorpay Payment Gateway Settings
router.get('/super-admin/razorpay/settings', authenticate, authorize('super_admin'), asyncHandler(superGwCtrl.getSuperAdminGatewaySettings));
router.put('/super-admin/razorpay/settings', authenticate, authorize('super_admin'), asyncHandler(superGwCtrl.updateSuperAdminGatewaySettings));

// RWA / Society Admin pays SaaS Subscription via Super Admin's Razorpay
router.get('/saas-billing/overview', authenticate, authorize('admin', 'super_admin'), asyncHandler(superGwCtrl.getSaasBillingOverview));
router.post('/saas-billing/create-order', authenticate, authorize('admin', 'super_admin'), asyncHandler(superGwCtrl.createSaasCheckoutOrder));
router.post('/saas-billing/verify', authenticate, authorize('admin', 'super_admin'), asyncHandler(superGwCtrl.verifySaasCheckoutPayment));

// Double-Entry Accounting (COA, Journal Entries, Trial Balance)
router.get('/accounting/coa', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.listChartOfAccounts));
router.get('/accounting/journals', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.listJournalEntries));
router.post('/accounting/journals', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.createJournalEntry));
router.get('/accounting/trial-balance', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.getTrialBalance));

// Document Repository
router.get('/documents', authenticate, asyncHandler(entCtrl.listDocuments));
router.post('/documents', authenticate, authorize('admin', 'super_admin'), upload.single('file'), asyncHandler(entCtrl.createDocument));
router.delete('/documents/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.deleteDocument));

// Meetings, AGM & Resolutions
router.get('/meetings', authenticate, asyncHandler(entCtrl.listMeetings));
router.post('/meetings', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.createMeeting));
router.patch('/meetings/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.updateMeeting));
router.delete('/meetings/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.deleteMeeting));

// Vendors, Vendor Bills & Vendor Payments (Accounts Payable)
router.get('/vendors/summary', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.getVendorSummary));
router.get('/vendors', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.listVendorsWithStats));
router.post('/vendors', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.createVendor));
router.patch('/vendors/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.updateVendor));
router.delete('/vendors/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.deleteVendor));

router.get('/vendors/bills', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.listVendorBills));
router.get('/vendors/bills/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.getVendorBillDetail));
router.post(
  '/vendors/bills',
  authenticate,
  authorize('admin', 'super_admin'),
  upload.single('attachment'),
  asyncHandler(vendorCtrl.createVendorBill)
);
router.post(
  '/vendors/bills/generate-monthly',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(vendorCtrl.generateMonthlyVendorBills)
);
router.patch(
  '/vendors/bills/:id/approve',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(vendorCtrl.approveVendorBill)
);
router.patch(
  '/vendors/bills/:id/cancel',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(vendorCtrl.cancelVendorBill)
);
router.delete(
  '/vendors/bills/:id',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(vendorCtrl.deleteVendorBill)
);
router.post(
  '/vendors/bills/:id/pay',
  authenticate,
  authorize('admin', 'super_admin'),
  asyncHandler(vendorCtrl.payVendorBill)
);
router.get('/vendors/payments', authenticate, authorize('admin', 'super_admin'), asyncHandler(vendorCtrl.listVendorPayments));

router.get('/gate/blacklist', authenticate, authorize('admin', 'gatekeeper', 'super_admin'), asyncHandler(entCtrl.listBlacklist));
router.post('/gate/blacklist', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.addBlacklist));
router.delete('/gate/blacklist/:id', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.deleteBlacklist));

// System Audit Logs
router.get('/audit-logs', authenticate, authorize('admin', 'super_admin'), asyncHandler(entCtrl.listAuditLogs));

export default router;
