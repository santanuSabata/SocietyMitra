import { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  Building2,
  TrendingUp,
  Layers,
  Plus,
  CheckCircle2,
  Trash2,
  SlidersHorizontal,
  MailCheck,
  Search,
  Pencil,
  CreditCard,
  Check,
  Power,
  Sparkles,
} from 'lucide-react';
import { api, formatDate, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';

interface SaasModules {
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

interface Plan {
  id: number;
  code: string;
  name: string;
  description: string;
  monthlyPrice: string;
  maxFlats: number;
  defaultModulesJson?: SaasModules;
  isActive: boolean;
  tenantCount?: number;
}

interface Tenant {
  id: number;
  name: string;
  slug: string;
  city: string;
  state: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  planId: number;
  planName: string;
  planCode: string;
  status: 'active' | 'trial' | 'suspended';
  flatsLimit: number;
  currentFlats: number;
  monthlyPrice: string;
  modulesJson: SaasModules;
  renewalDate: string | null;
}

interface SaasPayment {
  id: number;
  receiptNumber: string;
  tenantId: number;
  tenantName: string;
  planName: string;
  billingPeriod: string;
  amount: string;
  method: string;
  transactionRef: string | null;
  status: 'paid' | 'pending' | 'overdue' | 'partial';
  notes: string | null;
  paidAt: string;
}

interface EmailLogRow {
  id: number;
  toEmail: string;
  subject: string;
  bodyText: string;
  status: string;
  createdAt: string;
}

interface SuperOverview {
  kpis: {
    totalSocieties: number;
    activeSocieties: number;
    trialSocieties: number;
    suspendedSocieties: number;
    totalManagedFlats: number;
    mrr: number;
    arr: number;
    totalSaasCollected: number;
    totalSaasPending: number;
  };
  plans: Plan[];
  planDistribution: (Plan & { tenantCount: number })[];
  tenants: Tenant[];
  payments: SaasPayment[];
}

const MODULE_LABELS: { key: keyof SaasModules; label: string }[] = [
  { key: 'billing', label: 'Billing' },
  { key: 'gatekeeper', label: 'Gatekeeper' },
  { key: 'car_qr', label: 'Car QR' },
  { key: 'parking', label: 'Parking' },
  { key: 'razorpay', label: 'Razorpay' },
  { key: 'helpdesk', label: 'Helpdesk' },
  { key: 'amenities', label: 'Amenities' },
  { key: 'community', label: 'Community' },
  { key: 'reports', label: 'Reports' },
];

export type SuperAdminSection = 'overview' | 'societies' | 'payments' | 'plans' | 'emails';

export function SuperAdminPage({ section = 'societies' }: { section?: SuperAdminSection }) {
  const { notify } = useToast();
  const tab = section === 'overview' ? 'societies' : section;
  const [data, setData] = useState<SuperOverview | null>(null);
  const [emails, setEmails] = useState<EmailLogRow[]>([]);
  const [seedingSample, setSeedingSample] = useState(false);

  // Search / filters
  const [societySearch, setSocietySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [planFilter, setPlanFilter] = useState('ALL');
  const [paySearch, setPaySearch] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('ALL');

  // Modals
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenantId, setEditingTenantId] = useState<number | null>(null);
  const [moduleTenant, setModuleTenant] = useState<Tenant | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<EmailLogRow | null>(null);

  const [tenantForm, setTenantForm] = useState({
    name: '',
    city: '',
    state: 'Maharashtra',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    planId: '',
    status: 'active' as Tenant['status'],
    currentFlats: 100,
    flatsLimit: 500,
    monthlyPrice: '',
    renewalDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
  });

  const [payForm, setPayForm] = useState({
    tenantId: '',
    billingPeriod: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
    amount: '',
    method: 'upi',
    status: 'paid',
    transactionRef: '',
    notes: '',
    activateTenant: true,
  });

  const [planForm, setPlanForm] = useState({
    name: '',
    code: '',
    description: '',
    monthlyPrice: '',
    maxFlats: 100,
    isActive: true,
    defaultModules: {
      billing: true,
      gatekeeper: true,
      car_qr: false,
      parking: true,
      razorpay: false,
      helpdesk: true,
      amenities: false,
      community: true,
      reports: false,
    } as SaasModules,
  });

  const load = async () => {
    try {
      const [res, emRes] = await Promise.all([
        api.get<SuperOverview>('/super-admin/overview'),
        api.get<{ emails: EmailLogRow[] }>('/super-admin/emails'),
      ]);
      setData(res.data);
      setEmails(emRes.data.emails);
      if (moduleTenant) {
        const fresh = res.data.tenants.find((t) => t.id === moduleTenant.id) || null;
        setModuleTenant(fresh);
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSeedTenSocieties = async () => {
    setSeedingSample(true);
    try {
      const res = await api.post<{ seeded: boolean; societies: number; totalFlats: number }>(
        '/workspace/seed-10-societies'
      );
      notify(`Loaded ${res.data.societies} societies (${res.data.totalFlats.toLocaleString('en-IN')} total flats)!`);
      load();
    } catch (err) {
      notify(getApiError(err, 'Failed to load sample societies'), 'error');
    } finally {
      setSeedingSample(false);
    }
  };

  const filteredTenants = useMemo(() => {
    if (!data) return [];
    const q = societySearch.trim().toLowerCase();
    return data.tenants.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (planFilter !== 'ALL' && String(t.planId) !== planFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.contactName.toLowerCase().includes(q) ||
        t.contactEmail.toLowerCase().includes(q) ||
        t.contactPhone.toLowerCase().includes(q)
      );
    });
  }, [data, societySearch, statusFilter, planFilter]);

  const filteredPayments = useMemo(() => {
    if (!data) return [];
    const q = paySearch.trim().toLowerCase();
    return data.payments.filter((p) => {
      if (payStatusFilter !== 'ALL' && p.status !== payStatusFilter) return false;
      if (!q) return true;
      return (
        p.tenantName.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q) ||
        (p.transactionRef || '').toLowerCase().includes(q) ||
        p.billingPeriod.toLowerCase().includes(q)
      );
    });
  }, [data, paySearch, payStatusFilter]);

  const openAddTenant = () => {
    const firstPlan = data?.plans[0];
    setEditingTenantId(null);
    setTenantForm({
      name: '',
      city: '',
      state: 'Maharashtra',
      contactName: '',
      contactEmail: '',
      contactPhone: '',
      planId: firstPlan ? String(firstPlan.id) : '',
      status: 'active',
      currentFlats: 100,
      flatsLimit: firstPlan?.maxFlats || 100,
      monthlyPrice: firstPlan ? String(Number(firstPlan.monthlyPrice)) : '',
      renewalDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    });
    setTenantModalOpen(true);
  };

  const openEditTenant = (t: Tenant) => {
    setEditingTenantId(t.id);
    setTenantForm({
      name: t.name,
      city: t.city,
      state: t.state,
      contactName: t.contactName,
      contactEmail: t.contactEmail,
      contactPhone: t.contactPhone,
      planId: String(t.planId),
      status: t.status,
      currentFlats: t.currentFlats,
      flatsLimit: t.flatsLimit,
      monthlyPrice: String(Number(t.monthlyPrice)),
      renewalDate: t.renewalDate || '',
    });
    setTenantModalOpen(true);
  };

  const handleSaveTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...tenantForm,
        planId: Number(tenantForm.planId),
        currentFlats: Number(tenantForm.currentFlats),
        flatsLimit: Number(tenantForm.flatsLimit),
        monthlyPrice: tenantForm.monthlyPrice ? Number(tenantForm.monthlyPrice) : undefined,
      };
      if (editingTenantId) {
        await api.patch(`/super-admin/tenants/${editingTenantId}`, payload);
        notify(`Updated "${tenantForm.name}"!`);
      } else {
        await api.post('/super-admin/tenants', payload);
        notify(`Onboarded "${tenantForm.name}"!`);
      }
      setTenantModalOpen(false);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeleteTenant = async (t: Tenant) => {
    if (!window.confirm(`Delete society "${t.name}" and its SaaS payment history?`)) return;
    try {
      await api.delete(`/super-admin/tenants/${t.id}`);
      notify(`Deleted society "${t.name}"`, 'info');
      setModuleTenant(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleToggleModule = async (tenant: Tenant, key: keyof SaasModules) => {
    const nextVal = !tenant.modulesJson[key];
    try {
      await api.patch(`/super-admin/tenants/${tenant.id}`, { modules: { [key]: nextVal } });
      notify(`${tenant.name}: ${key.replace('_', ' ')} ${nextVal ? 'ON' : 'OFF'}`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openAddPayment = (tenant?: Tenant) => {
    const target = tenant || data?.tenants[0];
    setPayForm({
      tenantId: target ? String(target.id) : '',
      billingPeriod: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
      amount: target ? String(Number(target.monthlyPrice)) : '',
      method: 'upi',
      status: 'paid',
      transactionRef: '',
      notes: '',
      activateTenant: true,
    });
    setPayModalOpen(true);
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/super-admin/payments', {
        ...payForm,
        tenantId: Number(payForm.tenantId),
        amount: Number(payForm.amount),
      });
      notify('SaaS subscription payment recorded!');
      setPayModalOpen(false);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleMarkPaymentStatus = async (p: SaasPayment, status: SaasPayment['status']) => {
    try {
      await api.patch(`/super-admin/payments/${p.id}`, { status });
      notify(`Payment ${p.receiptNumber} marked as ${status}`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeletePayment = async (p: SaasPayment) => {
    if (!window.confirm(`Delete payment record ${p.receiptNumber}?`)) return;
    try {
      await api.delete(`/super-admin/payments/${p.id}`);
      notify(`Deleted payment ${p.receiptNumber}`, 'info');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openAddPlan = () => {
    setEditingPlan(null);
    setPlanForm({
      name: '',
      code: '',
      description: '',
      monthlyPrice: '2999',
      maxFlats: 250,
      isActive: true,
      defaultModules: {
        billing: true,
        gatekeeper: true,
        car_qr: false,
        parking: true,
        razorpay: true,
        helpdesk: true,
        amenities: false,
        community: true,
        reports: false,
      },
    });
    setPlanModalOpen(true);
  };

  const openEditPlan = (p: Plan) => {
    setEditingPlan(p);
    setPlanForm({
      name: p.name,
      code: p.code,
      description: p.description,
      monthlyPrice: String(Number(p.monthlyPrice)),
      maxFlats: p.maxFlats,
      isActive: Boolean(p.isActive),
      defaultModules: {
        billing: true,
        gatekeeper: false,
        car_qr: false,
        parking: false,
        razorpay: false,
        helpdesk: true,
        amenities: false,
        community: true,
        reports: false,
        ...(p.defaultModulesJson || {}),
      },
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: planForm.name,
        code: planForm.code,
        description: planForm.description,
        monthlyPrice: Number(planForm.monthlyPrice),
        maxFlats: Number(planForm.maxFlats),
        isActive: planForm.isActive,
        defaultModules: planForm.defaultModules,
      };
      if (editingPlan) {
        await api.put(`/super-admin/plans/${editingPlan.id}`, payload);
        notify(`Plan "${planForm.name}" updated!`);
      } else {
        await api.post('/super-admin/plans', payload);
        notify(`Plan "${planForm.name}" created!`);
      }
      setPlanModalOpen(false);
      setEditingPlan(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleTogglePlanActive = async (p: Plan) => {
    try {
      const next = !p.isActive;
      await api.put(`/super-admin/plans/${p.id}`, { isActive: next });
      notify(`Plan "${p.name}" ${next ? 'activated' : 'deactivated'}!`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeletePlan = async (p: Plan) => {
    if (!window.confirm(`Delete SaaS plan "${p.name}"?`)) return;
    try {
      await api.delete(`/super-admin/plans/${p.id}`);
      notify(`Deleted plan "${p.name}"`, 'info');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-3xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-950 via-indigo-950 to-slate-900 text-white p-5 sm:p-7 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="absolute -right-12 -top-12 w-64 h-64 rounded-full bg-violet-500/25 blur-3xl pointer-events-none" />
        <div className="relative">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-bold text-violet-200 uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            SocietyMitra • SaaS Super Admin
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-2 tracking-tight">
            Platform Control Plane
          </h1>
          <p className="text-xs sm:text-sm text-indigo-100/85 mt-1">
            Full society CRUD, search, SaaS subscription billing, editable plans, live module toggles & signup emails.
          </p>
        </div>
        <div className="relative flex flex-wrap gap-2 w-full sm:w-auto">
          {data.tenants.length < 10 && (
            <button
              onClick={handleSeedTenSocieties}
              disabled={seedingSample}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs sm:text-sm shadow-md"
            >
              <Sparkles className="w-4 h-4" />
              {seedingSample ? 'Loading...' : 'Load 10 Societies (600 Flats)'}
            </button>
          )}
          <button
            onClick={() => openAddPayment()}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur border border-white/15 text-white font-semibold text-xs sm:text-sm"
          >
            <CreditCard className="w-4 h-4" /> Record Payment
          </button>
          <button
            onClick={openAddTenant}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm shadow-md"
          >
            <Plus className="w-4 h-4" /> Add Society
          </button>
        </div>
      </div>

      {/* Platform KPIs */}
      {section === 'overview' && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiCard
            title="Societies"
            value={data.kpis.totalSocieties}
            trend={`${data.kpis.activeSocieties} active`}
            subtitle={`${data.kpis.trialSocieties} trial • ${data.kpis.suspendedSocieties} suspended`}
            icon={Building2}
            tone="indigo"
          />
          <KpiCard
            title="Platform MRR"
            value={formatINR(data.kpis.mrr)}
            subtitle={`ARR: ${formatINR(data.kpis.arr)}`}
            icon={TrendingUp}
            tone="emerald"
          />
          <KpiCard
            title="SaaS Collected"
            value={formatINR(data.kpis.totalSaasCollected)}
            subtitle={`Pending: ${formatINR(data.kpis.totalSaasPending)}`}
            icon={CreditCard}
            tone="sky"
          />
          <KpiCard
            title="Managed Flats"
            value={data.kpis.totalManagedFlats.toLocaleString('en-IN')}
            subtitle={`${emails.length} signup email alerts`}
            icon={Layers}
            tone="amber"
          />
        </div>
      )}

      {/* ==================== TAB 1: SOCIETIES ==================== */}
      {tab === 'societies' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={societySearch}
                onChange={(e) => setSocietySearch(e.target.value)}
                placeholder="Search society, city, admin name, email..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
              />
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                className="shrink-0 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
              >
                <option value="ALL">All Plans</option>
                {data.plans.map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.name}</option>
                ))}
              </select>
              {['ALL', 'active', 'trial', 'suspended'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>
          </div>

          <section className="saas-card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTenants.map((t) => {
                const enabledCount = MODULE_LABELS.filter((m) => t.modulesJson[m.key]).length;
                return (
                  <div key={t.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{t.name}</p>
                        <p className="text-xs text-slate-500">
                          {t.city}, {t.state} • {t.currentFlats}/{t.flatsLimit} flats • {t.planName} ({formatINR(t.monthlyPrice)}/mo)
                        </p>
                      </div>
                      <StatusBadge
                        status={t.status === 'suspended' ? 'overdue' : t.status === 'trial' ? 'pending' : 'active'}
                        label={t.status}
                      />
                    </div>
                    <p className="text-xs text-slate-500">
                      {t.contactName} • {t.contactEmail}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setModuleTenant(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Modules ({enabledCount}/9)
                      </button>
                      <button
                        onClick={() => openEditTenant(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        onClick={() => openAddPayment(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-semibold"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Pay
                      </button>
                      <button
                        onClick={() => handleDeleteTenant(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-600 border border-rose-200 dark:border-rose-800 text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filteredTenants.length === 0 && (
                <p className="p-6 text-center text-xs text-slate-500">No societies match your search.</p>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Society</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Flats</th>
                    <th className="px-4 py-3">Modules</th>
                    <th className="px-4 py-3">Renewal</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTenants.map((t) => {
                    const enabledCount = MODULE_LABELS.filter((m) => t.modulesJson[m.key]).length;
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900 dark:text-white">{t.name}</p>
                          <p className="text-xs text-slate-500">{t.city}, {t.state}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-semibold">{t.contactName}</p>
                          <p className="text-slate-500">{t.contactEmail}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{t.planName}</span>
                          <p className="text-xs text-slate-500 tabular-nums">{formatINR(t.monthlyPrice)}/mo</p>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums">
                          <strong>{t.currentFlats}</strong> / {t.flatsLimit}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <button
                            onClick={() => setModuleTenant(t)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-bold"
                          >
                            {enabledCount}/9 ON
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs">{formatDate(t.renewalDate)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={t.status === 'suspended' ? 'overdue' : t.status === 'trial' ? 'pending' : 'active'}
                            label={t.status}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => openEditTenant(t)}
                              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                              title="Edit society"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openAddPayment(t)}
                              className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-emerald-600"
                              title="Record SaaS payment"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteTenant(t)}
                              className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600"
                              title="Delete society"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTenants.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">
                        No societies match your search/filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 2: SAAS PAYMENTS ==================== */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
              <div className="relative flex-1 sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Search receipt, society, txn ref..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {['ALL', 'paid', 'pending', 'overdue'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setPayStatusFilter(st)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold capitalize ${
                      payStatusFilter === st
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={() => openAddPayment()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
            >
              <Plus className="w-4 h-4" /> Record SaaS Payment
            </button>
          </div>

          <section className="saas-card overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPayments.map((p) => (
                <div key={p.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{p.tenantName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {p.receiptNumber} • {p.billingPeriod}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-bold text-base tabular-nums">
                      {formatINR(p.amount)}{' '}
                      <span className="text-[10px] font-sans font-normal uppercase text-slate-500">
                        ({p.method})
                      </span>
                    </span>
                    <div className="flex gap-1.5">
                      {p.status !== 'paid' && (
                        <button
                          onClick={() => handleMarkPaymentStatus(p, 'paid')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" /> Mark Paid
                        </button>
                      )}
                      <button
                        onClick={() => handleDeletePayment(p)}
                        className="p-1.5 rounded-lg text-rose-600 border border-rose-200 dark:border-rose-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Receipt #</th>
                    <th className="px-4 py-3">Society</th>
                    <th className="px-4 py-3">Plan / Period</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Method / Ref</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.receiptNumber}</td>
                      <td className="px-4 py-3 font-semibold">{p.tenantName}</td>
                      <td className="px-4 py-3 text-xs">{p.planName} • {p.billingPeriod}</td>
                      <td className="px-4 py-3 font-bold tabular-nums">{formatINR(p.amount)}</td>
                      <td className="px-4 py-3 text-xs uppercase">
                        {p.method}{' '}
                        <span className="font-mono text-slate-500 normal-case">{p.transactionRef || ''}</span>
                      </td>
                      <td className="px-4 py-3 text-xs">{formatDateTime(p.paidAt)}</td>
                      <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status !== 'paid' && (
                            <button
                              onClick={() => handleMarkPaymentStatus(p, 'paid')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            onClick={() => handleDeletePayment(p)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 3: PLANS ==================== */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-500">
              Inactive plans are hidden automatically from the public <code>/register-rwa</code> signup page.
            </p>
            <button
              onClick={openAddPlan}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add New Plan
            </button>
          </div>

          <section className="grid gap-4 md:grid-cols-3">
            {data.planDistribution.map((p) => (
              <div
                key={p.id}
                className={`saas-card p-6 flex flex-col justify-between space-y-4 transition-opacity ${
                  p.isActive ? '' : 'opacity-70 border-dashed'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-extrabold">{p.name}</h2>
                      <p className="font-mono text-[10px] text-slate-400 uppercase">{p.code}</p>
                    </div>
                    <StatusBadge
                      status={p.isActive ? 'active' : 'closed'}
                      label={p.isActive ? 'Active' : 'Inactive'}
                    />
                  </div>
                  <p className="mt-2 font-display text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(p.monthlyPrice)}
                    <span className="text-xs font-medium text-slate-500"> / mo</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Up to <strong>{p.maxFlats.toLocaleString('en-IN')}</strong> flats •{' '}
                    <strong>{p.tenantCount}</strong> {p.tenantCount === 1 ? 'society' : 'societies'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                    {p.description}
                  </p>
                  {p.defaultModulesJson && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {MODULE_LABELS.filter((m) => p.defaultModulesJson?.[m.key]).map((m) => (
                        <span
                          key={m.key}
                          className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                        >
                          {m.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => openEditPlan(p)}
                    className="flex-1 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:border-indigo-500 text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    onClick={() => handleTogglePlanActive(p)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 ${
                      p.isActive
                        ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    onClick={() => handleDeletePlan(p)}
                    className="p-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    title="Delete plan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* ==================== TAB 4: EMAIL ALERTS ==================== */}
      {tab === 'emails' && (
        <section className="saas-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <MailCheck className="w-5 h-5 text-indigo-600" />
              Registration Email Notifications ({emails.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every new RWA signup sends an email alert to Super Admin (previews saved here when SMTP isn't configured).
            </p>
          </div>
          {emails.length === 0 ? (
            <p className="text-xs text-slate-500 p-8 text-center">No registration alerts yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {emails.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => setSelectedEmail(em)}
                  className="w-full text-left p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{em.subject}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      To: <span className="font-mono">{em.toEmail}</span> • {formatDateTime(em.createdAt)}
                    </p>
                  </div>
                  <StatusBadge
                    status={em.status === 'sent' ? 'active' : em.status === 'failed' ? 'overdue' : 'pending'}
                    label={em.status.replace('_', ' ')}
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== MODALS ==================== */}
      <Modal
        open={tenantModalOpen}
        onClose={() => setTenantModalOpen(false)}
        title={editingTenantId ? 'Edit Housing Society' : 'Add New Housing Society'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveTenant} className="space-y-3">
          <input
            required
            placeholder="Society Name"
            value={tenantForm.name}
            onChange={(e) => setTenantForm({ ...tenantForm, name: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="City"
              value={tenantForm.city}
              onChange={(e) => setTenantForm({ ...tenantForm, city: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder="State"
              value={tenantForm.state}
              onChange={(e) => setTenantForm({ ...tenantForm, state: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <input
            required
            placeholder="RWA Admin / Contact Name"
            value={tenantForm.contactName}
            onChange={(e) => setTenantForm({ ...tenantForm, contactName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="email"
              required
              placeholder="Admin Email"
              value={tenantForm.contactEmail}
              onChange={(e) => setTenantForm({ ...tenantForm, contactEmail: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder="Phone"
              value={tenantForm.contactPhone}
              onChange={(e) => setTenantForm({ ...tenantForm, contactPhone: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={tenantForm.planId}
              onChange={(e) => {
                const chosen = data.plans.find((p) => String(p.id) === e.target.value);
                setTenantForm({
                  ...tenantForm,
                  planId: e.target.value,
                  monthlyPrice: chosen ? String(Number(chosen.monthlyPrice)) : tenantForm.monthlyPrice,
                  flatsLimit: chosen ? chosen.maxFlats : tenantForm.flatsLimit,
                });
              }}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {data.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatINR(p.monthlyPrice)}/mo)
                </option>
              ))}
            </select>
            <select
              value={tenantForm.status}
              onChange={(e) => setTenantForm({ ...tenantForm, status: e.target.value as Tenant['status'] })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="active">Active</option>
              <option value="trial">Trial</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="text-[11px] font-medium">
              Current Flats
              <input
                type="number"
                value={tenantForm.currentFlats}
                onChange={(e) => setTenantForm({ ...tenantForm, currentFlats: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-[11px] font-medium">
              Flats Limit
              <input
                type="number"
                value={tenantForm.flatsLimit}
                onChange={(e) => setTenantForm({ ...tenantForm, flatsLimit: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-[11px] font-medium">
              Price (₹/mo)
              <input
                type="number"
                value={tenantForm.monthlyPrice}
                onChange={(e) => setTenantForm({ ...tenantForm, monthlyPrice: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <label className="block text-[11px] font-medium">
            Renewal Date
            <input
              type="date"
              value={tenantForm.renewalDate}
              onChange={(e) => setTenantForm({ ...tenantForm, renewalDate: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
          >
            {editingTenantId ? 'Save Society Changes' : 'Create Society Tenant'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(moduleTenant)}
        onClose={() => setModuleTenant(null)}
        title={`Modules — ${moduleTenant?.name || ''}`}
        subtitle="Toggle SaaS modules live for this society"
        maxWidth="max-w-lg"
      >
        {moduleTenant && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {MODULE_LABELS.map((m) => {
                const enabled = Boolean(moduleTenant.modulesJson[m.key]);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => handleToggleModule(moduleTenant, m.key)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                      enabled
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-600 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-400'
                    }`}
                  >
                    <span>{m.label}</span>
                    <CheckCircle2 className={`w-4 h-4 ${enabled ? 'text-emerald-600' : 'opacity-25'}`} />
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setModuleTenant(null)}
              className="w-full py-2 rounded-xl bg-slate-900 dark:bg-white dark:text-slate-900 text-white text-xs font-bold"
            >
              Done
            </button>
          </div>
        )}
      </Modal>

      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record SaaS Subscription Payment">
        <form onSubmit={handleCreatePayment} className="space-y-3">
          <select
            required
            value={payForm.tenantId}
            onChange={(e) => {
              const chosen = data.tenants.find((t) => String(t.id) === e.target.value);
              setPayForm({
                ...payForm,
                tenantId: e.target.value,
                amount: chosen ? String(Number(chosen.monthlyPrice)) : payForm.amount,
              });
            }}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {data.tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.planName} — {formatINR(t.monthlyPrice)})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="Billing Period (e.g., Jan 2027)"
              value={payForm.billingPeriod}
              onChange={(e) => setPayForm({ ...payForm, billingPeriod: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="number"
              required
              placeholder="Amount (₹)"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="upi">UPI</option>
              <option value="netbanking">NetBanking</option>
              <option value="card">Card</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>
            <select
              value={payForm.status}
              onChange={(e) => setPayForm({ ...payForm, status: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>
          <input
            placeholder="Transaction Reference / UTR (optional)"
            value={payForm.transactionRef}
            onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            placeholder="Notes (optional)"
            value={payForm.notes}
            onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={payForm.activateTenant}
              onChange={(e) => setPayForm({ ...payForm, activateTenant: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Activate society automatically if marked Paid
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Save SaaS Payment
          </button>
        </form>
      </Modal>

      <Modal
        open={planModalOpen}
        onClose={() => {
          setPlanModalOpen(false);
          setEditingPlan(null);
        }}
        title={editingPlan ? `Edit Plan — ${editingPlan.name}` : 'Create New SaaS Plan'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSavePlan} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Plan Name *
              <input
                required
                placeholder="e.g., Pro Plus"
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              Plan Code
              <input
                disabled={Boolean(editingPlan)}
                placeholder="auto if blank"
                value={planForm.code}
                onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold">
            Description
            <textarea
              rows={2}
              placeholder="What's included in this plan..."
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Monthly Price (₹) *
              <input
                type="number"
                min={0}
                required
                value={planForm.monthlyPrice}
                onChange={(e) => setPlanForm({ ...planForm, monthlyPrice: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              Max Flats *
              <input
                type="number"
                min={1}
                required
                value={planForm.maxFlats}
                onChange={(e) => setPlanForm({ ...planForm, maxFlats: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-500 mb-2">Default Included Modules</p>
            <div className="grid grid-cols-3 gap-2">
              {MODULE_LABELS.map((m) => {
                const enabled = Boolean(planForm.defaultModules[m.key]);
                return (
                  <button
                    type="button"
                    key={m.key}
                    onClick={() =>
                      setPlanForm({
                        ...planForm,
                        defaultModules: {
                          ...planForm.defaultModules,
                          [m.key]: !enabled,
                        },
                      })
                    }
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl border text-[11px] font-semibold ${
                      enabled
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-600 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-400'
                    }`}
                  >
                    <span>{m.label}</span>
                    <CheckCircle2 className={`w-3.5 h-3.5 ${enabled ? 'text-emerald-600' : 'opacity-25'}`} />
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={planForm.isActive}
              onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })}
              className="rounded text-emerald-600"
            />
            Plan is Active (visible on public RWA signup page)
          </label>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold"
          >
            {editingPlan ? 'Update SaaS Plan' : 'Create SaaS Plan'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedEmail)}
        onClose={() => setSelectedEmail(null)}
        title={selectedEmail?.subject || 'Email Preview'}
        subtitle={selectedEmail ? `To: ${selectedEmail.toEmail} • ${formatDateTime(selectedEmail.createdAt)}` : ''}
      >
        {selectedEmail && (
          <pre className="whitespace-pre-wrap text-xs font-mono bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 leading-relaxed">
            {selectedEmail.bodyText}
          </pre>
        )}
      </Modal>
    </div>
  );
}
