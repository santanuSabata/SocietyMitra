import { useEffect, useState } from 'react';
import { PhoneCall, ShieldAlert, Hash } from 'lucide-react';
import { api } from '../../api/client';

interface Contact {
  name: string;
  role: string;
  phone: string;
  ext: string;
}

export function EmergencyPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);

  useEffect(() => {
    api.get<{ contacts: Contact[] }>('/directory/emergency').then(({ data }) => {
      setContacts(data.contacts);
    });
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-rose-600 to-orange-600 text-white p-6 shadow-md">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-white/20">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Emergency SOS & Directory</h1>
            <p className="text-rose-100 text-sm">
              Quick-dial security gate, emergency services & society maintenance contacts.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {contacts.map((c) => (
          <div
            key={c.name}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                {c.role}
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">{c.name}</h3>
              <p className="mt-2 text-xs text-slate-500 flex items-center gap-1">
                <Hash className="w-3.5 h-3.5" /> Intercom Ext: <strong className="font-mono">{c.ext}</strong>
              </p>
            </div>
            <a
              href={`tel:${c.phone.replace(/\s+/g, '')}`}
              className="mt-4 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-sm font-semibold transition-colors"
            >
              <PhoneCall className="w-4 h-4" />
              {c.phone}
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}
