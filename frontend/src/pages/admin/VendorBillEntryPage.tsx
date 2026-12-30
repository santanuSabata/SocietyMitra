import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Copy,
  Wrench,
  Package,
  Upload,
  CheckCircle2,
  Save,
  Building2,
  FileText,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { api, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';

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
  monthlyFee: string;
}

interface BillLineDraft {
  id: string;
  itemType: 'service' | 'product';
  itemName: string;
  description: string;
  hsnSac: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  gstRate: string;
  tdsRate: string;
}

const UNIT_OPTIONS = [
  'Nos',
  'Service',
  'Month',
  'Pcs',
  'Set',
  'Kit',
  'Lot',
  'Hours',
  'Days',
  'Guard',
  'Staff',
  'Lift',
  'Kg',
  'Ltr',
  'Can',
  'Box',
];

const GST_OPTIONS = ['0', '5', '12', '18', '28'];
const TDS_OPTIONS = ['0', '1', '2', '5', '10'];

function createLine(itemType: 'service' | 'product' = 'service'): BillLineDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemType,
    itemName: '',
    description: '',
    hsnSac: '',
    quantity: '1',
    unit: itemType === 'service' ? 'Service' : 'Nos',
    unitPrice: '',
    gstRate: '18',
    tdsRate: itemType === 'service' ? '2' : '0',
  };
}

function calcLine(line: BillLineDraft) {
  const qty = Math.max(0, Number(line.quantity) || 0);
  const rate = Math.max(0, Number(line.unitPrice) || 0);
  const gstRate = Math.max(0, Number(line.gstRate) || 0);
  const tdsRate = Math.max(0, Number(line.tdsRate) || 0);
  const subtotal = Number((qty * rate).toFixed(2));
  const gst = Number(((subtotal * gstRate) / 100).toFixed(2));
  const tds = Number(((subtotal * tdsRate) / 100).toFixed(2));
  const total = Number((subtotal + gst - tds).toFixed(2));
  return { subtotal, gst, tds, total };
}

function inferCategory(serviceCategory: string): string {
  const s = serviceCategory.toLowerCase();
  if (s.includes('security')) return 'security';
  if (s.includes('housekeep') || s.includes('clean')) return 'housekeeping';
  if (s.includes('lift') || s.includes('elevator')) return 'lift';
  if (s.includes('electr')) return 'electricity';
  if (s.includes('water') || s.includes('plumb')) return 'water';
  if (s.includes('garden')) return 'landscaping';
  if (s.includes('repair') || s.includes('amc')) return 'repairs';
  if (s.includes('admin') || s.includes('audit')) return 'admin';
  return 'other';
}

