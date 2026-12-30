import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  FileText,
  CreditCard,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Sparkles,
  IndianRupee,
  AlertCircle,
  Paperclip,
  Printer,
  Pencil,
  Trash2,
  Eye,
} from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { KpiCard } from '../../components/KpiCard';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { VendorBillDetailModal } from '../../components/VendorBillDetailModal';

interface VendorSummary {
  totalVendors: number;
  activeVendors: number;
  totalBills: number;
  totalBilled: number;
  totalPaid: number;
  totalOutstanding: number;
  pendingApprovalCount: number;
  overdueBillsCount: number;
  paymentCount: number;
}

interface Vendor {
  id: number;
  name: string;
  serviceCategory: string;
  contactPerson: string;
  phone: string;
  email: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  ifscCode: string | null;
  upiId: string | null;
  contractEnd: string | null;
  monthlyFee: string;
  status: string;
  billCount: number;
  billedTotal: number;
  paidTotal: number;
  pendingDue: number;
}

interface VendorBill {
  id: number;
  vendorId: number;
  vendorName: string;
  vendorCategory: string;
  billNumber: string;
  category: string;
  billingPeriod: string | null;
  description: string;
  subtotal: string;
  gstAmount: string;
  tdsAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  billDate: string;
  dueDate: string;
  status: string;
  isOverdue: boolean;
  itemCount?: number;
  attachmentUrl: string | null;
  journalEntryId: number | null;
}

interface VendorPayment {
  id: number;
  voucherNumber: string;
  billId: number;
  billNumber: string;
  billingPeriod: string | null;
  vendorId: number;
  vendorName: string;
  category: string;
  amount: string;
  paymentMethod: string;
  paymentDate: string;
  referenceNo: string | null;
  notes: string | null;
  journalEntryId: number | null;
}

const emptyVendorForm = {
  name: '',
  serviceCategory: 'Security',
  contactPerson: '',
  phone: '',
  email: '',
  gstNumber: '',
  panNumber: '',
  bankName: '',
  bankAccountNo: '',
  ifscCode: '',
  upiId: '',
  contractEnd: '',
  monthlyFee: '',
  status: 'active',
};

