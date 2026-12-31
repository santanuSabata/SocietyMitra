import { useEffect, useState } from 'react';
import { Briefcase, Plus, Trash2, IndianRupee, CheckCircle2 } from 'lucide-react';
import { formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  createExtRecord,
  deleteExtRecord,
  listExtRecords,
  updateExtRecord,
} from '../../firebase/enterpriseStore';

interface WorkOrder {
  id: number;
  jobCode: string;
  title: string;
  vendorName: string;
  category: string;
  assignedDate: string;
  jobStatus: 'assigned' | 'in_progress' | 'on_hold' | 'completed';
  invoiceNumber?: string;
  invoiceAmount?: number;
  paymentStatus: 'unbilled' | 'submitted' | 'approved' | 'paid';
  completionNotes?: string;
}

export function VendorPortalPage() {
  const { notify } = useToast();
  const [jobs, setJobs] = useState<WorkOrder[]>([]);
  const [title, setTitle] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [category, setCategory] = useState('lift');
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      setJobs(await listExtRecords<WorkOrder>('sm_ext_work_order'));
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !vendorName.trim()) return;
    setSaving(true);
    try {
      const jobCode = `WO-${Math.floor(1000 + Math.random() * 9000)}`;
      await createExtRecord('sm_ext_work_order', `${jobCode} ${title.trim()}`, {
        jobCode,
        title: title.trim(),
        vendorName: vendorName.trim(),
        category,
        assignedDate: new Date().toISOString().split('T')[0],
        jobStatus: 'assigned',
        invoiceAmount: Number(invoiceAmount || 0),
        paymentStatus: 'unbilled',
        completionNotes: '',
      });
      notify(`Created work order ${jobCode}`, 'success');
      setTitle('');
      setVendorName('');
      setInvoiceAmount('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateJob = async (job: WorkOrder, patch: Partial<WorkOrder>, msg: string) => {
    try {
      await updateExtRecord(job.id, patch);
      notify(msg, 'success');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleRemove = async (job: WorkOrder) => {
    try {
      await deleteExtRecord(job.id);
      notify(`Removed ${job.jobCode}`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const totalPaid = jobs
    .filter((j) => j.paymentStatus === 'paid')
    .reduce((sum, j) => sum + Number(j.invoiceAmount || 0), 0);
  const totalPending = jobs
    .filter((j) => j.paymentStatus === 'submitted' || j.paymentStatus === 'approved')
    .reduce((sum, j) => sum + Number(j.invoiceAmount || 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Vendor Work Orders & Invoices
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Dedicated service provider portal: view assigned jobs, update progress, submit invoices, and track payment status.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Assigned Jobs</p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-white">{jobs.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5 text-amber-600" /> Pending Invoices
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-amber-600">{formatINR(totalPending)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Paid to Vendors
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1 text-emerald-600">{formatINR(totalPaid)}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-600" />
          Assign Work Order to Vendor
        </h2>
        <form onSubmit={handleCreate} className="grid sm:grid-cols-4 gap-2.5">
          <input
            required
            placeholder="Job description (e.g., Lift sensor calibration)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <input
            required
            placeholder="Vendor / Provider name"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="lift">Lift</option>
            <option value="plumbing">Plumbing</option>
            <option value="electricity">Electricity</option>
            <option value="security">Security</option>
            <option value="housekeeping">Housekeeping</option>
            <option value="gardening">Gardening</option>
          </select>
          <input
            type="number"
            min="0"
            placeholder="Estimated amount (INR)"
            value={invoiceAmount}
            onChange={(e) => setInvoiceAmount(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Assigning...' : 'Assign Work Order'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        {jobs.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-slate-500">
            <Briefcase className="w-8 h-8 mx-auto opacity-50" />
            <p className="text-sm font-semibold">No work orders yet</p>
            <p className="text-xs">Assign a job above to track vendor execution and invoicing.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {jobs.map((job) => (
              <div key={job.id} className="py-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      <span className="font-mono text-emerald-600 mr-1.5">{job.jobCode}</span>
                      {job.title}
                    </p>
                    <p className="text-slate-500 mt-0.5 capitalize">
                      {job.vendorName} · {job.category} · Assigned {job.assignedDate} ·{' '}
                      <strong>{formatINR(Number(job.invoiceAmount || 0))}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(job)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Remove ${job.jobCode}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={job.jobStatus}
                    onChange={(e) =>
                      updateJob(
                        job,
                        { jobStatus: e.target.value as WorkOrder['jobStatus'] },
                        `${job.jobCode} status updated`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                  >
                    <option value="assigned">Assigned</option>
                    <option value="in_progress">In Progress</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                  </select>

                  <select
                    value={job.paymentStatus}
                    onChange={(e) =>
                      updateJob(
                        job,
                        {
                          paymentStatus: e.target.value as WorkOrder['paymentStatus'],
                          invoiceNumber:
                            job.invoiceNumber || `VINV-${job.jobCode.replace('WO-', '')}`,
                        },
                        `${job.jobCode} invoice updated`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                  >
                    <option value="unbilled">Unbilled</option>
                    <option value="submitted">Invoice Submitted</option>
                    <option value="approved">Approved</option>
                    <option value="paid">Paid</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
