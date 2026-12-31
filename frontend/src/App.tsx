import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { Layout } from './components/Layout';

import { LoginPage } from './pages/shared/LoginPage';
import { RegisterRwaPage } from './pages/shared/RegisterRwaPage';
import { LiveParkingMapPage } from './pages/shared/LiveParkingMapPage';
import { NoticesPage } from './pages/shared/NoticesPage';
import { PollsPage } from './pages/shared/PollsPage';
import { EmergencyPage } from './pages/shared/EmergencyPage';
import { ProfilePage } from './pages/shared/ProfilePage';
import { DocumentsPage } from './pages/shared/DocumentsPage';
import { MeetingsPage } from './pages/shared/MeetingsPage';
import { AuditLogsPage } from './pages/shared/AuditLogsPage';
import { MemberRegistrationPage } from './pages/shared/MemberRegistrationPage';
import { MemberJoinPage } from './pages/shared/MemberJoinPage';

import { AdminDashboard } from './pages/admin/AdminDashboard';
import { UnitsDirectoryPage } from './pages/admin/UnitsDirectoryPage';
import { BillingPage } from './pages/admin/BillingPage';
import { AccountingPage } from './pages/admin/AccountingPage';
import { VendorsPage } from './pages/admin/VendorsPage';
import { VendorBillEntryPage } from './pages/admin/VendorBillEntryPage';
import { ReportsBackupsPage } from './pages/admin/ReportsBackupsPage';
import { BackupsPage } from './pages/admin/BackupsPage';
import { PaymentSettingsPage } from './pages/admin/PaymentSettingsPage';
import { SuperAdminPage } from './pages/admin/SuperAdminPage';
import { SuperAdminGatewayPage } from './pages/admin/SuperAdminGatewayPage';
import { SaasSubscriptionPage } from './pages/admin/SaasSubscriptionPage';

import { ResidentDashboard } from './pages/resident/ResidentDashboard';
import { MyFlatPage } from './pages/resident/MyFlatPage';
import { MyBillsPage } from './pages/resident/MyBillsPage';
import { PreApproveGuestsPage } from './pages/resident/PreApproveGuestsPage';
import { HelpdeskPage } from './pages/resident/HelpdeskPage';
import { AmenitiesPage } from './pages/resident/AmenitiesPage';
import { CommunityFeedPage } from './pages/resident/CommunityFeedPage';