export function VendorsPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState<'bills' | 'vendors' | 'payments'>('bills');
  const [summary, setSummary] = useState<VendorSummary | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [bills, setBills] = useState<VendorBill[]>([]);
  const [payments, setPayments] = useState<VendorPayment[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState<number | null>(null);
  const [vendorForm, setVendorForm] = useState(emptyVendorForm);

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [billForm, setBillForm] = useState({
    vendorId: '',
    billNumber: '',
    category: 'security',
    billingPeriod: 'Dec 2026',
    description: '',
    subtotal: '',
    gstAmount: '',
    tdsAmount: '',
    billDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
  });

  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    gstPercent: 18,
    tdsPercent: 2,
  });

  const [payBill, setPayBill] = useState<VendorBill | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentMethod: 'neft',
    paymentDate: new Date().toISOString().slice(0, 10),
    referenceNo: '',
    notes: '',
  });

  const [voucherPayment, setVoucherPayment] = useState<VendorPayment | null>(null);
  const [viewBillId, setViewBillId] = useState<number | null>(null);

  const loadAll = async () => {
    try {
      const [s, v, b, p] = await Promise.all([
        api.get<VendorSummary>('/vendors/summary'),
        api.get<{ vendors: Vendor[] }>('/vendors'),
        api.get<{ bills: VendorBill[] }>('/vendors/bills'),
        api.get<{ payments: VendorPayment[] }>('/vendors/payments'),
      ]);
      setSummary(s.data);
      setVendors(v.data.vendors);
      setBills(b.data.bills);
      setPayments(p.data.payments);
      if (v.data.vendors[0] && !billForm.vendorId) {
        setBillForm((prev) => ({ ...prev, vendorId: String(v.data.vendors[0].id) }));
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const q = search.trim().toLowerCase();

  const filteredBills = useMemo(
    () =>
      bills.filter((b) => {
        if (statusFilter === 'overdue' && !b.isOverdue) return false;
        if (statusFilter !== 'all' && statusFilter !== 'overdue' && b.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          b.billNumber.toLowerCase().includes(q) ||
          b.vendorName.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          (b.billingPeriod || '').toLowerCase().includes(q)
        );
      }),
    [bills, statusFilter, q]
  );

  const filteredVendors = useMemo(
    () =>
      vendors.filter((v) => {
        if (!q) return true;
        return (
          v.name.toLowerCase().includes(q) ||
          v.serviceCategory.toLowerCase().includes(q) ||
          v.contactPerson.toLowerCase().includes(q) ||
          v.phone.includes(q) ||
          (v.gstNumber || '').toLowerCase().includes(q)
        );
      }),
    [vendors, q]
  );

  const filteredPayments = useMemo(
    () =>
      payments.filter((p) => {
        if (!q) return true;
        return (
          p.voucherNumber.toLowerCase().includes(q) ||
          p.billNumber.toLowerCase().includes(q) ||
          p.vendorName.toLowerCase().includes(q) ||
          (p.referenceNo || '').toLowerCase().includes(q)
        );
      }),
    [payments, q]
  );

  const openAddVendor = () => {
    setEditingVendorId(null);
    setVendorForm(emptyVendorForm);
    setVendorModalOpen(true);
  };

  const openEditVendor = (v: Vendor) => {
    setEditingVendorId(v.id);
    setVendorForm({
      name: v.name,
      serviceCategory: v.serviceCategory,
      contactPerson: v.contactPerson,
      phone: v.phone,
      email: v.email || '',
      gstNumber: v.gstNumber || '',
      panNumber: v.panNumber || '',
      bankName: v.bankName || '',
      bankAccountNo: v.bankAccountNo || '',
      ifscCode: v.ifscCode || '',
      upiId: v.upiId || '',
      contractEnd: v.contractEnd ? String(v.contractEnd).slice(0, 10) : '',
      monthlyFee: String(Number(v.monthlyFee || 0)),
      status: v.status,
    });
    setVendorModalOpen(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...vendorForm, monthlyFee: Number(vendorForm.monthlyFee || 0) };
      if (editingVendorId) {
        await api.patch(`/vendors/${editingVendorId}`, payload);
        notify('Vendor updated!');
      } else {
        await api.post('/vendors', payload);
        notify('Vendor added!');
      }
      setVendorModalOpen(false);
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDeleteVendor = async (v: Vendor) => {
    if (!window.confirm(`Delete vendor "${v.name}"?`)) return;
    try {
      await api.delete(`/vendors/${v.id}`);
      notify('Vendor deleted.');
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const netBillPreview =
    (Number(billForm.subtotal) || 0) +
    (Number(billForm.gstAmount) || 0) -
    (Number(billForm.tdsAmount) || 0);

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(billForm).forEach(([k, val]) => fd.append(k, String(val)));
      if (billFile) fd.append('attachment', billFile);
      await api.post('/vendors/bills', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify('Vendor bill created! Approve it to post to Accounts Payable.');
      setBillModalOpen(false);
      setBillFile(null);
      setBillForm((p) => ({
        ...p,
        billNumber: '',
        description: '',
        subtotal: '',
        gstAmount: '',
        tdsAmount: '',
      }));
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleGenerateMonthly = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/vendors/bills/generate-monthly', genForm);
      notify(
        `Generated ${res.data.createdCount} bill(s) for ${res.data.billingPeriod} (${res.data.skippedCount} skipped).`
      );
      setGenOpen(false);
      setTab('bills');
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleApproveBill = async (b: VendorBill) => {
    try {
      await api.patch(`/vendors/bills/${b.id}/approve`);
      notify(`Bill ${b.billNumber} approved & posted to Accounts Payable!`);
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCancelBill = async (b: VendorBill) => {
    if (!window.confirm(`Cancel bill ${b.billNumber}?`)) return;
    try {
      await api.patch(`/vendors/bills/${b.id}/cancel`);
      notify(`Bill ${b.billNumber} cancelled.`);
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openPayModal = (b: VendorBill) => {
    setPayBill(b);
    setPayForm({
      amount: String(b.balanceDue.toFixed(2)),
      paymentMethod: 'neft',
      paymentDate: new Date().toISOString().slice(0, 10),
      referenceNo: '',
      notes: '',
    });
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    try {
      const res = await api.post(`/vendors/bills/${payBill.id}/pay`, {
        ...payForm,
        amount: Number(payForm.amount),
      });
      notify(
        `Paid ${formatINR(payForm.amount)} (${res.data.payment.voucherNumber}) & synced to Accounting!`
      );
      setPayBill(null);
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const billStatusColor = (b: VendorBill) => {
    if (b.isOverdue) return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    if (b.status === 'paid') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    if (b.status === 'partial') return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
    if (b.status === 'approved') return 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
    if (b.status === 'cancelled') return 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
    return 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Vendors, Bills & Payments
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Accounts Payable workflow: Vendor Master → Bills (GST/TDS) → Approval → Payouts (auto-posted to Accounting).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setGenOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold"
          >
            <Sparkles className="w-4 h-4 text-amber-500" /> Generate Monthly Bills
          </button>
          <Link
            to="/vendors/bills/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold"
          >
            <FileText className="w-4 h-4 text-emerald-400" /> Add Vendor Bill
          </Link>
          <button
            onClick={openAddVendor}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        </div>
      </div>

      {/* KPIs */}
      {summary && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Active Vendors"
            value={String(summary.activeVendors)}
            subtitle={`${summary.totalVendors} total contracts`}
            icon={Briefcase}
            tone="sky"
          />
          <KpiCard
            title="Total Billed"
            value={formatINR(summary.totalBilled)}
            subtitle={`${summary.totalBills} active bills`}
            icon={FileText}
            tone="indigo"
          />
          <KpiCard
            title="Total Paid"
            value={formatINR(summary.totalPaid)}
            subtitle={`${summary.paymentCount} payout vouchers`}
            icon={CreditCard}
            tone="emerald"
          />
          <KpiCard
            title="Payable Due"
            value={formatINR(summary.totalOutstanding)}
            subtitle={`${summary.pendingApprovalCount} pending • ${summary.overdueBillsCount} overdue`}
            icon={AlertCircle}
            tone={summary.totalOutstanding > 0 ? 'rose' : 'emerald'}
          />
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {[
            { key: 'bills', label: `Vendor Bills (${bills.length})`, icon: FileText },
            { key: 'payments', label: `Payments (${payments.length})`, icon: CreditCard },
            { key: 'vendors', label: `Vendors (${vendors.length})`, icon: Briefcase },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key as typeof tab)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                tab === key
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 mb-2">
          {tab === 'bills' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
            >
              <option value="all">All Status</option>
              <option value="pending">Pending Approval</option>
              <option value="approved">Approved (Unpaid)</option>
              <option value="partial">Partially Paid</option>
              <option value="overdue">Overdue</option>
              <option value="paid">Paid</option>
              <option value="cancelled">Cancelled</option>
            </select>
          )}
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor, bill #, UTR..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>
      </div>

      {/* Main Content Card */}
      <div className="saas-card overflow-hidden">
        {/* === BILLS TAB === */}
        {tab === 'bills' && (
          <>
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBills.map((b) => (
                <div key={b.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{b.vendorName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {b.billNumber} {b.billingPeriod ? `• ${b.billingPeriod}` : ''}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${billStatusColor(b)}`}>
                      {b.isOverdue ? 'overdue' : b.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{b.description}</p>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Due {formatDate(b.dueDate)}</span>
                    <span className="font-bold tabular-nums">
                      Net {formatINR(b.totalAmount)} • Bal{' '}
                      <span className={b.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                        {formatINR(b.balanceDue)}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => setViewBillId(b.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" /> View ({b.itemCount || 1})
                    </button>
                    {b.status === 'pending' && (
                      <button
                        onClick={() => handleApproveBill(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    )}
                    {b.status !== 'paid' && b.status !== 'cancelled' && (
                      <button
                        onClick={() => openPayModal(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        <IndianRupee className="w-3.5 h-3.5" /> Pay
                      </button>
                    )}
                    {b.attachmentUrl && (
                      <a
                        href={b.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                      >
                        <Paperclip className="w-3.5 h-3.5" /> Bill
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {filteredBills.length === 0 && (
                <p className="p-8 text-center text-sm text-slate-500">No vendor bills found.</p>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Bill #</th>
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3">Period / Category</th>
                    <th className="px-4 py-3 text-right">Subtotal / Tax</th>
                    <th className="px-4 py-3 text-right">Net Payable</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Due Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredBills.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setViewBillId(b.id)}
                          className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {b.billNumber}
                        </button>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {b.itemCount || 1} {(b.itemCount || 1) === 1 ? 'item' : 'items'}
                          </span>
                          {b.attachmentUrl && (
                            <a
                              href={b.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 text-[11px] text-emerald-600 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" /> File
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{b.vendorName}</p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[200px]">{b.description}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium">{b.billingPeriod || '—'}</p>
                        <p className="text-[11px] capitalize text-slate-500">{b.category}</p>
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        <p>{formatINR(b.subtotal)}</p>
                        <p className="text-[10px] text-slate-500">
                          +{formatINR(b.gstAmount)} GST / -{formatINR(b.tdsAmount)} TDS
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatINR(b.totalAmount)}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        <span className={b.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                          {formatINR(b.balanceDue)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">{formatDate(b.dueDate)}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap ${billStatusColor(b)}`}>
                          {b.isOverdue ? 'overdue' : b.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          onClick={() => setViewBillId(b.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                          title="View itemized bill"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {b.status === 'pending' && (
                          <button
                            onClick={() => handleApproveBill(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                            title="Approve bill & post to Accounts Payable"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                        )}
                        {b.status !== 'paid' && b.status !== 'cancelled' && (
                          <button
                            onClick={() => openPayModal(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            <IndianRupee className="w-3.5 h-3.5" /> Pay
                          </button>
                        )}
                        {Number(b.paidAmount) === 0 && b.status !== 'cancelled' && (
                          <button
                            onClick={() => handleCancelBill(b)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Cancel bill"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredBills.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                        No vendor bills match your filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* === PAYMENTS TAB === */}
        {tab === 'payments' && (
          <>
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPayments.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{p.vendorName}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {p.voucherNumber} • {p.billNumber}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 uppercase">
                      {p.paymentMethod} {p.referenceNo ? `• ${p.referenceNo}` : ''} • {formatDate(p.paymentDate)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-extrabold text-emerald-600 tabular-nums">{formatINR(p.amount)}</p>
                    <button
                      onClick={() => setVoucherPayment(p)}
                      className="text-[11px] font-semibold text-indigo-600 mt-1"
                    >
                      Voucher
                    </button>
                  </div>
                </div>
              ))}
              {filteredPayments.length === 0 && (
                <p className="p-8 text-center text-sm text-slate-500">No vendor payments recorded yet.</p>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Voucher #</th>
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3">Bill #</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">UTR / Ref #</th>
                    <th className="px-4 py-3">Payment Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Voucher</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{p.voucherNumber}</td>
                      <td className="px-4 py-3 font-semibold">{p.vendorName}</td>
                      <td className="px-4 py-3 font-mono text-xs">{p.billNumber}</td>
                      <td className="px-4 py-3 uppercase text-xs font-semibold">{p.paymentMethod}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.referenceNo || '—'}</td>
                      <td className="px-4 py-3 text-xs">{formatDate(p.paymentDate)}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
                        {formatINR(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setVoucherPayment(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Printer className="w-3.5 h-3.5" /> Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredPayments.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                        No vendor payments recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* === VENDORS TAB === */}
        {tab === 'vendors' && (
          <>
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredVendors.map((v) => (
                <div key={v.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{v.name}</p>
                      <p className="text-xs text-slate-500">
                        {v.serviceCategory} • {v.contactPerson} ({v.phone})
                      </p>
                    </div>
                    <StatusBadge status={v.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>Monthly Fee: {formatINR(v.monthlyFee)}</span>
                    <span className="font-bold text-rose-600">Due: {formatINR(v.pendingDue)}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => openEditVendor(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    <button
                      onClick={() => handleDeleteVendor(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 text-xs font-semibold"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">GST / Bank</th>
                    <th className="px-4 py-3 text-right">Monthly Fee</th>
                    <th className="px-4 py-3 text-right">Billed / Paid</th>
                    <th className="px-4 py-3 text-right">Pending Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredVendors.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3">
                        <p className="font-bold">{v.name}</p>
                        <p className="text-xs text-slate-500">{v.serviceCategory}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium">{v.contactPerson}</p>
                        <p className="font-mono text-slate-500">{v.phone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono">{v.gstNumber || '—'}</p>
                        <p className="text-slate-500">{v.upiId || (v.bankName ? `${v.bankName} (${v.ifscCode})` : '—')}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(v.monthlyFee)}</td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        <p>{formatINR(v.billedTotal)}</p>
                        <p className="text-emerald-600">{formatINR(v.paidTotal)} paid</p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        <span className={v.pendingDue > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                          {formatINR(v.pendingDue)}
                        </span>
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <button
                          onClick={() => openEditVendor(v)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Edit vendor"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteVendor(v)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                          title="Delete vendor"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Vendor Modal */}
      <Modal
        open={vendorModalOpen}
        onClose={() => setVendorModalOpen(false)}
        title={editingVendorId ? 'Edit Vendor Profile' : 'Add New Vendor'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveVendor} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Vendor / Agency Name"
              value={vendorForm.name}
              onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <select
              value={vendorForm.serviceCategory}
              onChange={(e) => setVendorForm({ ...vendorForm, serviceCategory: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option>Security</option>
              <option>Housekeeping</option>
              <option>Lift AMC</option>
              <option>Electrical & DG</option>
              <option>Water & Plumbing</option>
              <option>Gardening</option>
              <option>Repairs & Civil</option>
              <option>Audit & Legal</option>
              <option>Other</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Contact Person"
              value={vendorForm.contactPerson}
              onChange={(e) => setVendorForm({ ...vendorForm, contactPerson: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              required
              placeholder="Phone Number"
              value={vendorForm.phone}
              onChange={(e) => setVendorForm({ ...vendorForm, phone: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="email"
              placeholder="Email (optional)"
              value={vendorForm.email}
              onChange={(e) => setVendorForm({ ...vendorForm, email: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="number"
              min={0}
              placeholder="Monthly Contract Fee (₹)"
              value={vendorForm.monthlyFee}
              onChange={(e) => setVendorForm({ ...vendorForm, monthlyFee: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              placeholder="GSTIN (optional)"
              value={vendorForm.gstNumber}
              onChange={(e) => setVendorForm({ ...vendorForm, gstNumber: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
            />
            <input
              placeholder="PAN (optional)"
              value={vendorForm.panNumber}
              onChange={(e) => setVendorForm({ ...vendorForm, panNumber: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              placeholder="Bank Name"
              value={vendorForm.bankName}
              onChange={(e) => setVendorForm({ ...vendorForm, bankName: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              placeholder="Account Number"
              value={vendorForm.bankAccountNo}
              onChange={(e) => setVendorForm({ ...vendorForm, bankAccountNo: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              placeholder="IFSC Code"
              value={vendorForm.ifscCode}
              onChange={(e) => setVendorForm({ ...vendorForm, ifscCode: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              placeholder="UPI ID (optional)"
              value={vendorForm.upiId}
              onChange={(e) => setVendorForm({ ...vendorForm, upiId: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="date"
              value={vendorForm.contractEnd}
              onChange={(e) => setVendorForm({ ...vendorForm, contractEnd: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <select
              value={vendorForm.status}
              onChange={(e) => setVendorForm({ ...vendorForm, status: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            {editingVendorId ? 'Update Vendor' : 'Save Vendor'}
          </button>
        </form>
      </Modal>

      {/* Add Vendor Bill Modal */}
      <Modal
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        title="Add Vendor Bill / Invoice"
        subtitle="Automatically computes Net Payable = Subtotal + GST − TDS"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateBill} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              required
              value={billForm.vendorId}
              onChange={(e) => setBillForm({ ...billForm, vendorId: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="">Select Vendor</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>{v.name} ({v.serviceCategory})</option>
              ))}
            </select>
            <input
              placeholder="Vendor Invoice / Bill # (auto if blank)"
              value={billForm.billNumber}
              onChange={(e) => setBillForm({ ...billForm, billNumber: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={billForm.category}
              onChange={(e) => setBillForm({ ...billForm, category: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="security">Security</option>
              <option value="housekeeping">Housekeeping</option>
              <option value="lift">Lift Maintenance</option>
              <option value="electricity">Electricity</option>
              <option value="water">Water</option>
              <option value="repairs">Repairs</option>
              <option value="landscaping">Landscaping</option>
              <option value="admin">Admin</option>
              <option value="other">Other</option>
            </select>
            <input
              placeholder="Billing Period (e.g. Dec 2026)"
              value={billForm.billingPeriod}
              onChange={(e) => setBillForm({ ...billForm, billingPeriod: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <textarea
            required
            rows={2}
            placeholder="Work description / service summary"
            value={billForm.description}
            onChange={(e) => setBillForm({ ...billForm, description: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-3 gap-3">
            <input
              type="number"
              required
              min={1}
              step="0.01"
              placeholder="Subtotal (₹)"
              value={billForm.subtotal}
              onChange={(e) => setBillForm({ ...billForm, subtotal: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="number"
              min={0}
              step="0.01"
              placeholder="+ GST (₹)"
              value={billForm.gstAmount}
              onChange={(e) => setBillForm({ ...billForm, gstAmount: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="number"
              min={0}
              step="0.01"
              placeholder="- TDS (₹)"
              value={billForm.tdsAmount}
              onChange={(e) => setBillForm({ ...billForm, tdsAmount: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2 flex items-center justify-between text-sm font-bold">
            <span>Net Payable Amount</span>
            <span className="text-emerald-600 tabular-nums">{formatINR(Math.max(0, netBillPreview))}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Bill Date
              <input
                type="date"
                required
                value={billForm.billDate}
                onChange={(e) => setBillForm({ ...billForm, billDate: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              Due Date
              <input
                type="date"
                required
                value={billForm.dueDate}
                onChange={(e) => setBillForm({ ...billForm, dueDate: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold">
            Upload Bill Copy (PDF / Image, optional)
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setBillFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs text-slate-500"
            />
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Save Vendor Bill
          </button>
        </form>
      </Modal>

      {/* Generate Monthly Vendor Bills Modal */}
      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Monthly Recurring Vendor Bills"
        subtitle="Creates pending bills for all active vendors with a monthly contract fee (skips duplicates)."
      >
        <form onSubmit={handleGenerateMonthly} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Month
              <select
                value={genForm.month}
                onChange={(e) => setGenForm({ ...genForm, month: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
                  (m, idx) => (
                    <option key={m} value={idx + 1}>{m}</option>
                  )
                )}
              </select>
            </label>
            <label className="text-xs font-semibold">
              Year
              <input
                type="number"
                value={genForm.year}
                onChange={(e) => setGenForm({ ...genForm, year: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              GST (%)
              <input
                type="number"
                min={0}
                step="0.5"
                value={genForm.gstPercent}
                onChange={(e) => setGenForm({ ...genForm, gstPercent: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
            <label className="text-xs font-semibold">
              TDS (%)
              <input
                type="number"
                min={0}
                step="0.5"
                value={genForm.tdsPercent}
                onChange={(e) => setGenForm({ ...genForm, tdsPercent: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
          >
            Generate Bills Now
          </button>
        </form>
      </Modal>

      {/* Pay Vendor Bill Modal */}
      <Modal
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title={`Pay Vendor Bill — ${payBill?.billNumber || ''}`}
        subtitle={
          payBill
            ? `${payBill.vendorName} • Balance Due: ${formatINR(payBill.balanceDue)}`
            : undefined
        }
      >
        {payBill && (
          <form onSubmit={handlePaySubmit} className="space-y-3">
            {payBill.status === 'pending' && (
              <p className="text-xs rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 p-2.5">
                This bill is still pending approval. Recording payment will automatically approve it and post both AP accrual & payout journal vouchers.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold">
                Amount to Pay (₹)
                <input
                  type="number"
                  required
                  min={1}
                  max={payBill.balanceDue}
                  step="0.01"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
              <label className="text-xs font-semibold">
                Payment Mode
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="neft">NEFT</option>
                  <option value="rtgs">RTGS</option>
                  <option value="upi">UPI</option>
                  <option value="cheque">Cheque</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-semibold">
                Payment Date
                <input
                  type="date"
                  required
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
              <label className="text-xs font-semibold">
                UTR / Cheque / Ref #
                <input
                  placeholder="e.g. HDFCN2634..."
                  value={payForm.referenceNo}
                  onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
            </div>
            <textarea
              rows={2}
              placeholder="Payment notes (optional)"
              value={payForm.notes}
              onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
            >
              Confirm Payment ({formatINR(payForm.amount || 0)})
            </button>
          </form>
        )}
      </Modal>

      {/* Printable Payment Voucher Modal */}
      <Modal
        open={Boolean(voucherPayment)}
        onClose={() => setVoucherPayment(null)}
        title="Vendor Payment Voucher"
      >
        {voucherPayment && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2 text-sm">
              <div className="flex justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                <div>
                  <p className="font-display font-bold text-base">SocietyMitra — Greenfield Heights CHS</p>
                  <p className="text-xs text-slate-500">Official Vendor Payout Voucher</p>
                </div>
                <p className="font-mono text-xs font-bold">{voucherPayment.voucherNumber}</p>
              </div>
              <div className="grid grid-cols-2 gap-y-2 text-xs pt-2">
                <span className="text-slate-500">Paid To</span>
                <span className="font-bold text-right">{voucherPayment.vendorName}</span>
                <span className="text-slate-500">Against Bill #</span>
                <span className="font-mono text-right">{voucherPayment.billNumber}</span>
                <span className="text-slate-500">Payment Mode</span>
                <span className="uppercase font-semibold text-right">{voucherPayment.paymentMethod}</span>
                <span className="text-slate-500">UTR / Ref #</span>
                <span className="font-mono text-right">{voucherPayment.referenceNo || '—'}</span>
                <span className="text-slate-500">Date</span>
                <span className="text-right">{formatDate(voucherPayment.paymentDate)}</span>
                <span className="text-slate-500 font-bold text-sm pt-2 border-t border-slate-200 dark:border-slate-700">
                  Amount Paid
                </span>
                <span className="text-right font-extrabold text-emerald-600 text-base pt-2 border-t border-slate-200 dark:border-slate-700 tabular-nums">
                  {formatINR(voucherPayment.amount)}
                </span>
              </div>
              {voucherPayment.notes && (
                <p className="text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                  Notes: {voucherPayment.notes}
                </p>
              )}
            </div>
            <button
              onClick={() => window.print()}
              className="no-print w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <Printer className="w-4 h-4" /> Print Voucher
            </button>
          </div>
        )}
      </Modal>

      <VendorBillDetailModal
        billId={viewBillId}
        onClose={() => setViewBillId(null)}
        onApprove={(id) => {
          const found = bills.find((b) => b.id === id);
          if (found) handleApproveBill(found);
        }}
        onPay={(id) => {
          const found = bills.find((b) => b.id === id);
          if (found) openPayModal(found);
        }}
      />
    </div>
  );
}
