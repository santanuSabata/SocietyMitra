import { useEffect, useState } from 'react';
import { Megaphone, Send, Trash2, Users } from 'lucide-react';
import { formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  createExtRecord,
  deleteExtRecord,
  listExtRecords,
} from '../../firebase/enterpriseStore';
import type { BroadcastCategory, NotificationTarget } from '../../utils/enterpriseFeatures';

interface BroadcastItem {
  id: number;
  subject: string;
  body: string;
  broadcastCategory: BroadcastCategory;
  target: NotificationTarget;
  channels: ('in_app' | 'email' | 'sms' | 'whatsapp')[];
  estimatedRecipients: number;
  createdAt: string;
}

const CATEGORY_LABELS: Record<BroadcastCategory, string> = {
  announcement: 'Society Announcement',
  emergency: 'Emergency Notification',
  circular: 'Circular',
  meeting: 'Meeting Notice',
  event: 'Event Notification',
  maintenance_reminder: 'Maintenance Reminder',
  payment_reminder: 'Payment Reminder',
  birthday: 'Birthday Wish',
  festival: 'Festival Greeting',
};

export function TargetedAlertsPage() {
  const { notify } = useToast();
  const [items, setItems] = useState<BroadcastItem[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [broadcastCategory, setBroadcastCategory] = useState<BroadcastCategory>('announcement');
  const [scope, setScope] = useState<NotificationTarget['scope']>('all');
  const [towerCode, setTowerCode] = useState('A');
  const [floor, setFloor] = useState(1);
  const [flatNumber, setFlatNumber] = useState('A-102');
  const [channels, setChannels] = useState<BroadcastItem['channels']>(['in_app', 'email']);
  const [sending, setSending] = useState(false);

  const load = async () => {
    try {
      setItems(await listExtRecords<BroadcastItem>('sm_ext_broadcast'));
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const estimatedRecipients =
    scope === 'all' ? 600 : scope === 'tower' ? 100 : scope === 'floor' ? 10 : 1;

  const toggleChannel = (ch: BroadcastItem['channels'][number]) => {
    setChannels((prev) =>
      prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim() || channels.length === 0) {
      notify('Enter subject, message, and select at least one channel.', 'error');
      return;
    }
    setSending(true);
    try {
      const target: NotificationTarget =
        scope === 'all'
          ? { scope: 'all' }
          : scope === 'tower'
          ? { scope: 'tower', towerCode }
          : scope === 'floor'
          ? { scope: 'floor', towerCode, floor }
          : { scope: 'resident', flatNumber: flatNumber.trim().toUpperCase() };

      await createExtRecord('sm_ext_broadcast', subject.trim(), {
        subject: subject.trim(),
        body: body.trim(),
        broadcastCategory,
        target,
        channels,
        estimatedRecipients,
      });
      notify(`Targeted notification queued for ${estimatedRecipients} flat(s)!`, 'success');
      setSubject('');
      setBody('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteExtRecord(id);
      notify('Notification log deleted');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Targeted Broadcasts & Alerts
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Send announcements, reminders, emergency alerts, birthday wishes, or festival greetings to specific towers, floors, or flats across In-App, Email, SMS, and WhatsApp.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <form onSubmit={handleSend} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-2.5">
            <select
              value={broadcastCategory}
              onChange={(e) => setBroadcastCategory(e.target.value as BroadcastCategory)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as NotificationTarget['scope'])}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="all">Target: Entire Society (600 flats)</option>
              <option value="tower">Target: Specific Tower (100 flats)</option>
              <option value="floor">Target: Specific Floor (10 flats)</option>
              <option value="resident">Target: Specific Flat / Resident (1 flat)</option>
            </select>
          </div>

          {scope === 'tower' && (
            <select
              value={towerCode}
              onChange={(e) => setTowerCode(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {['A', 'B', 'C', 'D', 'E', 'F'].map((t) => (
                <option key={t} value={t}>
                  Tower {t}
                </option>
              ))}
            </select>
          )}

          {scope === 'floor' && (
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={towerCode}
                onChange={(e) => setTowerCode(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {['A', 'B', 'C', 'D', 'E', 'F'].map((t) => (
                  <option key={t} value={t}>
                    Tower {t}
                  </option>
                ))}
              </select>
              <select
                value={floor}
                onChange={(e) => setFloor(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((f) => (
                  <option key={f} value={f}>
                    Floor {f}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'resident' && (
            <input
              placeholder="Flat number (e.g., A-102)"
              value={flatNumber}
              onChange={(e) => setFlatNumber(e.target.value)}
              className="w-full sm:w-64 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono uppercase"
            />
          )}

          <input
            required
            placeholder="Subject / Headline"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={3}
            placeholder="Write your message..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['in_app', 'email', 'sms', 'whatsapp'] as const).map((ch) => {
                const active = channels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => toggleChannel(ch)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold uppercase ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {ch.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 tabular-nums">
              <Users className="w-4 h-4 text-emerald-600" />
              Est. audience: {estimatedRecipients} flat(s)
            </span>
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Sending...' : 'Send Targeted Broadcast'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-emerald-600" />
          Sent Broadcasts ({items.length})
        </h2>
        {items.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            No targeted broadcasts sent yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => (
              <div key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white">{item.subject}</p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{item.body}</p>
                  <p className="text-slate-500 mt-1">
                    {CATEGORY_LABELS[item.broadcastCategory] || item.broadcastCategory} · Scope:{' '}
                    <strong className="uppercase">{item.target?.scope}</strong> · Channels:{' '}
                    {(item.channels || []).join(', ').toUpperCase()} · {formatDateTime(item.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                  aria-label="Delete broadcast"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
