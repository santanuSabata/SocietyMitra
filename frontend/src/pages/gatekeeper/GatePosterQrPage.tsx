import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Printer,
  Download,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  ShieldCheck,
  ShieldAlert,
  CarFront,
  Smartphone,
  Clock,
  UserPlus,
  UserCheck,
  Ban,
  Trash2,
  Eye,
  Users,
  Search,
  RotateCcw,
  Building2,
} from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import {
  buildResidentGateQrUrl,
  computeResidentGateToken,
  normalizeLoginEmail,
  type GateBulkAllotment,
  type GatePosterConfig,
  type GateQrAllotment,
} from '../../utils/gatePoster';

interface PosterItem extends GatePosterConfig {
  societyName: string;
  qrUrl: string;
  qrDataUrl: string;
}

interface AllotmentItem extends GateQrAllotment {
  id: number;
  qrUrl: string;
  qrDataUrl: string;
}

interface ResidentOption {
  id: number;
  fullName: string;
  email: string;
  flatNumber: string;
}

interface GateEventRow {
  id: number;
  gateName: string;
  action: string;
  actorName: string | null;
  summary: string;
  createdAt: string;
}

interface PreviewModalData {
  id?: number;
  gateCode: string;
  residentName: string;
  residentEmail: string;
  flatNumber: string;
  vehiclePlate?: string | null;
  token: string;
  qrUrl: string;
  qrDataUrl: string;
}

async function downloadPosterPng(poster: PosterItem) {
  const w = 1200;
  const h = 1680;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = poster.accentHex;
  ctx.fillRect(0, 0, w, 290);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(poster.societyName.toUpperCase(), w / 2, 95);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 78px system-ui, -apple-system, sans-serif';
  ctx.fillText(poster.name, w / 2, 185);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '600 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${poster.helperLine}  ·  ${poster.location}`, w / 2, 245);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 50px system-ui, -apple-system, sans-serif';
  ctx.fillText('Scan to Open Gate', w / 2, 395);

  ctx.fillStyle = '#475569';
  ctx.font = '500 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('Allotted resident login required', w / 2, 445);

  const qrSize = 660;
  const qrX = (w - qrSize) / 2;
  const qrY = 500;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = poster.accentHex;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(qrX - 36, qrY - 36, qrSize + 72, qrSize + 72, 36);
  ctx.fill();
  ctx.stroke();

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = poster.qrDataUrl;
  });
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('1. Stop at Barrier     2. Scan QR Code     3. Login Verified', w / 2, 1290);

  ctx.fillStyle = '#334155';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(poster.defaultFloorHint, w / 2, 1355);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, h - 190, w, 190);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 24px ui-monospace, monospace';
  ctx.fillText(`GATE ID: ${poster.code}   ·   DIRECTION: ${poster.direction.toUpperCase()}`, w / 2, h - 120);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Security Helpline: ${poster.guardPhone}`, w / 2, h - 62);

  const link = document.createElement('a');
  link.download = `SocietyMitra-Gate-Poster-${poster.code}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

