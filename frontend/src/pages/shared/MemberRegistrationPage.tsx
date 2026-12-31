import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  UserPlus,
  Search,
  Download,
  Trash2,
  Building2,
  AlertTriangle,
  ShieldCheck,
  Link2,
  Copy,
  Check,
  QrCode,
  Send,
  Paperclip,
  UserCheck,
  Ban,
  ExternalLink,
  Mail,
  MessageCircle,
  FileCheck2,
  KeyRound,
} from 'lucide-react';
import { api, formatDate, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { EmptyState } from '../../components/EmptyState';
import {
  MEMBER_DOC_TYPES,
  MEMBER_RELATIONS,
  MEMBER_STATUSES,
  buildMemberInviteUrl,
  canActivateMemberLogin,
  exportMembersToCsv,
  filterMembersBySociety,
  isSafeAttachmentUrl,
  maskReferenceLast4,
  normalizeLoginStatus,
  normalizeMemberStatus,
  normalizeVerificationStatus,
  validateAttachmentFile,
  validateMemberRegistration,
  type AttachedMemberDocument,
  type MemberDocType,
  type MemberInviteRecord,
  type MemberRecordLite,
  type MemberRelation,
  type MembershipStatus,
  type SocietyMemberCoverage,
  type SocietySummaryLite,
} from '../../utils/memberRegistration';

interface MemberApiResponse {
  societies: SocietySummaryLite[];
  members: MemberRecordLite[];
  coverage: SocietyMemberCoverage[];
}

const PAGE_SIZE = 25;

export function MemberRegistrationPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canManage = user?.role === 'admin' || user?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<'members' | 'invites'>('members');

  const [societies, setSocieties] = useState<SocietySummaryLite[]>([]);
  const [members, setMembers] = useState<MemberRecordLite[]>([]);
  const [coverage, setCoverage] = useState<SocietyMemberCoverage[]>([]);
  const [invites, setInvites] = useState<MemberInviteRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTenant, setSelectedTenant] = useState<number | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<MembershipStatus | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Register Member Modal
  const [openModal, setOpenModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    tenantId: '',
    flatNumber: '',
    fullName: '',
    relation: 'owner' as MemberRelation,
    phone: '',
    email: '',
    emergencyContact: '',
    moveInDate: new Date().toISOString().split('T')[0],
    vehicleNumber: '',
    initialStatus: (canManage ? 'approved' : 'pending') as MembershipStatus,
  });

  // Send Invite Modal
  const [openInviteModal, setOpenInviteModal] = useState(false);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    tenantId: '',
    flatNumber: '',
    relation: 'owner' as MemberRelation,
    recipientName: '',
    recipientEmail: '',
    recipientPhone: '',
    expiryHours: '168',
    maxUses: '1',
  });

  // Share Invite Modal (with QR)
  const [shareInvite, setShareInvite] = useState<MemberInviteRecord | null>(null);
  const [shareQrData, setShareQrData] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Verify & Activate Login Modal
  const [verifyTarget, setVerifyTarget] = useState<MemberRecordLite | null>(null);
  const [verifyFlat, setVerifyFlat] = useState('');
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyDocs, setVerifyDocs] = useState<AttachedMemberDocument[]>([]);
  const [verifyBusy, setVerifyBusy] = useState(false);

  // Attach Proofs & Flat Details Modal
  const [attachTarget, setAttachTarget] = useState<MemberRecordLite | null>(null);
  const [attachFlat, setAttachFlat] = useState('');
  const [attachVehicle, setAttachVehicle] = useState('');
  const [attachEmergency, setAttachEmergency] = useState('');
  const [attachDocs, setAttachDocs] = useState<AttachedMemberDocument[]>([]);
  const [docType, setDocType] = useState<MemberDocType>('id_proof');
  const [docUrl, setDocUrl] = useState('');
  const [docRef, setDocRef] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [attachBusy, setAttachBusy] = useState(false);

  // Confirmation dialogs
  const [deleteTarget, setDeleteTarget] = useState<MemberRecordLite | null>(null);
  const [deleteInviteTarget, setDeleteInviteTarget] = useState<MemberInviteRecord | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<MemberRecordLite | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [memRes, invRes] = await Promise.all([
        api.get<MemberApiResponse>('/member-registrations'),
        api.get<{ invites: MemberInviteRecord[] }>('/member-invites'),
      ]);
      const socList = Array.isArray(memRes.data.societies) ? memRes.data.societies : [];
      setSocieties(socList);
      setMembers(Array.isArray(memRes.data.members) ? memRes.data.members : []);
      setCoverage(Array.isArray(memRes.data.coverage) ? memRes.data.coverage : []);
      setInvites(Array.isArray(invRes.data.invites) ? invRes.data.invites : []);
      if (socList.length > 0 && !form.tenantId) {
        setForm((prev) => ({ ...prev, tenantId: String(socList[0].id) }));
      }
      if (socList.length > 0 && !inviteForm.tenantId) {
        setInviteForm((prev) => ({ ...prev, tenantId: String(socList[0].id) }));
      }
    } catch (err) {
      notify(getApiError(err, 'Failed to load society member registrations'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [selectedTenant, statusFilter, search]);

  useEffect(() => {
    if (!shareInvite || typeof window === 'undefined') {
      setShareQrData('');
      return;
    }
    const url = buildMemberInviteUrl(window.location.origin, shareInvite.token);
    QRCode.toDataURL(url, { width: 220, margin: 1 })
      .then(setShareQrData)
      .catch(() => setShareQrData(''));
  }, [shareInvite]);

  const filtered = useMemo(
    () =>
      filterMembersBySociety(members, {
        tenantId: selectedTenant,
        status: statusFilter,
        search,
      }),
    [members, selectedTenant, statusFilter, search]
  );

  const societiesNeedingMembers = useMemo(
    () => coverage.filter((c) => c.registrationRequired),
    [coverage]
  );

  const activeInvitesCount = useMemo(
    () => invites.filter((i) => i.status === 'active').length,
    [invites]
  );

  const pendingVerificationCount = useMemo(
    () =>
      members.filter(
        (m) => normalizeVerificationStatus(m.verificationStatus, m.membershipStatus) === 'pending'
      ).length,
    [members]
  );

  const myMemberRecord = useMemo(() => {
    if (!user) return null;
    const emailLower = String(user.email || '').toLowerCase();
    return (
      members.find(
        (m) =>
          (user.uid && m.linkedUserUid === user.uid) ||
          (emailLower && String(m.email || '').toLowerCase() === emailLower)
      ) || null
    );
  }, [members, user]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  const openRegisterForSociety = (tenantId?: number) => {
    const fallbackTenant =
      tenantId ?? (selectedTenant !== 'ALL' ? selectedTenant : societies[0]?.id || 1);
    setFormErrors({});
    setForm({
      tenantId: String(fallbackTenant),
      flatNumber: user?.role === 'resident' && user.flatNumber ? user.flatNumber : '',
      fullName: '',
      relation: user?.role === 'resident' ? 'family_member' : 'owner',
      phone: '',
      email: '',
      emergencyContact: '',
      moveInDate: new Date().toISOString().split('T')[0],
      vehicleNumber: '',
      initialStatus: canManage ? 'approved' : 'pending',
    });
    setOpenModal(true);
  };

  const openInviteModalForSociety = (tenantId?: number) => {
    const fallbackTenant =
      tenantId ?? (selectedTenant !== 'ALL' ? selectedTenant : societies[0]?.id || 1);
    setInviteForm({
      tenantId: String(fallbackTenant),
      flatNumber: '',
      relation: 'owner',
      recipientName: '',
      recipientEmail: '',
      recipientPhone: '',
      expiryHours: '168',
      maxUses: '1',
    });
    setOpenInviteModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateMemberRegistration({
      tenantId: form.tenantId,
      flatNumber: form.flatNumber,
      fullName: form.fullName,
      relation: form.relation,
      phone: form.phone,
      email: form.email,
      emergencyContact: form.emergencyContact,
      moveInDate: form.moveInDate,
      vehicleNumber: form.vehicleNumber,
    });
    if (!check.valid) {
      setFormErrors(check.errors);
      notify(Object.values(check.errors)[0] || 'Please fix highlighted fields.', 'error');
      return;
    }
    setFormErrors({});
    setSubmitting(true);
    try {
      await api.post('/member-registrations', {
        ...form,
        tenantId: Number(form.tenantId),
        initialStatus: canManage ? form.initialStatus : 'pending',
      });
      notify(
        canManage
          ? `Registered member "${form.fullName.trim()}" successfully.`
          : 'Registration submitted for RWA Admin verification.'
      );
      setOpenModal(false);
      load();
    } catch (err) {
      notify(getApiError(err, 'Member registration failed'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteSubmitting(true);
    try {
      const { data } = await api.post<{ invite: MemberInviteRecord }>('/member-invites', {
        ...inviteForm,
        tenantId: Number(inviteForm.tenantId),
        expiryHours: Number(inviteForm.expiryHours),
        maxUses: Number(inviteForm.maxUses),
      });
      setOpenInviteModal(false);
      setShareInvite(data.invite);
      setCopiedUrl(false);
      notify('Registration link generated and ready to share!');
      load();
    } catch (err) {
      notify(getApiError(err, 'Failed to generate registration link'), 'error');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleCopyInviteUrl = async (token: string) => {
    if (typeof window === 'undefined') return;
    const url = buildMemberInviteUrl(window.location.origin, token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      notify('Registration link copied to clipboard.');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      notify('Could not copy automatically — select the link text to copy.', 'info');
    }
  };

  const handleToggleInviteStatus = async (inv: MemberInviteRecord, next: 'revoked' | 'active') => {
    try {
      await api.patch(`/member-invites/${inv.id}`, { status: next });
      notify(next === 'revoked' ? 'Invite link revoked.' : 'Invite link reactivated.');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleConfirmDeleteInvite = async () => {
    if (!deleteInviteTarget) return;
    try {
      await api.delete(`/member-invites/${deleteInviteTarget.id}`);
      notify('Deleted invite link.', 'info');
      setDeleteInviteTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openVerifyModal = (m: MemberRecordLite) => {
    setVerifyTarget(m);
    setVerifyFlat(m.flatNumber && m.flatNumber !== '—' ? m.flatNumber : '');
    setVerifyEmail(m.email || '');
    setVerifyNotes(m.verificationNotes || '');
    setVerifyDocs(Array.isArray(m.attachedDocs) ? m.attachedDocs.map((d) => ({ ...d })) : []);
  };

  const handleVerifyAction = async (action: 'verify' | 'verify_and_activate' | 'reject') => {
    if (!verifyTarget) return;
    if (action === 'verify_and_activate') {
      const gate = canActivateMemberLogin({
        verificationStatus: 'verified',
        membershipStatus: 'approved',
        flatNumber: verifyFlat,
        email: verifyEmail,
      });
      if (!gate.allowed) {
        notify(gate.reason || 'Attach a valid flat and login email first.', 'error');
        return;
      }
    }
    setVerifyBusy(true);
    try {
      await api.patch(`/member-registrations/${verifyTarget.id}`, {
        action,
        flatNumber: verifyFlat.trim().toUpperCase(),
        email: verifyEmail.trim().toLowerCase(),
        verificationNotes: verifyNotes.trim(),
        attachedDocs: verifyDocs,
      });
      notify(
        action === 'verify_and_activate'
          ? `Verified ${verifyTarget.fullName} and activated their login!`
          : action === 'verify'
          ? `Verified ${verifyTarget.fullName}.`
          : `Rejected registration for ${verifyTarget.fullName}.`
      );
      setVerifyTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleQuickActivateLogin = async (m: MemberRecordLite) => {
    const gate = canActivateMemberLogin({
      verificationStatus: m.verificationStatus,
      membershipStatus: m.membershipStatus,
      flatNumber: m.flatNumber,
      email: m.email,
    });
    if (!gate.allowed) {
      openVerifyModal(m);
      notify(gate.reason || 'Review verification details before activating login.', 'info');
      return;
    }
    try {
      await api.patch(`/member-registrations/${m.id}`, { action: 'activate_login' });
      notify(`Login activated for ${m.fullName} (${m.email}).`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleConfirmSuspendLogin = async () => {
    if (!suspendTarget) return;
    try {
      await api.patch(`/member-registrations/${suspendTarget.id}`, { action: 'suspend_login' });
      notify(`Suspended login for ${suspendTarget.fullName}.`, 'info');
      setSuspendTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const openAttachModal = (m: MemberRecordLite) => {
    setAttachTarget(m);
    setAttachFlat(m.flatNumber && m.flatNumber !== '—' ? m.flatNumber : '');
    setAttachVehicle(m.vehicleNumber || '');
    setAttachEmergency(m.emergencyContact || '');
    setAttachDocs(Array.isArray(m.attachedDocs) ? m.attachedDocs.map((d) => ({ ...d })) : []);
    setSelectedFile(null);
    setDocUrl('');
    setDocRef('');
  };

  const handleStageDoc = () => {
    const fileName = selectedFile?.name || (docUrl.trim() ? `${docType}_proof.pdf` : '');
    if (!fileName) {
      notify('Choose a file or paste a secure https:// document link.', 'error');
      return;
    }
    const fCheck = validateAttachmentFile({ name: fileName, size: selectedFile?.size });
    if (!fCheck.valid) {
      notify(fCheck.error || 'Unsupported file format.', 'error');
      return;
    }
    if (docUrl.trim() && !isSafeAttachmentUrl(docUrl.trim())) {
      notify('Link must start with https:// or http://.', 'error');
      return;
    }
    setAttachDocs((prev) => [
      ...prev,
      {
        id: `att_${Date.now()}_${prev.length + 1}`,
        docType,
        fileName,
        fileSize: selectedFile?.size,
        fileUrl: docUrl.trim() || undefined,
        refLast4: docRef.trim() ? maskReferenceLast4(docRef.trim()) : undefined,
        uploadedAt: new Date().toISOString(),
        uploadedBy: user?.name || 'Member',
        verified: false,
      },
    ]);
    setSelectedFile(null);
    setDocUrl('');
    setDocRef('');
    notify(`Staged ${fileName}. Click Save Attachments to store.`);
  };

  const handleSaveAttachments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachTarget) return;
    setAttachBusy(true);
    try {
      await api.patch(`/member-registrations/${attachTarget.id}`, {
        action: 'attach_docs',
        flatNumber: attachFlat.trim().toUpperCase(),
        vehicleNumber: attachVehicle.trim().toUpperCase(),
        emergencyContact: attachEmergency.trim(),
        attachedDocs: attachDocs,
      });
      notify(`Saved attachments & flat details for ${attachTarget.fullName}.`);
      setAttachTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setAttachBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/member-registrations/${deleteTarget.id}`);
      notify(`Removed registration for ${deleteTarget.fullName}.`, 'info');
      setDeleteTarget(null);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleExportCsv = () => {
    const csv = exportMembersToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `society-members-${selectedTenant === 'ALL' ? 'all' : `s${selectedTenant}`}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Exported ${filtered.length} member records to CSV.`);
  };

  const verificationBadgeStatus = (v: string) => {
    if (v === 'verified') return 'active';
    if (v === 'rejected') return 'overdue';
    return 'pending';
  };

  const loginBadgeStatus = (l: string) => {
    if (l === 'active') return 'active';
    if (l === 'suspended') return 'overdue';
    return 'pending';
  };

  const inviteBadgeStatus = (s: MemberInviteRecord['status']) => {
    if (s === 'active') return 'active';
    if (s === 'used') return 'closed';
    return 'overdue';
  };

  const shareUrl =
    shareInvite && typeof window !== 'undefined'
      ? buildMemberInviteUrl(window.location.origin, shareInvite.token)
      : '';

  const shareText = shareInvite
    ? `You are invited to register for ${shareInvite.societyName}${shareInvite.flatNumber ? ` (Flat ${shareInvite.flatNumber})` : ''} on Society Mitra. Open this link to register and attach your verification documents: ${shareUrl}`
    : '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Invite · Verify · Activate Login · Attach Proofs
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0f2747] dark:text-white mt-0.5">
            Society Member Registration
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Send secure registration links, verify members and their attached proofs, then activate their login access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openInviteModalForSociety()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-sm font-semibold whitespace-nowrap"
            >
              <Link2 className="w-4 h-4" /> Send Invite Link
            </button>
          )}
          <button
            type="button"
            onClick={() => openRegisterForSociety()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" /> Register Member
          </button>
        </div>
      </div>

      {/* Member's Own Onboarding & Attachment Card */}
      {myMemberRecord && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileCheck2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-[#0f2747] dark:text-white">
                Your Membership: {myMemberRecord.societyName} · Flat {myMemberRecord.flatNumber}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Verification:{' '}
                <strong className="capitalize">
                  {normalizeVerificationStatus(myMemberRecord.verificationStatus, myMemberRecord.membershipStatus)}
                </strong>{' '}
                · Login:{' '}
                <strong className="capitalize">
                  {normalizeLoginStatus(myMemberRecord.loginStatus, myMemberRecord.membershipStatus)}
                </strong>{' '}
                · Attached Proofs:{' '}
                <strong>{Array.isArray(myMemberRecord.attachedDocs) ? myMemberRecord.attachedDocs.length : 0}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openAttachModal(myMemberRecord)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Paperclip className="w-3.5 h-3.5" /> Attach Proofs / Flat Details
          </button>
        </div>
      )}

      {/* Required Registration Alert Banner */}
      {!loading && societiesNeedingMembers.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">
                {societiesNeedingMembers.length}{' '}
                {societiesNeedingMembers.length === 1 ? 'society needs' : 'societies need'} member registration
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Every active society requires at least one verified member:{' '}
                {societiesNeedingMembers
                  .slice(0, 4)
                  .map((s) => s.societyName)
                  .join(', ')}
                {societiesNeedingMembers.length > 4
                  ? ` and ${societiesNeedingMembers.length - 4} more`
                  : ''}
                .
              </p>
            </div>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={() => openInviteModalForSociety(societiesNeedingMembers[0].tenantId)}
              className="px-3.5 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold whitespace-nowrap"
            >
              Send Link for {societiesNeedingMembers[0].societyName}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openRegisterForSociety(societiesNeedingMembers[0].tenantId)}
              className="px-3.5 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold whitespace-nowrap"
            >
              Register in {societiesNeedingMembers[0].societyName}
            </button>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('members')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'members'
              ? 'bg-[#0f2747] text-white dark:bg-emerald-600'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Members Directory ({members.length})
          {pendingVerificationCount > 0 && ` · ${pendingVerificationCount} pending`}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invites')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'invites'
              ? 'bg-[#0f2747] text-white dark:bg-emerald-600'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Registration Links ({activeInvitesCount} active)
        </button>
      </div>

      {activeTab === 'members' ? (
        <>
          {/* Per-Society Coverage Strip */}
          {coverage.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" /> Society-Wise Member Coverage ({coverage.length})
                </h2>
                {selectedTenant !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedTenant('ALL')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Show All Societies
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {coverage.map((c) => {
                  const active = selectedTenant === c.tenantId;
                  return (
                    <button
                      key={c.tenantId}
                      type="button"
                      onClick={() => setSelectedTenant(active ? 'ALL' : c.tenantId)}
                      className={`text-left saas-card p-4 transition-colors ${
                        active
                          ? 'ring-2 ring-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'hover:border-emerald-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-[#0f2747] dark:text-white truncate">
                          {c.societyName}
                        </p>
                        {c.registrationRequired ? (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                            Required
                          </span>
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 tabular-nums">
                        {c.approvedCount} verified · {c.pendingCount} pending
                        {c.city ? ` · ${c.city}` : ''}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Search & Filters */}
          <section className="saas-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, flat, phone, email, code..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <select
                aria-label="Filter by society"
                value={selectedTenant === 'ALL' ? 'ALL' : String(selectedTenant)}
                onChange={(e) =>
                  setSelectedTenant(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="ALL">All Societies</option>
                {societies.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto no-scrollbar">
              {(['ALL', ...MEMBER_STATUSES.map((s) => s.key)] as (MembershipStatus | 'ALL')[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-[#0f2747] text-white dark:bg-emerald-600'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>
          </section>

          {/* Member Directory Table / Cards */}
          <section className="saas-card overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-500 animate-pulse">
                Loading society member registrations...
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={UserPlus}
                title="No members registered yet"
                description="Send a registration invite link to residents or register the first member directly."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openInviteModalForSociety()}
                        className="px-4 py-2 rounded-xl bg-[#0f2747] text-white text-xs font-semibold"
                      >
                        Send Registration Link
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openRegisterForSociety()}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Register First Member
                    </button>
                  </div>
                }
              />
            ) : (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.slice(sliceStart, sliceStart + PAGE_SIZE).map((m) => {
                    const vStatus = normalizeVerificationStatus(m.verificationStatus, m.membershipStatus);
                    const lStatus = normalizeLoginStatus(m.loginStatus, m.membershipStatus);
                    const docCount = Array.isArray(m.attachedDocs) ? m.attachedDocs.length : 0;
                    return (
                      <div key={m.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                              {m.fullName}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {m.societyName} · Flat {m.flatNumber} · {m.memberCode}
                            </p>
                          </div>
                          <StatusBadge status={verificationBadgeStatus(vStatus)} label={vStatus} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="capitalize">{m.relation.replace('_', ' ')}</span>
                          <span className="font-mono">{m.phone}</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            Login: {lStatus}
                          </span>
                          <span>{docCount} doc{docCount === 1 ? '' : 's'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {canManage && vStatus !== 'verified' && (
                            <button
                              type="button"
                              onClick={() => openVerifyModal(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f2747] text-white text-xs font-semibold"
                            >
                              <UserCheck className="w-3.5 h-3.5" /> Verify &amp; Activate
                            </button>
                          )}
                          {canManage && vStatus === 'verified' && lStatus !== 'active' && (
                            <button
                              type="button"
                              onClick={() => handleQuickActivateLogin(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              <KeyRound className="w-3.5 h-3.5" /> Activate Login
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openAttachModal(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                          >
                            <Paperclip className="w-3.5 h-3.5" /> Proofs ({docCount})
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              aria-label={`Remove ${m.fullName}`}
                              onClick={() => setDeleteTarget(m)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 ml-auto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto max-h-[540px]">
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="px-4 py-3 whitespace-nowrap">Member</th>
                        <th className="px-4 py-3 whitespace-nowrap">Society &amp; Flat</th>
                        <th className="px-4 py-3 whitespace-nowrap">Contact &amp; Login Email</th>
                        <th className="px-4 py-3 whitespace-nowrap">Attachments</th>
                        <th className="px-4 py-3 whitespace-nowrap">Verification</th>
                        <th className="px-4 py-3 whitespace-nowrap">Login Status</th>
                        <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filtered.slice(sliceStart, sliceStart + PAGE_SIZE).map((m) => {
                        const vStatus = normalizeVerificationStatus(m.verificationStatus, m.membershipStatus);
                        const lStatus = normalizeLoginStatus(m.loginStatus, m.membershipStatus);
                        const docCount = Array.isArray(m.attachedDocs) ? m.attachedDocs.length : 0;
                        return (
                          <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900 dark:text-white">{m.fullName}</p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {m.memberCode || `MEM-${m.id}`} ·{' '}
                                <span className="capitalize font-sans">{m.relation.replace('_', ' ')}</span>
                              </p>
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-[#0f2747] dark:text-white tabular-nums">
                                Flat {m.flatNumber}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {m.societyName || `Society #${m.tenantId || 1}`}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-xs">
                              <span className="font-mono tabular-nums">{m.phone}</span>
                              {m.email ? (
                                <span className="block text-slate-600 dark:text-slate-300">{m.email}</span>
                              ) : (
                                <span className="block text-amber-600 text-[11px]">No login email yet</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <button
                                type="button"
                                onClick={() => openAttachModal(m)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f2747] dark:text-emerald-400 hover:underline whitespace-nowrap"
                              >
                                <Paperclip className="w-3.5 h-3.5" />
                                {docCount} attached
                              </button>
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge status={verificationBadgeStatus(vStatus)} label={vStatus} />
                            </td>
                            <td className="px-4 py-2.5">
                              <StatusBadge status={loginBadgeStatus(lStatus)} label={lStatus === 'active' ? 'Login Active' : lStatus === 'suspended' ? 'Suspended' : 'Inactive'} />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canManage ? (
                                  <>
                                    {vStatus !== 'verified' && (
                                      <button
                                        type="button"
                                        onClick={() => openVerifyModal(m)}
                                        className="px-2.5 py-1 rounded-lg bg-[#0f2747] hover:bg-[#163661] text-white text-xs font-semibold whitespace-nowrap"
                                      >
                                        Verify &amp; Activate
                                      </button>
                                    )}
                                    {vStatus === 'verified' && lStatus !== 'active' && (
                                      <button
                                        type="button"
                                        onClick={() => handleQuickActivateLogin(m)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                                      >
                                        Activate Login
                                      </button>
                                    )}
                                    {lStatus === 'active' && (
                                      <button
                                        type="button"
                                        title="Suspend login"
                                        onClick={() => setSuspendTarget(m)}
                                        className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50"
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Delete ${m.fullName}`}
                                      onClick={() => setDeleteTarget(m)}
                                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openAttachModal(m)}
                                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                                  >
                                    Attach Proofs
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

                {totalPages > 1 && (
                  <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                    <span className="tabular-nums">
                      Showing {sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, filtered.length)} of {filtered.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        disabled={page <= 1}
                        onClick={() => setPage((p) => p - 1)}
                        className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <span className="font-semibold tabular-nums">
                        Page {page} / {totalPages}
                      </span>
                      <button
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      ) : (
        /* Invite Links Tab */
        <section className="saas-card overflow-hidden">
          {invites.length === 0 ? (
            <EmptyState
              icon={Link2}
              title="No registration links sent yet"
              description="Generate a unique registration link and share it via WhatsApp, Email, or QR code so members can register and attach their verification documents."
              action={
                canManage ? (
                  <button
                    type="button"
                    onClick={() => openInviteModalForSociety()}
                    className="px-4 py-2 rounded-xl bg-[#0f2747] text-white text-xs font-semibold"
                  >
                    Create First Invite Link
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Invite Code</th>
                    <th className="px-4 py-3 whitespace-nowrap">Society &amp; Flat</th>
                    <th className="px-4 py-3 whitespace-nowrap">Recipient</th>
                    <th className="px-4 py-3 whitespace-nowrap">Usage</th>
                    <th className="px-4 py-3 whitespace-nowrap">Expires</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invites.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-[#0f2747] dark:text-emerald-400">
                        {inv.token}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-slate-900 dark:text-white">{inv.societyName}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {inv.flatNumber ? `Flat ${inv.flatNumber}` : 'Member enters flat'} · {inv.relation.replace('_', ' ')}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <p className="font-medium">{inv.recipientName || 'Open invite'}</p>
                        {inv.recipientEmail && <p className="text-slate-500">{inv.recipientEmail}</p>}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-xs">
                        {inv.usedCount} / {inv.maxUses}
                        {inv.lastUsedByName && (
                          <span className="block text-[11px] text-slate-500">Last: {inv.lastUsedByName}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums text-slate-500">
                        {formatDate(inv.expiresAt)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={inviteBadgeStatus(inv.status)} label={inv.status} />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyInviteUrl(inv.token)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Copy invite link"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShareInvite(inv);
                              setCopiedUrl(false);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="QR & Share"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          {canManage && inv.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleToggleInviteStatus(inv, 'revoked')}
                              className="px-2 py-1 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 text-xs font-semibold"
                            >
                              Revoke
                            </button>
                          )}
                          {canManage && inv.status === 'revoked' && (
                            <button
                              type="button"
                              onClick={() => handleToggleInviteStatus(inv, 'active')}
                              className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-semibold"
                            >
                              Restore
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              aria-label={`Delete invite ${inv.token}`}
                              onClick={() => setDeleteInviteTarget(inv)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Send Registration Link Modal */}
      <Modal
        open={openInviteModal}
        onClose={() => setOpenInviteModal(false)}
        title="Send Member Registration Link"
        subtitle="Create a time-bound link members can open to register and attach verification documents."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateInvite} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Society *
              <select
                required
                value={inviteForm.tenantId}
                onChange={(e) => setInviteForm({ ...inviteForm, tenantId: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {societies.map((s) => (
                  <option key={s.id} value={String(s.id)}>{s.name}</option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Pre-assign Flat (optional)
              <input
                value={inviteForm.flatNumber}
                onChange={(e) => setInviteForm({ ...inviteForm, flatNumber: e.target.value.toUpperCase() })}
                placeholder="e.g., A-102"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Expected Role
              <select
                value={inviteForm.relation}
                onChange={(e) => setInviteForm({ ...inviteForm, relation: e.target.value as MemberRelation })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {MEMBER_RELATIONS.map((r) => (
                  <option key={r.key} value={r.key}>{r.label}</option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Recipient Name (optional)
              <input
                value={inviteForm.recipientName}
                onChange={(e) => setInviteForm({ ...inviteForm, recipientName: e.target.value })}
                placeholder="Member name"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Recipient Email (optional)
              <input
                type="email"
                value={inviteForm.recipientEmail}
                onChange={(e) => setInviteForm({ ...inviteForm, recipientEmail: e.target.value })}
                placeholder="resident@example.com"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              WhatsApp / Mobile (optional)
              <input
                type="tel"
                value={inviteForm.recipientPhone}
                onChange={(e) => setInviteForm({ ...inviteForm, recipientPhone: e.target.value })}
                placeholder="+91 98765 43210"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Link Expiry
              <select
                value={inviteForm.expiryHours}
                onChange={(e) => setInviteForm({ ...inviteForm, expiryHours: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="24">24 Hours</option>
                <option value="168">7 Days (Recommended)</option>
                <option value="720">30 Days</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Maximum Registrations
              <input
                type="number"
                min={1}
                max={50}
                value={inviteForm.maxUses}
                onChange={(e) => setInviteForm({ ...inviteForm, maxUses: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={inviteSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-sm font-bold disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {inviteSubmitting ? 'Generating Link...' : 'Generate Registration Link'}
          </button>
        </form>
      </Modal>

      {/* Share Invite Link & QR Modal */}
      <Modal
        open={Boolean(shareInvite)}
        onClose={() => setShareInvite(null)}
        title="Share Registration Link"
        subtitle={shareInvite ? `${shareInvite.societyName}${shareInvite.flatNumber ? ` · Flat ${shareInvite.flatNumber}` : ''}` : ''}
        maxWidth="max-w-md"
      >
        {shareInvite && (
          <div className="space-y-4">
            {shareQrData && (
              <div className="flex flex-col items-center p-4 rounded-2xl bg-white border border-slate-200">
                <img src={shareQrData} alt={`QR for ${shareInvite.token}`} className="w-44 h-44" />
                <p className="font-mono text-xs font-bold text-[#0f2747] mt-2">{shareInvite.token}</p>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 flex items-center gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent text-xs font-mono truncate outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopyInviteUrl(shareInvite.token)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f2747] text-white text-xs font-semibold shrink-0"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={`https://wa.me/${shareInvite.recipientPhone ? shareInvite.recipientPhone.replace(/\D/g, '') : ''}?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-4 h-4" /> Share on WhatsApp
              </a>
              <a
                href={`mailto:${encodeURIComponent(shareInvite.recipientEmail || '')}?subject=${encodeURIComponent(`Registration Link — ${shareInvite.societyName}`)}&body=${encodeURIComponent(shareText)}`}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
              >
                <Mail className="w-4 h-4" /> Send via Email
              </a>
            </div>

            <Link
              to={`/member-join?token=${encodeURIComponent(shareInvite.token)}`}
              onClick={() => setShareInvite(null)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-[#0f2747] dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Registration Form Preview
            </Link>
          </div>
        )}
      </Modal>

      {/* Verify Member & Activate Login Modal */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title="Verify Member & Activate Login"
        subtitle={verifyTarget ? `${verifyTarget.fullName} · ${verifyTarget.societyName || ''}` : ''}
        maxWidth="max-w-lg"
      >
        {verifyTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Attached Flat / Unit *
                <input
                  value={verifyFlat}
                  onChange={(e) => setVerifyFlat(e.target.value.toUpperCase())}
                  placeholder="e.g., A-102"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Login Email to Activate *
                <input
                  type="email"
                  value={verifyEmail}
                  onChange={(e) => setVerifyEmail(e.target.value)}
                  placeholder="member@example.com"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <p className="text-xs font-semibold text-[#0f2747] dark:text-white flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" /> Attached Proofs ({verifyDocs.length})
              </p>
              {verifyDocs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No documents attached yet. The member can also attach them after verification.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {verifyDocs.map((d, idx) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-lg px-2.5 py-2">
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={d.verified}
                          onChange={(e) => {
                            const next = [...verifyDocs];
                            next[idx] = { ...d, verified: e.target.checked };
                            setVerifyDocs(next);
                          }}
                          className="rounded"
                        />
                        <span className="truncate font-medium">
                          {d.fileName}
                          <span className="block text-[10px] text-slate-500 capitalize">
                            {d.docType.replace('_', ' ')}
                            {d.refLast4 ? ` · Ref ****${d.refLast4}` : ''}
                          </span>
                        </span>
                      </label>
                      {d.fileUrl && isSafeAttachmentUrl(d.fileUrl) && (
                        <a
                          href={d.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 font-semibold shrink-0 hover:underline"
                        >
                          Open
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Verification Notes (optional)
              <textarea
                rows={2}
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                placeholder="ID checked, ownership/lease confirmed..."
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              />
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={verifyBusy}
                onClick={() => handleVerifyAction('reject')}
                className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 text-xs font-semibold"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={verifyBusy}
                onClick={() => handleVerifyAction('verify')}
                className="px-3.5 py-2 rounded-xl border border-[#0f2747] dark:border-slate-600 text-[#0f2747] dark:text-white text-xs font-semibold"
              >
                Verify Only
              </button>
              <button
                type="button"
                disabled={verifyBusy}
                onClick={() => handleVerifyAction('verify_and_activate')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {verifyBusy ? 'Saving...' : 'Verify & Activate Login'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Attach Proofs & Flat Details Modal */}
      <Modal
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title="Attach Proofs & Flat Details"
        subtitle={attachTarget ? `${attachTarget.fullName} · Attach ID, deed, lease agreement, or vehicle details` : ''}
        maxWidth="max-w-lg"
      >
        {attachTarget && (
          <form onSubmit={handleSaveAttachments} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Flat Number
                <input
                  value={attachFlat}
                  onChange={(e) => setAttachFlat(e.target.value.toUpperCase())}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs uppercase"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Vehicle No.
                <input
                  value={attachVehicle}
                  onChange={(e) => setAttachVehicle(e.target.value.toUpperCase())}
                  placeholder="MH12AB1234"
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs uppercase"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Emergency Phone
                <input
                  type="tel"
                  value={attachEmergency}
                  onChange={(e) => setAttachEmergency(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2.5 bg-slate-50/70 dark:bg-slate-800/30">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Attachment document type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as MemberDocType)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  {MEMBER_DOC_TYPES.map((dt) => (
                    <option key={dt.key} value={dt.key}>{dt.label}</option>
                  ))}
                </select>
                <input
                  value={docRef}
                  onChange={(e) => setDocRef(e.target.value)}
                  placeholder="Last 4 digits (optional)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-[#0f2747] file:text-white file:text-xs"
                />
                <input
                  type="url"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="Or https:// link"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={handleStageDoc}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 text-xs font-semibold"
              >
                <Paperclip className="w-3.5 h-3.5" /> Add Document
              </button>
            </div>

            {attachDocs.length > 0 && (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700 rounded-xl border border-slate-200 dark:border-slate-700">
                {attachDocs.map((d) => (
                  <li key={d.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{d.fileName}</p>
                      <p className="text-[10px] text-slate-500 capitalize">
                        {d.docType.replace('_', ' ')}
                        {d.refLast4 ? ` · ****${d.refLast4}` : ''}
                        {d.verified ? ' · Verified' : ' · Pending review'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${d.fileName}`}
                      onClick={() => setAttachDocs((prev) => prev.filter((item) => item.id !== d.id))}
                      className="p-1 text-rose-600 rounded-lg hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="submit"
              disabled={attachBusy}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-60"
            >
              {attachBusy ? 'Saving...' : 'Save Attachments & Flat Details'}
            </button>
          </form>
        )}
      </Modal>

      {/* Register Member Modal (Direct Entry) */}
      <Modal
        open={openModal}
        onClose={() => setOpenModal(false)}
        title="Register Society Member"
        subtitle="Member registrations are isolated per society and logged in the audit trail."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Society *
              <select
                required
                value={form.tenantId}
                onChange={(e) => setForm({ ...form, tenantId: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="">Select Society</option>
                {societies.map((s) => (
                  <option key={s.id} value={String(s.id)}>{s.name}</option>
                ))}
              </select>
              {formErrors.tenantId && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.tenantId}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Flat / Unit Number *
              <input
                required
                placeholder="e.g., A-102"
                value={form.flatNumber}
                onChange={(e) => setForm({ ...form, flatNumber: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.flatNumber && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.flatNumber}</span>}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Full Name *
              <input
                required
                placeholder="Full legal name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.fullName && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.fullName}</span>}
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
              {formErrors.phone && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.phone}</span>}
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Login Email (for activation)
              <input
                type="email"
                placeholder="member@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.email && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.email}</span>}
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              Emergency Phone
              <input
                type="tel"
                placeholder="Optional"
                value={form.emergencyContact}
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
              {formErrors.emergencyContact && <span className="text-[11px] text-rose-600 mt-0.5 block">{formErrors.emergencyContact}</span>}
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Vehicle Number
              <input
                placeholder="e.g., MH12AB1234"
                value={form.vehicleNumber}
                onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
              />
            </label>
          </div>

          {canManage && (
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Initial Verification Status
              <select
                value={form.initialStatus}
                onChange={(e) => setForm({ ...form, initialStatus: e.target.value as MembershipStatus })}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="approved">Verified &amp; Approved</option>
                <option value="pending">Pending Verification</option>
              </select>
            </label>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : canManage ? 'Register Society Member' : 'Submit for RWA Verification'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Member Registration"
        message={`Remove "${deleteTarget?.fullName || ''}" (Flat ${deleteTarget?.flatNumber || ''}) from ${deleteTarget?.societyName || 'this society'}?`}
        confirmLabel="Remove Member"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteInviteTarget)}
        title="Delete Invite Link"
        message={`Permanently delete registration link ${deleteInviteTarget?.token || ''}? Anyone holding this link will no longer be able to register.`}
        confirmLabel="Delete Link"
        onConfirm={handleConfirmDeleteInvite}
        onCancel={() => setDeleteInviteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        title="Suspend Member Login"
        message={`Suspend login access for "${suspendTarget?.fullName || ''}" (${suspendTarget?.email || ''})? You can reactivate it anytime after review.`}
        confirmLabel="Suspend Login"
        onConfirm={handleConfirmSuspendLogin}
        onCancel={() => setSuspendTarget(null)}
      />
    </div>
  );
}
