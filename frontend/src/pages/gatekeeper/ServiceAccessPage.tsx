import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ShieldCheck,
  ShieldAlert,
  Plus,
  Search,
  Download,
  QrCode,
  LogIn,
  LogOut,
  Ban,
  RotateCcw,
  Trash2,
  Truck,
  UserCheck,
  CarFront,
  Wrench,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../api/client';
import { createRecord } from '../../firebase/store';
import {
  createExtRecord,
  deleteExtRecord,
  listExtRecords,
  updateExtRecord,
} from '../../firebase/enterpriseStore';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { EmptyState } from '../../components/EmptyState';
import {
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_LABEL,
  exportAccessPassesCsv,
  generateSecurePassCode,
  parseAllowedFlats,
  validateAccessPassInput,
  verifyPassEntry,
  type AccessPassStatus,
  type ServiceAccessPass,
  type ServiceCategory,
} from '../../utils/serviceAccess';

type StoredPass = ServiceAccessPass & { serviceRole?: ServiceCategory; category: any };

function mapStoredPass(raw: Record<string, any>): ServiceAccessPass {
  const role: ServiceCategory = SERVICE_CATEGORIES.some((c) => c.key === raw.serviceRole)
    ? raw.serviceRole
    : 'delivery_agent';
  return {
    id: Number(raw.id),
    passCode: String(raw.passCode || `SVC-${raw.id}`),
    category: role,
    fullName: String(raw.fullName || raw.title || 'Service Visitor'),
    phone: String(raw.phone || ''),
    company: String(raw.company || ''),
    allowedFlats: Array.isArray(raw.allowedFlats) ? raw.allowedFlats : ['ALL'],
    vehicleNumber: raw.vehicleNumber ? String(raw.vehicleNumber) : '',
    validFrom: String(raw.validFrom || '06:00'),
    validUntil: String(raw.validUntil || '22:00'),
    expiresAt: String(raw.expiresAt || '2027-12-31'),
    idVerified: Boolean(raw.idVerified),
    status: (raw.status || 'active') as AccessPassStatus,
    isInside: Boolean(raw.isInside),
    lastEntryAt: raw.lastEntryAt || null,
    lastExitAt: raw.lastExitAt || null,
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

export function ServiceAccessPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canVerify = user?.role === 'admin' || user?.role === 'super_admin' || user?.role === 'gatekeeper';
  const canAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const [passes, setPasses] = useState<ServiceAccessPass[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<ServiceCategory | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<AccessPassStatus | 'inside' | 'ALL'>('ALL');

  // Gate verification input
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyFlat, setVerifyFlat] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    pass: ServiceAccessPass | null;
    allowed: boolean;
    decision: 'ALLOW' | 'DENY';
    reason: string;
  } | null>(null);

  // Modals
  const [openCreate, setOpenCreate] = useState(false);
  const [qrPass, setQrPass] = useState<ServiceAccessPass | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<ServiceAccessPass | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const defaultExpiry = new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0];
  const [form, setForm] = useState({
    category: 'delivery_agent' as ServiceCategory,
    fullName: '',
    phone: '',
    company: '',
    allowedFlatsRaw: user?.role === 'resident' && user.flatNumber ? user.flatNumber : 'ALL',
    vehicleNumber: '',
    validFrom: '06:00',
    validUntil: '22:00',
    expiresAt: defaultExpiry,
    idVerified: true,
  });

  const logAction = async (action: string, entityId: number | null, summary: string) => {
    try {
      await createRecord('auditLogs', {
        actorName: user?.name || user?.email || 'Security User',
        actorRole: user?.role || 'gatekeeper',
        action,
        entityType: 'service_access',
        entityId,
        summary,
        ipAddress: 'client-web',
      });
    } catch {
      // non-fatal
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const raw = await listExtRecords<StoredPass>('sm_ext_access_pass');
      const mapped = raw.map(mapStoredPass).sort((a, b) => b.id - a.id);
      setPasses(mapped);
    } catch {
      notify('Could not load service access passes.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return passes.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (statusFilter === 'inside' && !p.isInside) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'inside' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.passCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.allowedFlats.join(' ').toLowerCase().includes(q) ||
        (p.vehicleNumber || '').toLowerCase().includes(q)
      );
    });
  }, [passes, search, catFilter, statusFilter]);

  const counts = useMemo(
    () => ({
      delivery_agent: passes.filter((p) => p.category === 'delivery_agent').length,
      maid: passes.filter((p) => p.category === 'maid').length,
      driver: passes.filter((p) => p.category === 'driver').length,
      vendor: passes.filter((p) => p.category === 'vendor').length,
      inside: passes.filter((p) => p.isInside).length,
      restricted: passes.filter((p) => p.status === 'blocked' || p.status === 'revoked').length,
    }),
    [passes]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateAccessPassInput(form);
    if (!check.valid) {
      setFormErrors(check.errors);
      notify(Object.values(check.errors)[0] || 'Please fix highlighted fields.', 'error');
      return;
    }
    setFormErrors({});
    try {
      const passCode = generateSecurePassCode(form.category);
      const allowedFlats = parseAllowedFlats(
        user?.role === 'resident' && user.flatNumber ? user.flatNumber : form.allowedFlatsRaw
      );
      const created = await createExtRecord('sm_ext_access_pass', `${form.fullName.trim()} (${passCode})`, {
        passCode,
        serviceRole: form.category,
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        company: form.company.trim() || SERVICE_CATEGORY_LABEL[form.category],
        allowedFlats,
        vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
        validFrom: form.validFrom,
        validUntil: form.validUntil,
        expiresAt: form.expiresAt,
        idVerified: canVerify ? form.idVerified : false,
        status: canVerify ? 'active' : 'pending',
        isInside: false,
        lastEntryAt: null,
        lastExitAt: null,
      });
      await logAction(
        'SERVICE_PASS_ISSUED',
        created.id,
        `Issued ${SERVICE_CATEGORY_LABEL[form.category]} pass ${passCode} for ${form.fullName.trim()} (${allowedFlats.join(', ')})`
      );
      notify(`Pass ${passCode} issued for ${form.fullName.trim()}.`);
      setOpenCreate(false);
      setForm({
        category: 'delivery_agent',
        fullName: '',
        phone: '',
        company: '',
        allowedFlatsRaw: user?.role === 'resident' && user.flatNumber ? user.flatNumber : 'ALL',
        vehicleNumber: '',
        validFrom: '06:00',
        validUntil: '22:00',
        expiresAt: defaultExpiry,
        idVerified: true,
      });
      load();
    } catch {
      notify('Could not issue access pass.', 'error');
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = verifyCode.trim().toUpperCase();
    if (!code) {
      notify('Enter a pass code to verify.', 'error');
      return;
    }
    const found = passes.find((p) => p.passCode.toUpperCase() === code) || null;
    const result = verifyPassEntry(found, { flatNumber: verifyFlat });
    setVerifyResult({ pass: found, ...result });
    await logAction(
      result.allowed ? 'SERVICE_ENTRY_VERIFIED' : 'SERVICE_ENTRY_DENIED',
      found?.id ?? null,
      `Gate check for ${code}${verifyFlat ? ` (Flat ${verifyFlat.toUpperCase()})` : ''}: ${result.decision} — ${result.reason}`
    );
    notify(result.reason, result.allowed ? 'success' : 'error');
  };

  const handleToggleEntry = async (pass: ServiceAccessPass) => {
    const nextInside = !pass.isInside;
    if (nextInside) {
      const check = verifyPassEntry(pass);
      if (!check.allowed) {
        notify(check.reason, 'error');
        await logAction('SERVICE_ENTRY_DENIED', pass.id, check.reason);
        return;
      }
    }
    const nowIso = new Date().toISOString();
    await updateExtRecord(pass.id, {
      isInside: nextInside,
      ...(nextInside ? { lastEntryAt: nowIso } : { lastExitAt: nowIso }),
    });
    await logAction(
      nextInside ? 'SERVICE_CHECK_IN' : 'SERVICE_CHECK_OUT',
      pass.id,
      `${pass.fullName} (${pass.passCode}) ${nextInside ? 'entered' : 'exited'} society gate`
    );
    notify(`${pass.fullName} checked ${nextInside ? 'IN' : 'OUT'}.`);
    load();
  };

  const handleSetStatus = async (pass: ServiceAccessPass, next: AccessPassStatus) => {
    await updateExtRecord(pass.id, {
      status: next,
      ...(next === 'blocked' || next === 'revoked' ? { isInside: false } : {}),
    });
    await logAction(`SERVICE_PASS_${next.toUpperCase()}`, pass.id, `${pass.fullName} (${pass.passCode}) → ${next}`);
    notify(`${pass.fullName} marked as ${next}.`, next === 'active' ? 'success' : 'info');
    load();
  };

  const handleOpenQr = async (pass: ServiceAccessPass) => {
    setQrPass(pass);
    try {
      const payload = JSON.stringify({
        type: 'SM_SERVICE_PASS',
        code: pass.passCode,
        role: pass.category,
        flats: pass.allowedFlats,
        exp: pass.expiresAt,
      });
      const url = await QRCode.toDataURL(payload, {
        width: 320,
        margin: 2,
        color: { dark: '#0f2747', light: '#ffffff' },
      });
      setQrDataUrl(url);
    } catch {
      setQrDataUrl('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteExtRecord(deleteTarget.id);
    await logAction('SERVICE_PASS_DELETED', deleteTarget.id, `Deleted pass ${deleteTarget.passCode}`);
    notify(`Deleted pass ${deleteTarget.passCode}.`, 'info');
    setDeleteTarget(null);
    load();
  };

  const handleExportCsv = () => {
    const csv = exportAccessPassesCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'societymitra-service-access-passes.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Exported ${filtered.length} access passes to CSV.`);
  };

  const categoryIcon = (cat: ServiceCategory) => {
    if (cat === 'delivery_agent') return Truck;
    if (cat === 'maid') return UserCheck;
    if (cat === 'driver') return CarFront;
    return Wrench;
  };

  const badgeStatus = (p: ServiceAccessPass) => {
    if (p.status === 'blocked' || p.status === 'revoked') return 'overdue';
    if (p.status === 'pending') return 'pending';
    return 'active';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Gate & Perimeter Security
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white mt-0.5">
            Secure Service Access Passes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Issue time-bound, flat-scoped QR passes with instant entry verification and revocation for delivery agents, maids, drivers, and vendors.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Issue Pass
          </button>
        </div>
      </div>

      {/* Category Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { label: 'Delivery Agents', count: counts.delivery_agent, key: 'delivery_agent' as const },
          { label: 'Maids / Help', count: counts.maid, key: 'maid' as const },
          { label: 'Drivers', count: counts.driver, key: 'driver' as const },
          { label: 'Vendors', count: counts.vendor, key: 'vendor' as const },
          { label: 'Inside Gate', count: counts.inside, key: 'inside' as const },
          { label: 'Blocked / Revoked', count: counts.restricted, key: 'blocked' as const },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              if (item.key === 'inside') {
                setCatFilter('ALL');
                setStatusFilter(statusFilter === 'inside' ? 'ALL' : 'inside');
              } else if (item.key === 'blocked') {
                setCatFilter('ALL');
                setStatusFilter(statusFilter === 'blocked' ? 'ALL' : 'blocked');
              } else {
                setStatusFilter('ALL');
                setCatFilter(catFilter === item.key ? 'ALL' : item.key);
              }
            }}
            className="saas-card p-3.5 text-left hover:border-emerald-500 transition-colors"
          >
            <p className="text-[11px] font-medium text-slate-500 truncate">{item.label}</p>
            <p className="font-display text-2xl font-bold text-[#0f2747] dark:text-white tabular-nums mt-0.5">
              {item.count}
            </p>
          </button>
        ))}
      </div>

      {/* Instant Gate Pass Verification Console */}
      {canVerify && (
        <section className="rounded-2xl bg-[#0f2747] text-white p-5 space-y-4 shadow-lg">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display text-base font-bold">Instant Gate Verification</h2>
          </div>
          <form onSubmit={handleVerify} className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3">
            <input
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Enter Pass Code (e.g., DLV-AB23CD)"
              className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
            <input
              value={verifyFlat}
              onChange={(e) => setVerifyFlat(e.target.value)}
              placeholder="Flat # (optional)"
              className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-emerald-400"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold whitespace-nowrap"
            >
              Verify Entry
            </button>
          </form>

          {verifyResult && (
            <div
              className={`rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm ${
                verifyResult.allowed
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
                  : 'bg-rose-500/20 border border-rose-400/50 text-rose-100'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {verifyResult.allowed ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-bold">{verifyResult.decision === 'ALLOW' ? 'ACCESS GRANTED' : 'ACCESS DENIED'}</p>
                  <p className="text-xs opacity-95">{verifyResult.reason}</p>
                </div>
              </div>
              {verifyResult.allowed && verifyResult.pass && (
                <button
                  type="button"
                  onClick={() => handleToggleEntry(verifyResult.pass!)}
                  className="px-3.5 py-1.5 rounded-lg bg-white text-[#0f2747] text-xs font-bold"
                >
                  {verifyResult.pass.isInside ? 'Check Out' : 'Check In Now'}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search & Filters */}
      <section className="saas-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, pass code, company, flat..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as ServiceCategory | 'ALL')}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="ALL">All Roles</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AccessPassStatus | 'inside' | 'ALL')}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="ALL">All Statuses</option>
            <option value="active">Active</option>
            <option value="inside">Inside Gate</option>
            <option value="pending">Pending Approval</option>
            <option value="revoked">Revoked</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
      </section>

      {/* Passes List */}
      <section className="saas-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 animate-pulse">Loading access passes...</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ShieldAlert}
            title="No service access passes found"
            description="Issue verified passes for delivery agents, maids, drivers, and vendors to enforce secure gate entry."
            action={
              <button
                type="button"
                onClick={() => setOpenCreate(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Issue First Pass
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Pass Code</th>
                  <th className="px-4 py-3 whitespace-nowrap">Person & Role</th>
                  <th className="px-4 py-3 whitespace-nowrap">Authorized Flats</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hours & Expiry</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => {
                  const Icon = categoryIcon(p.category);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-[#0f2747] dark:text-emerald-400 whitespace-nowrap">
                        {p.passCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0f2747] dark:text-slate-200 shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{p.fullName}</p>
                            <p className="text-xs text-slate-500">
                              {SERVICE_CATEGORY_LABEL[p.category]} · {p.company || p.phone}
                              {p.idVerified ? ' · ID Verified' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {p.allowedFlats.join(', ')}
                        {p.vehicleNumber && (
                          <span className="block font-mono text-slate-500">{p.vehicleNumber}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {p.validFrom}–{p.validUntil}
                        <span className="block text-slate-400">Exp: {p.expiresAt}</span>
                        {p.isInside && p.lastEntryAt && (
                          <span className="block text-emerald-700 dark:text-emerald-400 font-medium">
                            In: {formatDateTime(p.lastEntryAt)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge
                          status={badgeStatus(p)}
                          label={p.isInside ? 'Inside Gate' : p.status}
                        />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="View QR Pass"
                            onClick={() => handleOpenQr(p)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                          {canVerify && p.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleToggleEntry(p)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white ${
                                p.isInside
                                  ? 'bg-slate-700 hover:bg-slate-800'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              }`}
                            >
                              {p.isInside ? <LogOut className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
                              {p.isInside ? 'Out' : 'In'}
                            </button>
                          )}
                          {canAdmin && p.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleSetStatus(p, 'active')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Approve
                            </button>
                          )}
                          {canVerify && p.status === 'active' && (
                            <button
                              type="button"
                              title="Block individual"
                              onClick={() => handleSetStatus(p, 'blocked')}
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                          {canAdmin && (p.status === 'blocked' || p.status === 'revoked') && (
                            <button
                              type="button"
                              title="Restore pass"
                              onClick={() => handleSetStatus(p, 'active')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          {canAdmin && (
                            <button
                              type="button"
                              aria-label={`Delete ${p.fullName}`}
                              onClick={() => setDeleteTarget(p)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Issue Pass Modal */}
      <Modal
        open={openCreate}
        onClose={() => setOpenCreate(false)}
        title="Issue Secure Service Access Pass"
        subtitle="Creates a time-bound, revocable QR pass logged in the security audit trail."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Service Category *
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Full Name *
              <input
                required
                placeholder="Full name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.fullName && <span className="text-[11px] text-rose-600">{formErrors.fullName}</span>}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Mobile Number *
              <input
                required
                type="tel"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.phone && <span className="text-[11px] text-rose-600">{formErrors.phone}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Company / Employer
              <input
                placeholder="e.g., Swiggy, Amazon, Private Driver"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Authorized Flats (comma-separated or ALL)
              <input
                value={form.allowedFlatsRaw}
                onChange={(e) => setForm({ ...form, allowedFlatsRaw: e.target.value })}
                placeholder="A-101, A-102 or ALL"
                disabled={user?.role === 'resident'}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase disabled:opacity-60"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Vehicle Number (optional)
              <input
                value={form.vehicleNumber}
                onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })}
                placeholder="MH12AB1234"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Allowed From
              <input
                type="time"
                value={form.validFrom}
                onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Allowed Until
              <input
                type="time"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Expiry Date *
              <input
                type="date"
                required
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          {canVerify && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.idVerified}
                onChange={(e) => setForm({ ...form, idVerified: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              ID / Background Verified by Society Security
            </label>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            {canVerify ? 'Issue Verified Access Pass' : 'Request Security Approval'}
          </button>
        </form>
      </Modal>

      {/* QR Pass Preview Modal */}
      <Modal
        open={Boolean(qrPass)}
        onClose={() => setQrPass(null)}
        title={`Gate Pass · ${qrPass?.passCode || ''}`}
        maxWidth="max-w-sm"
      >
        {qrPass && (
          <div className="text-center space-y-4">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white inline-block mx-auto">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`QR Pass for ${qrPass.fullName}`} className="w-52 h-52 mx-auto" />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>
            <div>
              <p className="font-bold text-lg text-[#0f2747] dark:text-white">{qrPass.fullName}</p>
              <p className="text-xs text-slate-500">
                {SERVICE_CATEGORY_LABEL[qrPass.category]} · {qrPass.company}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Flats: <strong>{qrPass.allowedFlats.join(', ')}</strong> · Hours: {qrPass.validFrom}–{qrPass.validUntil}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">Valid until {qrPass.expiresAt}</p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-bold no-print"
            >
              Print Gate Pass
            </button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Access Pass"
        message={`Permanently delete service access pass ${deleteTarget?.passCode || ''} for "${deleteTarget?.fullName || ''}"?`}
        confirmLabel="Delete Pass"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