import { GateConsolePage } from './pages/gatekeeper/GateConsolePage';
import { CarQrGatePage } from './pages/gatekeeper/CarQrGatePage';
import { GatePosterQrPage } from './pages/gatekeeper/GatePosterQrPage';
import { VisitorsLogPage } from './pages/gatekeeper/VisitorsLogPage';
import { StaffAttendancePage } from './pages/gatekeeper/StaffAttendancePage';
import { ServiceAccessPage } from './pages/gatekeeper/ServiceAccessPage';
import { GatePassPage } from './pages/resident/GatePassPage';
import { RolesPermissionsPage } from './pages/enterprise/RolesPermissionsPage';
import { FacilityAssetsPage } from './pages/enterprise/FacilityAssetsPage';
import { VendorPortalPage } from './pages/enterprise/VendorPortalPage';
import { FinanceLedgerPage } from './pages/enterprise/FinanceLedgerPage';
import { TargetedAlertsPage } from './pages/enterprise/TargetedAlertsPage';
import { KycPetsRegistryPage } from './pages/enterprise/KycPetsRegistryPage';

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <img src="/logo.svg" alt="SocietyMitra" className="w-12 h-12 animate-pulse" />
          <p className="text-sm font-medium text-slate-500">Loading SocietyMitra...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (typeof window !== 'undefined' && window.location.pathname === '/gate-pass' && window.location.search) {
      sessionStorage.setItem('sm_return_gate_pass', window.location.pathname + window.location.search);
    }
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/member-join' || window.location.pathname === '/register-member') &&
      window.location.search
    ) {
      sessionStorage.setItem('sm_return_member_join', '/member-join' + window.location.search);
    }
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register-rwa" element={<RegisterRwaPage />} />
        <Route path="/member-join" element={<MemberJoinPage />} />
        <Route path="/register-member" element={<MemberJoinPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  const pendingGatePass =
    typeof window !== 'undefined' ? sessionStorage.getItem('sm_return_gate_pass') : null;
  if (pendingGatePass) {
    sessionStorage.removeItem('sm_return_gate_pass');
    return <Navigate to={pendingGatePass} replace />;
  }

  const pendingMemberJoin =
    typeof window !== 'undefined' ? sessionStorage.getItem('sm_return_member_join') : null;
  if (pendingMemberJoin) {
    sessionStorage.removeItem('sm_return_member_join');
    return <Navigate to={pendingMemberJoin} replace />;
  }

  const HomeElement =
    user.role === 'super_admin' ? (
      <Navigate to="/super-admin" replace />
    ) : user.role === 'admin' ? (
      <AdminDashboard />
    ) : user.role === 'gatekeeper' ? (
      <Navigate to="/gate-console" replace />
    ) : (
      <ResidentDashboard />
    );

  return (
    <Layout>
      <Routes>
        <Route path="/" element={HomeElement} />
        <Route path="/login" element={<Navigate to="/" replace />} />

        {/* Shared */}
        <Route path="/parking" element={<LiveParkingMapPage />} />
        <Route path="/notices" element={<NoticesPage />} />
        <Route path="/polls" element={<PollsPage />} />
        <Route path="/emergency" element={<EmergencyPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/meetings" element={<MeetingsPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="/member-registration" element={<MemberRegistrationPage />} />
        <Route path="/member-join" element={<MemberJoinPage />} />
        <Route path="/register-member" element={<MemberJoinPage />} />
        <Route path="/profile" element={<ProfilePage />} />

        {/* Gatekeeper & Admin */}
        <Route path="/gate-console" element={<GateConsolePage />} />
        <Route path="/car-gate" element={<CarQrGatePage />} />
        <Route path="/gate-poster" element={<GatePosterQrPage />} />
        <Route path="/scan-gate" element={<GatePassPage />} />
        <Route path="/gate-pass" element={<GatePassPage />} />
        <Route path="/visitors" element={<VisitorsLogPage />} />
        <Route path="/staff-attendance" element={<StaffAttendancePage />} />
        <Route path="/service-access" element={<ServiceAccessPage />} />

        {/* Resident */}
        <Route path="/my-flat" element={<MyFlatPage />} />
        <Route path="/my-bills" element={<MyBillsPage />} />
        <Route path="/pre-approve" element={<PreApproveGuestsPage />} />
        <Route path="/helpdesk" element={<HelpdeskPage />} />
        <Route path="/amenities" element={<AmenitiesPage />} />
        <Route path="/community" element={<CommunityFeedPage />} />

        {/* Admin ERP */}
        <Route path="/units" element={<UnitsDirectoryPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/vendors" element={<VendorsPage />} />
        <Route path="/vendors/bills/new" element={<VendorBillEntryPage />} />
        <Route path="/accounting" element={<AccountingPage />} />
        <Route path="/settings/razorpay" element={<PaymentSettingsPage />} />
        <Route path="/subscription" element={<SaasSubscriptionPage />} />
        <Route path="/super-admin" element={<SuperAdminPage section="overview" />} />
        <Route path="/super-admin/societies" element={<SuperAdminPage section="societies" />} />
        <Route path="/super-admin/payments" element={<SuperAdminPage section="payments" />} />
        <Route path="/super-admin/plans" element={<SuperAdminPage section="plans" />} />
        <Route path="/super-admin/payment-gateway" element={<SuperAdminGatewayPage />} />
        <Route path="/super-admin/emails" element={<SuperAdminPage section="emails" />} />
        <Route path="/reports" element={<Navigate to="/reports/maintenance_collection" replace />} />
        <Route path="/reports/:reportKey" element={<ReportsBackupsPage />} />
        <Route path="/backups" element={<BackupsPage />} />

        {/* Additive Enterprise Modules */}
        <Route path="/roles-permissions" element={<RolesPermissionsPage />} />
        <Route path="/facility-assets" element={<FacilityAssetsPage />} />
        <Route path="/vendor-portal" element={<VendorPortalPage />} />
        <Route path="/finance-ledger" element={<FinanceLedgerPage />} />
        <Route path="/targeted-alerts" element={<TargetedAlertsPage />} />
        <Route path="/kyc-pets" element={<KycPetsRegistryPage />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ProtectedRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
