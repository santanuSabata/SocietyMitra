import { useEffect, useState } from 'react';
import { QrCode, Plus, XCircle } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { QrPassModal } from '../../components/QrPassModal';

interface Invite {
  id: number;
  flatNumber: string;
  visitorName: string;
  visitorPhone: string | null;
  purpose: string;
  vehiclePlate: string | null;
  inviteType: string;
  passCode: string;
  validUntil: string;
  status: string;
}

export function PreApproveGuestsPage() {
  const { notify } = useToast();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [open, setOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInvite, setQrInvite] = useState<Invite | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const [form, setForm] = useState({
    visitorName: '',
    visitorPhone: '',
    purpose: 'guest',
    vehiclePlate: '',
    inviteType: 'single_use',
    validHours: 24,
  });

  const load = async () => {
    try {
      const { data } = await api.get<{ invites: Invite[] }>('/gate/invites');
      setInvites(data.invites);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/gate/invites', form);
      notify(`Gate pass ${data.invite.passCode} generated!`);
      setOpen(false);
      setForm({
        visitorName: '',
        visitorPhone: '',
        purpose: 'guest',
        vehiclePlate: '',
        inviteType: 'single_use',
        validHours: 24,
      });
      setQrInvite(data.invite);
      setQrDataUrl(data.qrDataUrl);
      setQrOpen(true);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openQr = async (invite: Invite) => {
    setQrInvite(invite);
    setQrDataUrl(null);
    setQrOpen(true);
    try {
      const { data } = await api.get(`/gate/invites/${invite.id}/qr`);
      setQrDataUrl(data.qrDataUrl);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCancel = async (id: number) => {
    try {
      await api.patch(`/gate/invites/${id}/cancel`);
      notify('Invite cancelled');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Pre-Approve Guests & Deliveries
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate instant 6-digit Gate Pass Codes & printable QR passes for faster entry.
          </p>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          New Gate Pass
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {invites.map((inv) => (
          <div
            key={inv.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {inv.visitorName}
                  </h3>
                  <p className="text-xs text-slate-500 capitalize">
                    Flat {inv.flatNumber} • {inv.purpose} • {inv.inviteType.replace('_', ' ')}
                  </p>
                </div>
                <StatusBadge status={inv.status} />
              </div>

              <div className="mt-4 py-2.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-center">
                <p className="text-[10px] uppercase tracking-widest text-emerald-700 dark:text-emerald-300 font-semibold">
                  6-Digit Gate Pass OTP
                </p>
                <p className="font-mono text-2xl font-bold tracking-[0.2em] text-emerald-900 dark:text-emerald-200 mt-0.5">
                  {inv.passCode}
                </p>
              </div>
              <p className="text-xs text-slate-500 mt-3">
                Valid until {formatDateTime(inv.validUntil)}
              </p>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={() => openQr(inv)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <QrCode className="w-3.5 h-3.5" /> View QR Pass
              </button>
              {inv.status === 'active' && (
                <button
                  onClick={() => handleCancel(inv.id)}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600"
                  title="Cancel invite"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Pre-Approved Gate Pass">
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            required
            placeholder="Guest / Delivery Person Name"
            value={form.visitorName}
            onChange={(e) => setForm({ ...form, visitorName: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            placeholder="Phone Number (optional)"
            value={form.visitorPhone}
            onChange={(e) => setForm({ ...form, visitorPhone: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="guest">Guest</option>
              <option value="delivery">Delivery</option>
              <option value="cab">Cab / Taxi</option>
              <option value="vendor">Service Vendor</option>
            </select>
            <select
              value={form.inviteType}
              onChange={(e) => setForm({ ...form, inviteType: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="single_use">Single Use</option>
              <option value="recurring">Recurring Pass</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Vehicle Plate (optional)"
              value={form.vehiclePlate}
              onChange={(e) => setForm({ ...form, vehiclePlate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
            <input
              type="number"
              min={1}
              max={720}
              placeholder="Valid hours"
              value={form.validHours}
              onChange={(e) => setForm({ ...form, validHours: Number(e.target.value) })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Generate 6-Digit OTP & QR Pass
          </button>
        </form>
      </Modal>

      <QrPassModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        invite={qrInvite}
        qrDataUrl={qrDataUrl}
      />
    </div>
  );
}