export function VendorBillEntryPage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [submitting, setSubmitting] = useState<'pending' | 'approve' | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const defaultDue = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const defaultPeriod = `${monthNames[new Date().getMonth()]} ${new Date().getFullYear()}`;

  const [vendorId, setVendorId] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [category, setCategory] = useState('security');
  const [billingPeriod, setBillingPeriod] = useState(defaultPeriod);
  const [billDate, setBillDate] = useState(today);
  const [dueDate, setDueDate] = useState(defaultDue);
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [lines, setLines] = useState<BillLineDraft[]>([
    createLine('service'),
    createLine('product'),
  ]);

  useEffect(() => {
    api
      .get<{ vendors: Vendor[] }>('/vendors')
      .then((res) => {
        setVendors(res.data.vendors);
        if (res.data.vendors[0]) {
          setVendorId(String(res.data.vendors[0].id));
          setCategory(inferCategory(res.data.vendors[0].serviceCategory));
        }
      })
      .catch((err) => notify(getApiError(err), 'error'))
      .finally(() => setLoadingVendors(false));
  }, []);

  const selectedVendor = useMemo(
    () => vendors.find((v) => String(v.id) === vendorId) || null,
    [vendors, vendorId]
  );

  const handleVendorChange = (id: string) => {
    setVendorId(id);
    const v = vendors.find((x) => String(x.id) === id);
    if (v) setCategory(inferCategory(v.serviceCategory));
  };

  const updateLine = (id: string, patch: Partial<BillLineDraft>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const duplicateLine = (line: BillLineDraft) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.id === line.id);
      const copy: BillLineDraft = {
        ...line,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const removeLine = (id: string) => {
    if (lines.length === 1) {
      notify('A vendor bill must have at least one product or service line.', 'error');
      return;
    }
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const applyGstAll = (rate: string) => {
    setLines((prev) => prev.map((l) => ({ ...l, gstRate: rate })));
    notify(`Applied ${rate}% GST to all line items.`);
  };

  const applyTdsAll = (rate: string) => {
    setLines((prev) => prev.map((l) => ({ ...l, tdsRate: rate })));
    notify(`Applied ${rate}% TDS to all line items.`);
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    let tds = 0;
    let net = 0;
    let serviceCount = 0;
    let productCount = 0;

    for (const l of lines) {
      if (l.itemType === 'service') serviceCount += 1;
      else productCount += 1;
      const c = calcLine(l);
      subtotal += c.subtotal;
      gst += c.gst;
      tds += c.tds;
      net += c.total;
    }
    return {
      subtotal: Number(subtotal.toFixed(2)),
      gst: Number(gst.toFixed(2)),
      cgst: Number((gst / 2).toFixed(2)),
      sgst: Number((gst / 2).toFixed(2)),
      tds: Number(tds.toFixed(2)),
      net: Number(net.toFixed(2)),
      serviceCount,
      productCount,
    };
  }, [lines]);

  const handleSubmit = async (approveNow: boolean) => {
    if (!vendorId) {
      notify('Please select a vendor first.', 'error');
      return;
    }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.itemName.trim()) {
        notify(`Line #${i + 1}: Please enter a product or service name.`, 'error');
        return;
      }
      if ((Number(l.quantity) || 0) <= 0) {
        notify(`Line #${i + 1} (${l.itemName}): Quantity must be greater than 0.`, 'error');
        return;
      }
      if ((Number(l.unitPrice) || 0) <= 0) {
        notify(`Line #${i + 1} (${l.itemName}): Please enter a valid rate (> ₹0).`, 'error');
        return;
      }
    }

    setSubmitting(approveNow ? 'approve' : 'pending');
    try {
      const fd = new FormData();
      fd.append('vendorId', vendorId);
      if (billNumber.trim()) fd.append('billNumber', billNumber.trim());
      fd.append('category', category);
      fd.append('billingPeriod', billingPeriod.trim());
      fd.append('billDate', billDate);
      fd.append('dueDate', dueDate);
      if (notes.trim()) fd.append('description', notes.trim());
      fd.append('approveNow', String(approveNow));
      fd.append(
        'items',
        JSON.stringify(
          lines.map((l) => ({
            itemType: l.itemType,
            itemName: l.itemName.trim(),
            description: l.description.trim(),
            hsnSac: l.hsnSac.trim(),
            quantity: Number(l.quantity),
            unit: l.unit,
            unitPrice: Number(l.unitPrice),
            gstRate: Number(l.gstRate),
            tdsRate: Number(l.tdsRate),
          }))
        )
      );
      if (attachment) fd.append('attachment', attachment);

      const res = await api.post('/vendors/bills', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      notify(
        approveNow
          ? `Bill ${res.data.bill.billNumber} saved, approved & posted to Accounts Payable!`
          : `Bill ${res.data.bill.billNumber} saved with ${lines.length} line item(s)!`
      );
      navigate('/vendors');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/vendors"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            aria-label="Back to Vendors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
              New Vendor Bill Entry
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Add multiple products & services with per-line GST, TDS & HSN/SAC codes.
            </p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold disabled:opacity-50"
          >
            {submitting === 'pending' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save as Pending
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50 shadow-sm shadow-emerald-600/20"
          >
            {submitting === 'approve' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            Save & Approve
          </button>
        </div>
      </div>

      {/* Main 12-Col Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT (9 cols): Vendor + Line Items */}
        <div className="xl:col-span-9 space-y-5">
          {/* Card 1: Vendor & Invoice Details */}
          <section className="saas-card p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Building2 className="w-4 h-4 text-emerald-600" />
              Vendor & Invoice Details
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Select Vendor *
                </label>
                {loadingVendors ? (
                  <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ) : (
                  <select
                    value={vendorId}
                    onChange={(e) => handleVendorChange(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {vendors.length === 0 && <option value="">No vendors yet — add one first</option>}
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.serviceCategory}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Vendor Invoice / Bill #
                </label>
                <input
                  value={billNumber}
                  onChange={(e) => setBillNumber(e.target.value)}
                  placeholder="Auto-generated if blank"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Selected Vendor Snapshot */}
            {selectedVendor && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-2.5 flex flex-wrap gap-x-6 gap-y-1 text-xs">
                <span>
                  <span className="text-slate-400">GSTIN:</span>{' '}
                  <span className="font-mono font-semibold">{selectedVendor.gstNumber || 'Not set'}</span>
                </span>
                <span>
                  <span className="text-slate-400">PAN:</span>{' '}
                  <span className="font-mono font-semibold">{selectedVendor.panNumber || 'Not set'}</span>
                </span>
                <span>
                  <span className="text-slate-400">Bank / UPI:</span>{' '}
                  <span className="font-medium">
                    {selectedVendor.upiId ||
                      (selectedVendor.bankName
                        ? `${selectedVendor.bankName} • ${selectedVendor.ifscCode}`
                        : '—')}
                  </span>
                </span>
                <span>
                  <span className="text-slate-400">Contact:</span>{' '}
                  <span className="font-medium">
                    {selectedVendor.contactPerson} ({selectedVendor.phone})
                  </span>
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Expense Head
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Billing Period
                </label>
                <input
                  value={billingPeriod}
                  onChange={(e) => setBillingPeriod(e.target.value)}
                  placeholder="e.g. Dec 2026"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Bill Date *
                </label>
                <input
                  type="date"
                  required
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Due Date *
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </section>

          {/* Card 2: Multi-Line Products & Services */}
          <section className="saas-card overflow-hidden">
            <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Products & Services ({lines.length})
                </h2>
                <span className="hidden sm:inline-flex text-[11px] text-slate-500 ml-1">
                  {totals.serviceCount} service • {totals.productCount} product
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyGstAll('18')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  <Sparkles className="w-3 h-3 text-amber-500" /> 18% GST All
                </button>
                <button
                  type="button"
                  onClick={() => applyTdsAll('2')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  2% TDS All
                </button>
              </div>
            </div>

            {/* Desktop Wide Invoice Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5 w-8">#</th>
                    <th className="px-2 py-2.5 w-28">Type</th>
                    <th className="px-2 py-2.5 min-w-[220px]">Product / Service Details</th>
                    <th className="px-2 py-2.5 w-24">HSN / SAC</th>
                    <th className="px-2 py-2.5 w-20 text-right">Qty</th>
                    <th className="px-2 py-2.5 w-24">Unit</th>
                    <th className="px-2 py-2.5 w-28 text-right">Rate (₹)</th>
                    <th className="px-2 py-2.5 w-20">GST %</th>
                    <th className="px-2 py-2.5 w-20">TDS %</th>
                    <th className="px-3 py-2.5 w-28 text-right">Net Total</th>
                    <th className="px-2 py-2.5 w-16 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lines.map((line, idx) => {
                    const c = calcLine(line);
                    return (
                      <tr key={line.id} className="align-top hover:bg-slate-50/40 dark:hover:bg-slate-800/20">
                        <td className="px-3 py-3 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="px-2 py-2.5">
                          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() => updateLine(line.id, { itemType: 'service' })}
                              className={`p-1.5 px-2 flex items-center gap-1 text-[10px] font-bold transition-colors ${
                                line.itemType === 'service'
                                  ? 'bg-sky-600 text-white'
                                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                              title="Service"
                            >
                              <Wrench className="w-3 h-3" /> Svc
                            </button>
                            <button
                              type="button"
                              onClick={() => updateLine(line.id, { itemType: 'product' })}
                              className={`p-1.5 px-2 flex items-center gap-1 text-[10px] font-bold transition-colors ${
                                line.itemType === 'product'
                                  ? 'bg-amber-500 text-white'
                                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                              title="Product"
                            >
                              <Package className="w-3 h-3" /> Prd
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-2 space-y-1.5">
                          <input
                            value={line.itemName}
                            onChange={(e) => updateLine(line.id, { itemName: e.target.value })}
                            placeholder={
                              line.itemType === 'service'
                                ? 'e.g. Lift Preventive AMC / Guard Duty'
                                : 'e.g. Floor Cleaner 20L / Door Sensor'
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <input
                            value={line.description}
                            onChange={(e) => updateLine(line.id, { description: e.target.value })}
                            placeholder="Optional specification / tower / shift note"
                            className="w-full px-2.5 py-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-emerald-500 bg-transparent text-[11px] text-slate-500 focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            value={line.hsnSac}
                            onChange={(e) => updateLine(line.id, { hsnSac: e.target.value })}
                            placeholder={line.itemType === 'service' ? '998525' : '3402'}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0.01}
                            step="0.01"
                            value={line.quantity}
                            onChange={(e) => updateLine(line.id, { quantity: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.unit}
                            onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          >
                            {UNIT_OPTIONS.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                            placeholder="0.00"
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-right tabular-nums font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.gstRate}
                            onChange={(e) => updateLine(line.id, { gstRate: e.target.value })}
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] tabular-nums"
                          >
                            {GST_OPTIONS.map((g) => (
                              <option key={g} value={g}>{g}%</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.tdsRate}
                            onChange={(e) => updateLine(line.id, { tdsRate: e.target.value })}
                            className="w-full px-1.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] tabular-nums"
                          >
                            {TDS_OPTIONS.map((t) => (
                              <option key={t} value={t}>{t}%</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                          <p className="font-bold text-slate-900 dark:text-white">{formatINR(c.total)}</p>
                          <p className="text-[10px] text-slate-400">
                            Base {formatINR(c.subtotal)}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => duplicateLine(line)}
                            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Duplicate line"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLine(line.id)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Remove line"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Stacked Line Cards */}
            <div className="lg:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {lines.map((line, idx) => {
                const c = calcLine(line);
                return (
                  <div key={line.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-slate-400">#{idx + 1}</span>
                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateLine(line.id, { itemType: 'service' })}
                            className={`px-2.5 py-1 text-[11px] font-bold flex items-center gap-1 ${
                              line.itemType === 'service' ? 'bg-sky-600 text-white' : 'text-slate-500'
                            }`}
                          >
                            <Wrench className="w-3 h-3" /> Service
                          </button>
                          <button
                            type="button"
                            onClick={() => updateLine(line.id, { itemType: 'product' })}
                            className={`px-2.5 py-1 text-[11px] font-bold flex items-center gap-1 ${
                              line.itemType === 'product' ? 'bg-amber-500 text-white' : 'text-slate-500'
                            }`}
                          >
                            <Package className="w-3 h-3" /> Product
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => duplicateLine(line)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      value={line.itemName}
                      onChange={(e) => updateLine(line.id, { itemName: e.target.value })}
                      placeholder="Product or Service Name *"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold"
                    />
                    <input
                      value={line.description}
                      onChange={(e) => updateLine(line.id, { description: e.target.value })}
                      placeholder="Optional description / spec"
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={line.quantity}
                        onChange={(e) => updateLine(line.id, { quantity: e.target.value })}
                        placeholder="Qty"
                        className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <select
                        value={line.unit}
                        onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                        className="px-2 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(line.id, { unitPrice: e.target.value })}
                        placeholder="Rate ₹"
                        className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <select
                        value={line.gstRate}
                        onChange={(e) => updateLine(line.id, { gstRate: e.target.value })}
                        className="px-2 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {GST_OPTIONS.map((g) => (
                          <option key={g} value={g}>GST {g}%</option>
                        ))}
                      </select>
                      <select
                        value={line.tdsRate}
                        onChange={(e) => updateLine(line.id, { tdsRate: e.target.value })}
                        className="px-2 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {TDS_OPTIONS.map((t) => (
                          <option key={t} value={t}>TDS {t}%</option>
                        ))}
                      </select>
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-emerald-600 tabular-nums">{formatINR(c.total)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Line Buttons Bar */}
            <div className="p-4 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setLines((p) => [...p, createLine('service')])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 dark:text-sky-300 text-xs font-bold border border-sky-200 dark:border-sky-800"
              >
                <Plus className="w-3.5 h-3.5" /> Add Service Line
              </button>
              <button
                type="button"
                onClick={() => setLines((p) => [...p, createLine('product')])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 dark:text-amber-300 text-xs font-bold border border-amber-200 dark:border-amber-800"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product Line
              </button>
            </div>
          </section>

          {/* Card 3: Notes & Bill Copy Attachment */}
          <section className="saas-card p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Bill Summary / Remarks (Optional)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Auto-generated from line items if left blank..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Vendor Invoice Copy (PDF / Image)
              </label>
              {attachment ? (
                <div className="h-[86px] rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 px-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{attachment.name}</p>
                    <p className="text-[11px] text-slate-500">{(attachment.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer h-[86px] rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-emerald-600 transition-colors">
                  <Upload className="w-5 h-5" />
                  <span className="text-xs font-semibold">Upload vendor bill PDF, JPG or PNG (max 5 MB)</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                  />
                </label>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT (3 cols): Sticky Bill Totals Card */}
        <aside className="xl:col-span-3 xl:sticky xl:top-20 space-y-4">
          <div className="saas-card p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Bill Summary
            </h3>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Line Items</span>
                <span className="font-semibold">
                  {lines.length} ({totals.serviceCount}S / {totals.productCount}P)
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Taxable Subtotal</span>
                <span className="font-semibold tabular-nums">{formatINR(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-500 text-xs">
                <span>CGST (50%)</span>
                <span className="tabular-nums">+{formatINR(totals.cgst)}</span>
              </div>
              <div className="flex justify-between text-slate-500 text-xs">
                <span>SGST (50%)</span>
                <span className="tabular-nums">+{formatINR(totals.sgst)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Total GST</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  +{formatINR(totals.gst)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Less: TDS</span>
                <span className="font-semibold text-rose-600 tabular-nums">
                  −{formatINR(totals.tds)}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Net Payable
              </span>
              <span className="font-display text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatINR(totals.net)}
              </span>
            </div>

            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 p-3 text-[11px] text-indigo-800 dark:text-indigo-200 leading-relaxed">
              <strong>Auto Accounting:</strong> Approving posts a balanced journal entry:<br />
              Dr. Expense Head ({category}) • Cr. 2101 Accounts Payable.
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleSubmit(true)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {submitting === 'approve' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Save & Approve Bill
              </button>
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => handleSubmit(false)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold disabled:opacity-50"
              >
                {submitting === 'pending' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save as Pending Approval
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