async function downloadAllotmentPng(allotment: PreviewModalData, poster: PosterItem) {
  const w = 1000;
  const h = 1360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = poster.accentHex;
  ctx.fillRect(0, 0, w, 240);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(poster.societyName.toUpperCase(), w / 2, 75);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
  ctx.fillText(poster.name, w / 2, 145);

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('PERSONAL ALLOTTED GATE QR PASS', w / 2, 198);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${allotment.residentName} · Flat ${allotment.flatNumber}`, w / 2, 320);

  ctx.fillStyle = '#475569';
  ctx.font = '500 26px ui-monospace, monospace';
  ctx.fillText(allotment.residentEmail, w / 2, 368);

  const qrSize = 580;
  const qrX = (w - qrSize) / 2;
  const qrY = 420;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = poster.accentHex;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(qrX - 30, qrY - 30, qrSize + 60, qrSize + 60, 28);
  ctx.fill();
  ctx.stroke();

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = allotment.qrDataUrl;
  });
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('Valid only when signed in with the email above.', w / 2, 1105);

  if (allotment.vehiclePlate) {
    ctx.fillStyle = '#059669';
    ctx.font = 'bold 28px ui-monospace, monospace';
    ctx.fillText(`Vehicle: ${allotment.vehiclePlate}`, w / 2, 1155);
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, h - 130, w, 130);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px ui-monospace, monospace';
  ctx.fillText(`GATE: ${poster.code}   ·   TOKEN: ${allotment.token}`, w / 2, h - 58);

  const link = document.createElement('a');
  link.download = `SocietyMitra-QR-${poster.code}-${allotment.flatNumber}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function GatePosterQrPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const [posters, setPosters] = useState<PosterItem[]>([]);
  const [allotments, setAllotments] = useState<AllotmentItem[]>([]);
  const [bulkAllotments, setBulkAllotments] = useState<GateBulkAllotment[]>([]);
  const [totalSocietyFlats, setTotalSocietyFlats] = useState(600);
  const [residents, setResidents] = useState<ResidentOption[]>([]);
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [activeCode, setActiveCode] = useState('MAIN-ENTRY');
  const [history, setHistory] = useState<GateEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Allotment form & bulk actions state
  const [selectedResidentId, setSelectedResidentId] = useState('');
  const [residentEmail, setResidentEmail] = useState('');
  const [residentName, setResidentName] = useState('');
  const [flatNumber, setFlatNumber] = useState('A-102');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [submittingAllot, setSubmittingAllot] = useState(false);
  const [bulkBusy, setBulkBusy] = useState<'single' | 'all' | 'clear' | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [removeFlatInput, setRemoveFlatInput] = useState('');

  // Personal QR modal state
  const [previewAllotment, setPreviewAllotment] = useState<PreviewModalData | null>(null);
  const [copiedPersonal, setCopiedPersonal] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, hRes] = await Promise.all([
        api.get<{
          posters: PosterItem[];
          allotments?: AllotmentItem[];
          bulkAllotments?: GateBulkAllotment[];
          totalSocietyFlats?: number;
          residents?: ResidentOption[];
          currentUserEmail?: string;
        }>('/gate/posters'),
        api.get<{ events: GateEventRow[] }>('/gate/poster/history'),
      ]);
      setPosters(pRes.data.posters || []);
      setAllotments(pRes.data.allotments || []);
      setBulkAllotments(pRes.data.bulkAllotments || []);
      setTotalSocietyFlats(pRes.data.totalSocietyFlats || 600);
      setResidents(pRes.data.residents || []);
      setCurrentUserEmail(pRes.data.currentUserEmail || '');
      setHistory(hRes.data.events || []);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const activePoster = posters.find((p) => p.code === activeCode) || posters[0] || null;

  const activeBulk = useMemo(
    () => bulkAllotments.find((b) => b.gateCode === activePoster?.code) || null,
    [bulkAllotments, activePoster?.code]
  );

  const activeAllotments = useMemo(
    () => allotments.filter((a) => a.gateCode === activePoster?.code),
    [allotments, activePoster?.code]
  );

  // Residents covered via the bulk All-Flats grant who aren't explicitly listed or removed
  const bulkResidentMembers = useMemo(() => {
    if (!activeBulk?.enabled || !activePoster) return [];
    const individualEmails = new Set(
      activeAllotments.map((a) => normalizeLoginEmail(a.residentEmail))
    );
    const excludedEmails = new Set(
      (activeBulk.excludedEmails || []).map((e) => normalizeLoginEmail(e))
    );
    const excludedFlats = new Set(
      (activeBulk.excludedFlats || []).map((f) => String(f || '').toUpperCase())
    );
    return residents
      .filter((r) => {
        const email = normalizeLoginEmail(r.email);
        const flat = String(r.flatNumber || '').toUpperCase();
        return (
          email &&
          !individualEmails.has(email) &&
          !excludedEmails.has(email) &&
          !excludedFlats.has(flat)
        );
      })
      .map((r) => ({
        email: normalizeLoginEmail(r.email),
        name: r.fullName || 'Resident',
        flatNumber: r.flatNumber || '—',
        token: computeResidentGateToken(activePoster.code, r.email),
      }));
  }, [activeBulk, activePoster, activeAllotments, residents]);

  const queryNorm = memberSearch.trim().toLowerCase();

  const filteredIndividualAllotments = useMemo(() => {
    if (!queryNorm) return activeAllotments;
    return activeAllotments.filter(
      (a) =>
        a.residentName.toLowerCase().includes(queryNorm) ||
        a.residentEmail.toLowerCase().includes(queryNorm) ||
        a.flatNumber.toLowerCase().includes(queryNorm) ||
        String(a.vehiclePlate || '').toLowerCase().includes(queryNorm)
    );
  }, [activeAllotments, queryNorm]);

  const filteredBulkMembers = useMemo(() => {
    if (!queryNorm) return bulkResidentMembers;
    return bulkResidentMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(queryNorm) ||
        m.email.toLowerCase().includes(queryNorm) ||
        m.flatNumber.toLowerCase().includes(queryNorm)
    );
  }, [bulkResidentMembers, queryNorm]);

  const removedCount =
    (activeBulk?.excludedEmails?.length || 0) + (activeBulk?.excludedFlats?.length || 0);

  const getGateTabLabel = (gateCode: string) => {
    const bulk = bulkAllotments.find((b) => b.gateCode === gateCode);
    if (bulk?.enabled) {
      const removed = (bulk.excludedEmails?.length || 0) + (bulk.excludedFlats?.length || 0);
      const count = Math.max(0, (bulk.totalFlats || totalSocietyFlats) - removed);
      return `All ${count} flats`;
    }
    const activeCount = allotments.filter((a) => a.gateCode === gateCode && a.status === 'active').length;
    return `${activeCount} allotted`;
  };

  const invalidTestUrl = useMemo(() => {
    if (!activePoster) return '/gate-pass';
    const otherEmail = 'other.resident@example.com';
    const token = computeResidentGateToken(activePoster.code, otherEmail);
    return `/gate-pass?gate=${encodeURIComponent(activePoster.code)}&dir=${encodeURIComponent(
      activePoster.direction
    )}&for=${encodeURIComponent(otherEmail)}&token=${encodeURIComponent(token)}`;
  }, [activePoster]);

  const handleCopyLink = async () => {
    if (!activePoster) return;
    try {
      await navigator.clipboard.writeText(activePoster.qrUrl);
      setCopied(true);
      notify('Gate Poster QR link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Could not copy link automatically.', 'error');
    }
  };

  const handleCopyPersonalLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPersonal(true);
      notify('Resident personal QR link copied!');
      setTimeout(() => setCopiedPersonal(false), 2000);
    } catch {
      notify('Could not copy link automatically.', 'error');
    }
  };

  const handleDownload = async () => {
    if (!activePoster) return;
    try {
      await downloadPosterPng(activePoster);
      notify(`Downloaded poster for ${activePoster.name}`);
    } catch {
      notify('Could not generate poster PNG.', 'error');
    }
  };

  const handleSelectResident = (val: string) => {
    setSelectedResidentId(val);
    if (!val) return;
    const found = residents.find((r) => String(r.id) === val);
    if (found) {
      setResidentEmail(found.email || '');
      setResidentName(found.fullName || '');
      setFlatNumber(found.flatNumber || 'A-101');
    }
  };

  const handleUseMyLogin = () => {
    if (!currentUserEmail) return;
    setSelectedResidentId('');
    setResidentEmail(currentUserEmail);
    if (!residentName.trim()) {
      setResidentName(currentUserEmail.split('@')[0]);
    }
  };

  const handleAllotAllFlats = async (scope: 'gate' | 'all_gates') => {
    if (!activePoster) return;
    setBulkBusy(scope === 'all_gates' ? 'all' : 'single');
    try {
      const { data } = await api.post<{ totalFlats: number; gatesUpdated: number }>(
        '/gate/allotments/all-flats',
        { gateCode: activePoster.code, scope }
      );
      notify(
        scope === 'all_gates'
          ? `All ${data.totalFlats} flats allotted across all ${data.gatesUpdated} gates!`
          : `All ${data.totalFlats} flats allotted to ${activePoster.name}!`,
        'success'
      );
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBulkBusy(null);
    }
  };

  const handleClearAllFlats = async () => {
    if (!activePoster) return;
    setBulkBusy('clear');
    try {
      await api.delete(`/gate/allotments/all-flats/${encodeURIComponent(activePoster.code)}`);
      notify(`Cleared all-flats allotment for ${activePoster.name}.`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBulkBusy(null);
    }
  };

  const handleAllotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePoster || !residentEmail.trim()) return;
    setSubmittingAllot(true);
    try {
      const { data } = await api.post<{ allotment: AllotmentItem }>('/gate/allotments', {
        gateCode: activePoster.code,
        residentEmail: residentEmail.trim(),
        residentName: residentName.trim() || residentEmail.trim().split('@')[0],
        flatNumber: flatNumber.trim() || 'A-102',
        vehiclePlate: vehiclePlate.trim() || undefined,
      });
      notify(`Allotted ${activePoster.name} QR to ${data.allotment.residentEmail}`, 'success');
      setSelectedResidentId('');
      setVehiclePlate('');
      await load();
      setPreviewAllotment(data.allotment);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmittingAllot(false);
    }
  };

  const handleToggleStatus = async (item: AllotmentItem) => {
    setBusyKey(`ind-${item.id}`);
    const nextStatus = item.status === 'active' ? 'revoked' : 'active';
    try {
      await api.patch(`/gate/allotments/${item.id}`, { status: nextStatus });
      notify(
        nextStatus === 'active'
          ? `Re-activated QR for ${item.residentEmail}`
          : `Revoked QR for ${item.residentEmail}`,
        'success'
      );
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveAllotment = async (item: AllotmentItem) => {
    setBusyKey(`ind-${item.id}`);
    try {
      await api.delete(`/gate/allotments/${item.id}`);
      notify(`Removed ${item.residentEmail} from ${activePoster?.name || item.gateCode} allotments.`);
      if (previewAllotment?.id === item.id) setPreviewAllotment(null);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveBulkMember = async (params: { residentEmail?: string; flatNumber?: string }) => {
    if (!activePoster) return;
    const key = `rm-${params.residentEmail || params.flatNumber}`;
    setBusyKey(key);
    try {
      await api.post('/gate/allotments/remove-member', {
        gateCode: activePoster.code,
        residentEmail: params.residentEmail,
        flatNumber: params.flatNumber,
      });
      notify(
        `Removed ${params.residentEmail || `Flat ${params.flatNumber}`} from ${activePoster.name} QR allotments.`
      );
      setRemoveFlatInput('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreMember = async (params: { residentEmail?: string; flatNumber?: string }) => {
    if (!activePoster) return;
    const key = `res-${params.residentEmail || params.flatNumber}`;
    setBusyKey(key);
    try {
      await api.post('/gate/allotments/restore-member', {
        gateCode: activePoster.code,
        residentEmail: params.residentEmail,
        flatNumber: params.flatNumber,
      });
      notify(
        `Restored ${params.residentEmail || `Flat ${params.flatNumber}`} to ${activePoster.name}!`,
        'success'
      );
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const openBulkMemberQr = async (member: {
    email: string;
    name: string;
    flatNumber: string;
    token: string;
  }) => {
    if (!activePoster) return;
    try {
      const origin = window.location.origin;
      const qrUrl = buildResidentGateQrUrl(origin, activePoster, member.email);
      const qrDataUrl = await QRCode.toDataURL(qrUrl, {
        width: 420,
        margin: 2,
        errorCorrectionLevel: 'H',
      });
      setPreviewAllotment({
        gateCode: activePoster.code,
        residentName: member.name,
        residentEmail: member.email,
        flatNumber: member.flatNumber,
        token: member.token,
        qrUrl,
        qrDataUrl,
      });
    } catch {
      notify('Could not generate resident QR preview.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Gate QR Posters & Allotments
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Allot individual residents or grant all society flats in one click. Admins can remove any member at any time so their scan returns Invalid QR.
          </p>
        </div>

        {activePoster && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Download PNG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print A4 Poster
            </button>
          </div>
        )}
      </div>

      {/* Gate selector tabs (hidden on print) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 no-print">
        {posters.map((p) => {
          const isSelected = p.code === activePoster?.code;
          return (
            <button
              key={p.code}
              type="button"
              onClick={() => setActiveCode(p.code)}
              aria-pressed={isSelected}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm truncate">{p.name}</span>
                <span className="text-[11px] font-mono uppercase opacity-75">{p.direction}</span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className="text-xs opacity-75 truncate">{p.location}</p>
                <span className="text-[11px] font-semibold tabular-nums shrink-0 opacity-90">
                  {getGateTabLabel(p.code)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {loading || !activePoster ? (
        <div className="h-[520px] rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Printable A4 Gate Poster Preview */}
          <div className="lg:col-span-6 flex justify-center">
            <article className="w-full max-w-[540px] rounded-3xl overflow-hidden bg-white text-slate-900 border border-slate-200 shadow-lg print:shadow-none print:border-slate-300 print:max-w-none print:rounded-none">
              <div
                className="px-8 py-7 text-center text-white"
                style={{ backgroundColor: activePoster.accentHex }}
              >
                <p className="text-xs font-semibold tracking-widest uppercase opacity-90">
                  {activePoster.societyName}
                </p>
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-1">
                  {activePoster.name}
                </h2>
                <p className="text-sm font-medium opacity-90 mt-1.5">
                  {activePoster.helperLine} · {activePoster.location}
                </p>
              </div>

              <div className="px-8 py-8 flex flex-col items-center text-center space-y-5">
                <div>
                  <h3 className="text-2xl font-bold text-slate-900">Scan to Open Gate</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Only resident logins allotted to {activePoster.code} can open this barrier.
                  </p>
                </div>

                <div
                  className="p-5 rounded-3xl bg-slate-50 border-4"
                  style={{ borderColor: activePoster.accentHex }}
                >
                  <img
                    src={activePoster.qrDataUrl}
                    alt={`QR code for ${activePoster.name}`}
                    className="w-56 h-56 sm:w-64 sm:h-64 object-contain mx-auto"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3 w-full pt-2 text-center">
                  <div className="space-y-1">
                    <span className="inline-flex w-9 h-9 rounded-full bg-slate-100 text-slate-800 items-center justify-center">
                      <CarFront className="w-4 h-4" />
                    </span>
                    <p className="text-xs font-semibold text-slate-900">1. Stop at Barrier</p>
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex w-9 h-9 rounded-full bg-slate-100 text-slate-800 items-center justify-center">
                      <Smartphone className="w-4 h-4" />
                    </span>
                    <p className="text-xs font-semibold text-slate-900">2. Scan QR Code</p>
                  </div>
                  <div className="space-y-1">
                    <span className="inline-flex w-9 h-9 rounded-full bg-slate-100 text-slate-800 items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                    <p className="text-xs font-semibold text-slate-900">3. Login Verified</p>
                  </div>
                </div>

                <p className="text-xs text-slate-500">{activePoster.defaultFloorHint}</p>
              </div>

              <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono opacity-85">
                  Gate ID: {activePoster.code} · {activePoster.direction.toUpperCase()}
                </span>
                <span className="font-semibold">Guard Helpline: {activePoster.guardPhone}</span>
              </div>
            </article>
          </div>

          {/* Right column: Bulk All-Flats + Member Allotment Manager + Test Links + Recent Scans */}
          <div className="lg:col-span-6 space-y-5 no-print">
            {/* Allotted Resident Logins Section */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="p-2.5 rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                    <UserCheck className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Allotted Resident Logins ({activePoster.name})
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Grant all {totalSocietyFlats} flats in one click or manage members individually.
                    </p>
                  </div>
                </div>
                {isAdmin && currentUserEmail && (
                  <button
                    type="button"
                    onClick={handleUseMyLogin}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap"
                  >
                    Use my login
                  </button>
                )}
              </div>

              {/* Single-click Allot All Flats Action Bar */}
              {isAdmin ? (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/80 bg-emerald-50/60 dark:bg-emerald-950/25 p-3.5 space-y-2.5">
                  {activeBulk?.enabled ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Building2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                        <div className="text-xs">
                          <p className="font-bold text-emerald-900 dark:text-emerald-200">
                            All {activeBulk.totalFlats || totalSocietyFlats} flats allotted to {activePoster.name}
                          </p>
                          <p className="text-emerald-700/90 dark:text-emerald-300/80">
                            {removedCount > 0
                              ? `${removedCount} member${removedCount > 1 ? 's' : ''} removed (blocked with Invalid QR)`
                              : 'All resident logins can open this gate unless removed below.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={bulkBusy !== null}
                        onClick={handleClearAllFlats}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60 whitespace-nowrap"
                      >
                        {bulkBusy === 'clear' ? 'Clearing...' : 'Remove All-Flats'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        Want every flat owner in the society to use this gate right away?
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => handleAllotAllFlats('gate')}
                      className="sm:col-span-2 inline-flex items-center justify-center gap-2 py-2 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
                    >
                      <Users className="w-4 h-4" />
                      {bulkBusy === 'single'
                        ? 'Allotting all flats...'
                        : `Allot All Flats (${totalSocietyFlats})`}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => handleAllotAllFlats('all_gates')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                    >
                      {bulkBusy === 'all' ? 'Allotting...' : 'All 4 Gates'}
                    </button>
                  </div>

                  {/* Quick remove by flat number when All-Flats is active */}
                  {activeBulk?.enabled && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const cleaned = removeFlatInput.trim().toUpperCase();
                        if (!cleaned) return;
                        handleRemoveBulkMember({ flatNumber: cleaned });
                      }}
                      className="pt-2 border-t border-emerald-200/70 dark:border-emerald-900/60 flex gap-2"
                    >
                      <input
                        type="text"
                        placeholder="Remove specific flat (e.g., B-404)"
                        value={removeFlatInput}
                        onChange={(e) => setRemoveFlatInput(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-emerald-300/80 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs font-mono uppercase text-slate-900 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={!removeFlatInput.trim() || busyKey !== null}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                      >
                        Remove Flat
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
                  Read-only view. Switch to Admin role to allot all flats or remove members.
                </p>
              )}

              {/* Add single member allotment form (Admin) */}
              {isAdmin && (
                <form
                  onSubmit={handleAllotSubmit}
                  className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 border border-slate-200/80 dark:border-slate-700/80"
                >
                  {residents.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Pick an existing resident (optional)
                      </label>
                      <select
                        value={selectedResidentId}
                        onChange={(e) => handleSelectResident(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="">Select resident or enter email manually below...</option>
                        {residents.map((r) => (
                          <option key={r.id} value={String(r.id)}>
                            {r.fullName} · Flat {r.flatNumber} ({r.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Resident Login Email *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="resident@example.com"
                        value={residentEmail}
                        onChange={(e) => setResidentEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Resident Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Priya Sharma"
                        value={residentName}
                        onChange={(e) => setResidentName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Flat
                        </label>
                        <input
                          type="text"
                          placeholder="A-102"
                          value={flatNumber}
                          onChange={(e) => setFlatNumber(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono uppercase text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Plate
                        </label>
                        <input
                          type="text"
                          placeholder="Optional"
                          value={vehiclePlate}
                          onChange={(e) => setVehiclePlate(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono uppercase text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingAllot || !residentEmail.trim()}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    {submittingAllot ? 'Allotting QR...' : `Allot ${activePoster.code} QR to Resident`}
                  </button>
                </form>
              )}

              {/* Search allotted members */}
              {(activeAllotments.length > 0 || bulkResidentMembers.length > 0) && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search allotted members by name, email, or flat..."
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {/* Member rows */}
              {filteredIndividualAllotments.length === 0 && filteredBulkMembers.length === 0 ? (
                activeBulk?.enabled ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    {queryNorm
                      ? 'No allotted members match your search.'
                      : 'All society flats are active under the All-Flats grant.'}
                  </p>
                ) : (
                  <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3.5">
                    No resident logins are allotted to {activePoster.name} yet. Click{' '}
                    <strong>Allot All Flats</strong> or add a resident email above.
                  </p>
                )
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {filteredIndividualAllotments.map((item) => {
                    const isRevoked = item.status === 'revoked';
                    const isBusy = busyKey === `ind-${item.id}`;
                    return (
                      <div key={`ind-${item.id}`} className="py-3 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.residentName} · Flat {item.flatNumber}
                              {item.vehiclePlate ? (
                                <span className="ml-1.5 font-mono font-semibold text-slate-500 dark:text-slate-400">
                                  ({item.vehiclePlate})
                                </span>
                              ) : null}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {item.residentEmail}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                              isRevoked
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}
                          >
                            {isRevoked ? 'Revoked' : 'Active'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewAllotment(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View / Print QR
                          </button>
                          <Link
                            to={`/gate-pass?gate=${encodeURIComponent(item.gateCode)}&dir=${encodeURIComponent(
                              activePoster.direction
                            )}&for=${encodeURIComponent(item.residentEmail)}&token=${encodeURIComponent(
                              item.token
                            )}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Test Scan
                          </Link>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleStatus(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                {isRevoked ? 'Activate' : 'Revoke'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRemoveAllotment(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {filteredBulkMembers.map((member) => {
                    const isBusy = busyKey === `rm-${member.email}`;
                    return (
                      <div key={`bulk-${member.email}`} className="py-3 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {member.name} · Flat {member.flatNumber}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {member.email}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                            All-Flats
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openBulkMemberQr(member)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View / Print QR
                          </button>
                          <Link
                            to={`/gate-pass?gate=${encodeURIComponent(activePoster.code)}&dir=${encodeURIComponent(
                              activePoster.direction
                            )}&for=${encodeURIComponent(member.email)}&token=${encodeURIComponent(
                              member.token
                            )}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Test Scan
                          </Link>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveBulkMember({ residentEmail: member.email })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Removed / Blocked Members sub-panel */}
              {removedCount > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    Removed / Blocked Members ({removedCount})
                  </p>
                  <div className="space-y-1.5">
                    {(activeBulk?.excludedEmails || []).map((email) => (
                      <div
                        key={`ex-email-${email}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 px-3 py-1.5 text-xs"
                      >
                        <span className="font-mono text-rose-800 dark:text-rose-200 truncate">
                          {email}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleRestoreMember({ residentEmail: email })}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                    {(activeBulk?.excludedFlats || []).map((flat) => (
                      <div
                        key={`ex-flat-${flat}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 px-3 py-1.5 text-xs"
                      >
                        <span className="font-mono text-rose-800 dark:text-rose-200">
                          Flat {flat}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleRestoreMember({ flatNumber: flat })}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Test resident scan flows */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
              <div className="flex items-start gap-3">
                <span className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <QrCode className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Test the Gate Scan Flow
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Try scanning the poster as your current login or test an Invalid QR bound to a different resident.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs font-mono text-slate-600 dark:text-slate-300 break-all">
                {activePoster.qrUrl}
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <Link
                  to={`/gate-pass?gate=${encodeURIComponent(activePoster.code)}&dir=${encodeURIComponent(
                    activePoster.direction
                  )}&token=${encodeURIComponent(new URL(activePoster.qrUrl).searchParams.get('token') || '')}`}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  Scan Poster ({activePoster.code})
                </Link>
                <Link
                  to={invalidTestUrl}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/35 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors"
                >
                  <ShieldAlert className="w-4 h-4" />
                  Test Invalid QR (Other Login)
                </Link>
              </div>
            </section>

            {/* Recent Poster & Invalid QR Events */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  Recent Gate Scans & Blocks
                </h3>
                <button
                  type="button"
                  onClick={load}
                  className="text-xs font-semibold text-emerald-600 hover:underline"
                >
                  Refresh
                </button>
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No gate poster scans yet. Allot flats or a login above and scan the poster to see activity here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {history.slice(0, 12).map((ev) => (
                    <div key={ev.id} className="py-2.5 text-xs">
                      <p
                        className={`font-medium ${
                          ev.action === 'denied'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {ev.summary}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {ev.gateName} · {ev.actorName || 'Resident'} · {formatDateTime(ev.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Resident Personal Bound QR Modal */}
      <Modal
        open={Boolean(previewAllotment && activePoster)}
        onClose={() => {
          setPreviewAllotment(null);
          setCopiedPersonal(false);
        }}
        title={previewAllotment ? `Personal Gate QR — ${previewAllotment.residentName}` : 'Personal Gate QR'}
        subtitle={
          previewAllotment && activePoster
            ? `${activePoster.name} (${activePoster.code}) · Bound exclusively to ${previewAllotment.residentEmail}`
            : undefined
        }
      >
        {previewAllotment && activePoster && (
          <div className="space-y-4 text-center">
            <div
              className="mx-auto inline-block p-4 rounded-2xl bg-slate-50 border-4"
              style={{ borderColor: activePoster.accentHex }}
            >
              <img
                src={previewAllotment.qrDataUrl}
                alt={`Personal gate QR for ${previewAllotment.residentEmail}`}
                className="w-56 h-56 object-contain mx-auto"
              />
            </div>

            <div className="text-xs space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                {previewAllotment.residentName} · Flat {previewAllotment.flatNumber}
              </p>
              <p className="font-mono text-slate-500 dark:text-slate-400">
                {previewAllotment.residentEmail}
              </p>
              <p className="text-[11px] text-slate-500">
                Scanning with any other login returns <strong>Invalid QR</strong>.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all text-left no-print">
              {previewAllotment.qrUrl}
            </div>

            <div className="grid grid-cols-3 gap-2 no-print">
              <button
                type="button"
                onClick={() => handleCopyPersonalLink(previewAllotment.qrUrl)}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {copiedPersonal ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPersonal ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadAllotmentPng(previewAllotment, activePoster).catch(() =>
                    notify('Could not generate resident QR PNG.', 'error')
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
