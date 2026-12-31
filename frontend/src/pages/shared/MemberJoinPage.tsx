import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FilePlus2,
  KeyRound,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api, formatDate, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  MEMBER_DOC_TYPES,
  MEMBER_RELATIONS,
  isSafeAttachmentUrl,
  isValidInviteTokenFormat,
  maskReferenceLast4,
  validateAttachmentFile,
  type AttachedMemberDocument,
  type MemberDocType,
  type MemberRelation,
} from '../../utils/memberRegistration';

interface LookupInvite {
  id: number;
  token: string;
  tenantId: number;
  societyName: string;
  flatNumber: string;
  relation: MemberRelation;
  recipientName: string;
  recipientEmail: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
}

export function MemberJoinPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loginWithGoogle } = useAuth();
  const { notify } = useToast();

  const initialToken = (searchParams.get('token') || '').trim().toUpperCase();
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [activeToken, setActiveToken] = useState(initialToken);

  const [checking, setChecking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [invite, setInvite] = useState<LookupInvite | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submittedMember, setSubmittedMember] = useState<{
    memberCode: string;
    fullName: string;
    societyName: string;
    flatNumber: string;
    email: string;
    attachedCount: number;
  } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    relation: 'owner' as MemberRelation,
    flatNumber: '',
    phone: '',
    email: '',
    moveInDate: new Date().toISOString().split('T')[0],
    emergencyContact: '',
    vehicleNumber: '',
  });

  const [docs, setDocs] = useState<AttachedMemberDocument[]>([]);
  const [docType, setDocType] = useState<MemberDocType>('id_proof');
  const [docUrl, setDocUrl] = useState('');
  const [docRef, setDocRef] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const lookupInviteToken = async (rawToken: string) => {
    const clean = rawToken.trim().toUpperCase();
    if (!clean) return;
    if (!isValidInviteTokenFormat(clean)) {
      setInvite(null);
      setLookupError('The registration code format is invalid. Please use the full link shared by your society admin.');
      return;
    }
    setChecking(true);
    setLookupError(null);
    try {
      const { data } = await api.get('/member-invites/lookup', { params: { token: clean } });
      if (!data.valid) {
        setInvite(null);
        setLookupError(data.reason || 'This registration link is no longer active.');
        return;
      }
      const inv = data.invite as LookupInvite;
      setInvite(inv);
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || inv.recipientName || user?.name || '',
        relation: inv.relation || prev.relation,
        flatNumber: inv.flatNumber || prev.flatNumber,
        email: inv.recipientEmail || user?.email || prev.email,
      }));
    } catch (err) {
      setInvite(null);
      setLookupError(getApiError(err, 'Could not find this registration link in your workspace.'));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (user && activeToken) {
      lookupInviteToken(activeToken);
    }
  }, [user, activeToken]);

  const handleGoogleStart = async () => {
    if (typeof window !== 'undefined' && activeToken) {
      sessionStorage.setItem('sm_return_member_join', `/member-join?token=${encodeURIComponent(activeToken)}`);
    }
    setSigningIn(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      notify(getApiError(err, 'Google sign-in failed. Please try again.'), 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleManualTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tokenInput.trim().toUpperCase();
    setActiveToken(clean);
    setSearchParams({ token: clean });
  };

  const handleAddAttachment = () => {
    const fileName = selectedFile?.name || (docUrl.trim() ? `${docType}_document.pdf` : '');
    if (!fileName) {
      notify('Select a file or paste a secure https:// document link first.', 'error');
      return;
    }
    const fCheck = validateAttachmentFile({ name: fileName, size: selectedFile?.size });
    if (!fCheck.valid) {
      notify(fCheck.error || 'Unsupported file.', 'error');
      return;
    }
    if (docUrl.trim() && !isSafeAttachmentUrl(docUrl.trim())) {
      notify('Document link must start with https:// or http://.', 'error');
      return;
    }
    if (docs.length >= 8) {
      notify('You can attach up to 8 documents during registration.', 'error');
      return;
    }
    const next: AttachedMemberDocument = {
      id: `att_${Date.now()}_${docs.length + 1}`,
      docType,
      fileName,
      fileSize: selectedFile?.size,
      fileUrl: docUrl.trim() || undefined,
      refLast4: docRef.trim() ? maskReferenceLast4(docRef.trim()) : undefined,
      uploadedAt: new Date().toISOString(),
      uploadedBy: form.fullName.trim() || user?.name || 'Member',
      verified: false,
    };
    setDocs((prev) => [...prev, next]);
    setSelectedFile(null);
    setDocUrl('');
    setDocRef('');
    notify(`Attached ${fileName}.`);
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setSubmitting(true);
    try {
      const { data } = await api.post('/member-invites/submit', {
        token: invite.token,
        ...form,
        flatNumber: invite.flatNumber || form.flatNumber,
        attachedDocs: docs,
      });
      const m = data.member;
      setSubmittedMember({
        memberCode: String(m.memberCode || `MEM-${m.id}`),
        fullName: String(m.fullName),
        societyName: String(m.societyName || invite.societyName),
        flatNumber: String(m.flatNumber),
        email: String(m.email || form.email),
        attachedCount: docs.length,
      });
      notify('Registration submitted! Waiting for society admin verification.');
    } catch (err) {
      notify(getApiError(err, 'Could not submit registration.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f8fb] dark:bg-[#090d16] py-8 px-4 flex items-start justify-center">
      <div className="w-full max-w-2xl rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Top Brand Banner */}
        <div className="bg-gradient-to-r from-[#0f2747] via-[#133258] to-emerald-900 text-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-600 rounded-2xl">
              <img src="/logo.svg" alt="Society Mitra" className="w-7 h-7" />
            </div>
            <div>
              <p className="font-display text-xl font-extrabold tracking-tight">Society Mitra</p>
              <p className="text-xs text-emerald-200">Invited Member Registration &amp; Verification</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-6 text-[11px]">
            {[
              { icon: KeyRound, label: '1. Verify Link' },
              { icon: Paperclip, label: '2. Register & Attach' },
              { icon: UserCheck, label: '3. Admin Activates Login' },
            ].map((st) => {
              const Icon = st.icon;
              return (
                <div key={st.label} className="rounded-xl bg-white/10 border border-white/10 px-2.5 py-2 flex items-center gap-1.5">
                  <Icon className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="font-semibold truncate">{st.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {submittedMember ? (
            <div className="text-center space-y-4 py-4">
              <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white">
                Registration Submitted
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                Thank you, <strong>{submittedMember.fullName}</strong>. Your registration for{' '}
                <strong>{submittedMember.societyName} · Flat {submittedMember.flatNumber}</strong> is now awaiting Society Admin verification. Once verified, the admin will activate your login (<strong>{submittedMember.email}</strong>).
              </p>

              <div className="grid sm:grid-cols-3 gap-3 text-left max-w-lg mx-auto pt-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500">Member Code</p>
                  <p className="font-mono font-bold text-sm text-[#0f2747] dark:text-white mt-0.5">{submittedMember.memberCode}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500">Login Status</p>
                  <p className="font-semibold text-sm text-amber-600 mt-0.5">Pending Verification</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                  <p className="text-[11px] text-slate-500">Attachments</p>
                  <p className="font-semibold text-sm text-slate-800 dark:text-slate-200 mt-0.5">{submittedMember.attachedCount} uploaded</p>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/member-registration')}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  Track Verification &amp; Attach Proofs
                </button>
                <Link
                  to="/"
                  className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  Go to Home
                </Link>
              </div>
            </div>
          ) : !user ? (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white">
                  Complete your society registration
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Sign in with your Google account so we can attach your verified email to your flat. Your login stays pending until your Society Admin verifies your details.
                </p>
              </div>

              {activeToken && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">Invite link detected</p>
                    <p className="font-mono text-xs text-emerald-700 dark:text-emerald-300 truncate">{activeToken}</p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleStart}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm disabled:opacity-60"
              >
                {signingIn ? 'Signing in...' : 'Continue with Google to Register'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="text-center">
                <Link to="/login" className="text-xs font-semibold text-slate-500 hover:text-[#0f2747] dark:hover:text-white">
                  Back to Sign In
                </Link>
              </div>
            </div>
          ) : !activeToken || lookupError ? (
            <div className="space-y-5">
              {lookupError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-sm text-rose-900 dark:text-rose-200">Invite link unavailable</p>
                    <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">{lookupError}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleManualTokenSubmit} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Enter Registration Invite Code
                  <input
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                    placeholder="SMINV-XXXX-XXXX-XXXX"
                    className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-sm uppercase"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-sm font-semibold"
                >
                  Validate Invite Code
                </button>
              </form>

              <p className="text-xs text-slate-500 text-center">
                Only invite links issued inside your active society workspace can be validated here.{' '}
                <Link to="/member-registration" className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline">
                  Return to Member Registration
                </Link>
              </p>
            </div>
          ) : checking || !invite ? (
            <div className="py-12 text-center text-sm text-slate-500 animate-pulse">
              Validating your society registration link...
            </div>
          ) : (
            <form onSubmit={handleSubmitRegistration} className="space-y-5">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <p className="font-semibold text-sm text-[#0f2747] dark:text-white">{invite.societyName}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Link valid until {formatDate(invite.expiresAt)} · {invite.maxUses - invite.usedCount} slot{invite.maxUses - invite.usedCount === 1 ? '' : 's'} remaining
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  {invite.token}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Full Legal Name *
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Your full name"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Member Role *
                  <select
                    value={form.relation}
                    onChange={(e) => setForm({ ...form, relation: e.target.value as MemberRelation })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {MEMBER_RELATIONS.map((r) => (
                      <option key={r.key} value={r.key}>{r.label}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Attached Flat / Unit Number *
                  <input
                    required
                    readOnly={Boolean(invite.flatNumber)}
                    value={invite.flatNumber || form.flatNumber}
                    onChange={(e) => setForm({ ...form, flatNumber: e.target.value.toUpperCase() })}
                    placeholder="e.g., A-102"
                    className={`mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm uppercase ${
                      invite.flatNumber ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-600' : 'bg-white dark:bg-slate-800'
                    }`}
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Mobile Number *
                  <input
                    required
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Login Email (Activated After Verification) *
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Move-In Date
                  <input
                    type="date"
                    value={form.moveInDate}
                    onChange={(e) => setForm({ ...form, moveInDate: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Emergency Contact
                  <input
                    type="tel"
                    value={form.emergencyContact}
                    onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                    placeholder="Optional phone"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Vehicle Number
                  <input
                    value={form.vehicleNumber}
                    onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })}
                    placeholder="e.g., MH12AB1234"
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
                  />
                </label>
              </div>

              {/* Attach Verification Proofs */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-slate-50/60 dark:bg-slate-800/30">
                <div>
                  <h2 className="text-sm font-bold text-[#0f2747] dark:text-white flex items-center gap-1.5">
                    <FilePlus2 className="w-4 h-4 text-emerald-600" /> Attach Verification Documents
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Attach ID proof, sale deed, or rental agreement (PDF/JPG/PNG/WEBP, max 5 MB) — or add them after verification.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    aria-label="Document type"
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as MemberDocType)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  >
                    {MEMBER_DOC_TYPES.map((dt) => (
                      <option key={dt.key} value={dt.key}>{dt.label}</option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={docRef}
                    onChange={(e) => setDocRef(e.target.value)}
                    placeholder="Doc last 4 digits (optional)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#0f2747] file:text-white file:text-xs file:font-semibold"
                  />
                  <input
                    type="url"
                    value={docUrl}
                    onChange={(e) => setDocUrl(e.target.value)}
                    placeholder="Or https:// drive/storage link"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAddAttachment}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                >
                  <Paperclip className="w-3.5 h-3.5" /> Add Attachment
                </button>

                {docs.length > 0 && (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-700 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    {docs.map((d) => (
                      <li key={d.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{d.fileName}</p>
                          <p className="text-[11px] text-slate-500 capitalize">
                            {d.docType.replace('_', ' ')}
                            {d.refLast4 ? ` · Ref ****${d.refLast4}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${d.fileName}`}
                          onClick={() => setDocs((prev) => prev.filter((item) => item.id !== d.id))}
                          className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-60"
              >
                {submitting ? 'Submitting Registration...' : 'Submit Registration for Admin Verification'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
