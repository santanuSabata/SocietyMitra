import { useEffect, useState } from 'react';
import { Printer, Wrench, Package, Paperclip, CheckCircle2, IndianRupee, Loader2 } from 'lucide-react';
import { api, formatDate, formatINR, getApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Modal } from './Modal';

interface BillDetail {
  id: number;
  vendorName: string;
  vendorCategory: string;
  vendorPhone: string;
  vendorGst: string | null;
  vendorPan: string | null;
  vendorBankName: string | null;
  vendorIfsc: string | null;
  vendorUpi: string | null;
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
  attachmentUrl: string | null;
}

interface BillItem {
  id: number;
  itemType: string;
  itemName: string;
  description: string | null;
  hsnSac: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  lineSubtotal: string;
  gstRate: string;
  gstAmount: string;
  tdsRate: string;
  tdsAmount: string;
  lineTotal: string;
}

interface BillPayment {
  id: number;
  voucherNumber: string;
  amount: string;
  paymentMethod: string;
  paymentDate: string;
  referenceNo: string | null;
}

export function VendorBillDetailModal({
  billId,
  onClose,
  onApprove,
  onPay,
}: {
  billId: number | null;
  onClose: () => void;
  onApprove?: (id: number) => void;
  onPay?: (billId: number) => void;
}) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
  const [bill, setBill] = useState<BillDetail | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [payments, setPayments] = useState<BillPayment[]>([]);

  useEffect(() => {
    if (!billId) return;
    setLoading(true);
    api
      .get(`/vendors/bills/${billId}`)
      .then((res) => {
        setBill(res.data.bill);
        setItems(res.data.items);
        setPayments(res.data.payments);
      })
      .catch((err) => notify(getApiError(err), 'error'))
      .finally(() => setLoading(false));
  }, [billId]);

  return (
    <Modal
      open={Boolean(billId)}
      onClose={onClose}
      title={bill ? `Vendor Bill — ${bill.billNumber}` : 'Vendor Bill Details'}
      subtitle={bill ? `${bill.vendorName} • ${bill.billingPeriod || formatDate(bill.billDate)}` : undefined}
      maxWidth="max-w-4xl"
    >
      {loading || !bill ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> Loading itemized bill...
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header Meta */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-sm text-slate-900 dark:text-white">{bill.vendorName}</p>
              <p className="text-slate-500">{bill.vendorCategory} • {bill.vendorPhone}</p>
              <p className="font-mono text-slate-600 dark:text-slate-300">
                GSTIN: {bill.vendorGst || '—'} • PAN: {bill.vendorPan || '—'}
              </p>
              <p className="text-slate-500">
                Pay To: {bill.vendorUpi || (bill.vendorBankName ? `${bill.vendorBankName} (${bill.vendorIfsc})` : '—')}
              </p>
            </div>
            <div className="space-y-1 md:text-right">
              <p className="font-mono font-bold text-sm">{bill.billNumber}</p>
              <p className="text-slate-500">
                Bill Date: <strong className="text-slate-700 dark:text-slate-200">{formatDate(bill.billDate)}</strong> • Due:{' '}
                <strong className={bill.isOverdue ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'}>
                  {formatDate(bill.dueDate)}
                </strong>
              </p>
              <p className="uppercase font-bold text-emerald-600">
                Status: {bill.isOverdue ? 'OVERDUE' : bill.status}
              </p>
              {bill.attachmentUrl && (
                <a
                  href={bill.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-semibold"
                >
                  <Paperclip className="w-3.5 h-3.5" /> View Uploaded Invoice Copy
                </a>
              )}
            </div>
          </div>

          {/* Itemized Products & Services Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-100/70 dark:bg-slate-800/80 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Itemized Products & Services ({items.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Product / Service</th>
                    <th className="px-3 py-2">HSN/SAC</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">TDS</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((it, i) => (
                    <tr key={it.id}>
                      <td className="px-3 py-2.5 font-mono text-slate-400">{i + 1}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            it.itemType === 'product'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                          }`}
                        >
                          {it.itemType === 'product' ? <Package className="w-3 h-3" /> : <Wrench className="w-3 h-3" />}
                          {it.itemType}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{it.itemName}</p>
                        {it.description && <p className="text-[11px] text-slate-500">{it.description}</p>}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-500">{it.hsnSac || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                        {Number(it.quantity)} {it.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(it.unitPrice)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{formatINR(it.gstAmount)} <span className="text-[10px] text-slate-400">({Number(it.gstRate)}%)</span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-rose-600">
                        −{formatINR(it.tdsAmount)} <span className="text-[10px] text-slate-400">({Number(it.tdsRate)}%)</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatINR(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals + Payments History */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Payment History ({payments.length})
              </p>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">No payments recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {payments.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold">{p.voucherNumber}</p>
                        <p className="text-slate-500 uppercase">
                          {p.paymentMethod} • {formatDate(p.paymentDate)} {p.referenceNo ? `• ${p.referenceNo}` : ''}
                        </p>
                      </div>
                      <span className="font-bold text-emerald-600 tabular-nums">{formatINR(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Taxable Subtotal</span>
                <span className="font-semibold tabular-nums">{formatINR(bill.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total GST</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatINR(bill.gstAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Less: TDS</span>
                <span className="font-semibold text-rose-600 tabular-nums">−{formatINR(bill.tdsAmount)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-extrabold">
                <span>Net Payable</span>
                <span className="tabular-nums">{formatINR(bill.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Paid to Date</span>
                <span className="font-bold text-emerald-600 tabular-nums">{formatINR(bill.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold">
                <span>Balance Due</span>
                <span className={`tabular-nums ${bill.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatINR(bill.balanceDue)}
                </span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="no-print flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5" /> Print Bill
            </button>
            {bill.status === 'pending' && onApprove && (
              <button
                onClick={() => {
                  onApprove(bill.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Post to AP
              </button>
            )}
            {bill.status !== 'paid' && bill.status !== 'cancelled' && onPay && (
              <button
                onClick={() => {
                  const id = bill.id;
                  onClose();
                  onPay(id);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <IndianRupee className="w-3.5 h-3.5" /> Pay Balance ({formatINR(bill.balanceDue)})
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
