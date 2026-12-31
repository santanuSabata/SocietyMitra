import { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Trash2,
  Building2,
  Lock,
  Check,
  X,
  CheckCircle2,
} from 'lucide-react';
import { api, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  createExtRecord,
  deleteExtRecord,
  listExtRecords,
} from '../../firebase/enterpriseStore';
import {
  assertTenantAccess,
  ENTERPRISE_MODULES,
  makeTenantCode,
  MODULE_DISPLAY_NAMES,
  ROLE_HIERARCHY,
  type EnterpriseRole,
} from '../../utils/enterpriseFeatures';

interface RoleAssignment {
  id: number;
  memberName: string;
  email: string;
  flatOrOrg: string;
  role: EnterpriseRole;
  tenantCode: string;
  assignedAt: string;
}

interface TenantSummary {
  id: number;
  name: string;
  city?: string;
  status?: string;
  currentFlats?: number;
}

export function RolesPermissionsPage() {
  const { notify } = useToast();
  const [selectedRole, setSelectedRole] = useState<EnterpriseRole>('admin');
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [actorTenant, setActorTenant] = useState('');
  const [targetTenant, setTargetTenant] = useState('');
  const [isSuperAdminTest, setIsSuperAdminTest] = useState(false);

  // Add role assignment form
  const [memberName, setMemberName] = useState('');
  const [email, setEmail] = useState('');
  const [flatOrOrg, setFlatOrOrg] = useState('A-101');
  const [assignRole, setAssignRole] = useState<EnterpriseRole>('secretary');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const [rows, socRes] = await Promise.all([
        listExtRecords<RoleAssignment>('sm_ext_role_assignment'),
        api.get<{ tenants?: TenantSummary[]; societies?: TenantSummary[] }>('/super-admin/tenants').catch(() => ({ data: { tenants: [] as TenantSummary[], societies: [] as TenantSummary[] } })),
      ]);
      setAssignments(rows);
      const list = socRes.data?.tenants || socRes.data?.societies || [];
      setTenants(list);
      if (list.length > 0 && !actorTenant) {
        const firstCode = makeTenantCode(list[0].name, list[0].id);
        setActorTenant(firstCode);
        setTargetTenant(list.length > 1 ? makeTenantCode(list[1].name, list[1].id) : firstCode);
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const roleDef = useMemo(
    () => ROLE_HIERARCHY.find((r) => r.role === selectedRole) || ROLE_HIERARCHY[0],
    [selectedRole]
  );

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !email.trim()) return;
    setSaving(true);
    try {
      await createExtRecord('sm_ext_role_assignment', `Role: ${memberName.trim()}`, {
        memberName: memberName.trim(),
        email: email.trim().toLowerCase(),
        flatOrOrg: flatOrOrg.trim() || 'Committee',
        role: assignRole,
        tenantCode: actorTenant || 'SM-GREE-0001',
        assignedAt: new Date().toISOString(),
      });
      notify(`Assigned ${assignRole.replace('_', ' ')} role to ${memberName.trim()}`, 'success');
      setMemberName('');
      setEmail('');
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id: number, name: string) => {
    try {
      await deleteExtRecord(id);
      notify(`Removed role assignment for ${name}`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const isolationAllowed = assertTenantAccess(targetTenant, actorTenant, isSuperAdminTest);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Roles, Permissions & Tenant Isolation
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          8-level role hierarchy for multi-tenant societies with strict cross-society isolation checks.
        </p>
      </div>

      {/* Role Selector Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {ROLE_HIERARCHY.map((r) => {
          const active = r.role === selectedRole;
          return (
            <button
              key={r.role}
              type="button"
              onClick={() => setSelectedRole(r.role)}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                active
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
              }`}
            >
              <p className="text-xs font-bold truncate">{r.shortLabel}</p>
              <p className="text-[11px] opacity-75 capitalize mt-0.5">{r.scope} scope</p>
            </button>
          );
        })}
      </div>

      {/* Permission Matrix */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              {roleDef.label}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{roleDef.description}</p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 capitalize">
            {roleDef.scope} access
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Module</th>
                {(['view', 'create', 'edit', 'approve', 'delete'] as const).map((act) => (
                  <th key={act} className="px-3 py-2.5 text-center">
                    {act}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ENTERPRISE_MODULES.map((mod) => {
                const perms = roleDef.permissions[mod] || [];
                return (
                  <tr key={mod} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                      {MODULE_DISPLAY_NAMES[mod]}
                    </td>
                    {(['view', 'create', 'edit', 'approve', 'delete'] as const).map((act) => {
                      const allowed = perms.includes(act);
                      return (
                        <td key={act} className="px-3 py-2 text-center">
                          {allowed ? (
                            <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                          ) : (
                            <X className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 mx-auto" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Committee & Staff Role Assignments */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-indigo-600" />
            Committee & Role Assignments
          </h2>

          <form onSubmit={handleAssign} className="grid sm:grid-cols-2 gap-2.5">
            <input
              required
              placeholder="Full name"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <input
              required
              type="email"
              placeholder="Login email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            />
            <input
              placeholder="Flat / Team (e.g., A-101)"
              value={flatOrOrg}
              onChange={(e) => setFlatOrOrg(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <select
              value={assignRole}
              onChange={(e) => setAssignRole(e.target.value as EnterpriseRole)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {ROLE_HIERARCHY.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={saving}
              className="sm:col-span-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Assigning...' : 'Assign Role'}
            </button>
          </form>

          {assignments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              No custom committee or staff role assignments yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {assignments.map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white truncate">
                      {a.memberName} · <span className="font-mono text-slate-500">{a.flatOrOrg}</span>
                    </p>
                    <p className="text-slate-500 font-mono truncate">{a.email}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold capitalize">
                      {a.role.replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove(a.id, a.memberName)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label={`Remove ${a.memberName}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Tenant Isolation Verification */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-600" />
            Tenant Isolation Verifier
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify that each society has a unique Tenant ID and administrators cannot query another society&apos;s data.
          </p>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Active Admin Society (Tenant)
              </label>
              <select
                value={actorTenant}
                onChange={(e) => setActorTenant(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              >
                {tenants.length === 0 ? (
                  <option value="SM-GREE-0001">SM-GREE-0001 — Greenfield Heights CHS</option>
                ) : (
                  tenants.map((t) => {
                    const code = makeTenantCode(t.name, t.id);
                    return (
                      <option key={t.id} value={code}>
                        {code} — {t.name}
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Target Record Society (Tenant)
              </label>
              <select
                value={targetTenant}
                onChange={(e) => setTargetTenant(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              >
                {tenants.length === 0 ? (
                  <>
                    <option value="SM-GREE-0001">SM-GREE-0001 — Greenfield Heights CHS</option>
                    <option value="SM-OAKR-0002">SM-OAKR-0002 — Oakridge Residency</option>
                  </>
                ) : (
                  tenants.map((t) => {
                    const code = makeTenantCode(t.name, t.id);
                    return (
                      <option key={t.id} value={code}>
                        {code} — {t.name}
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isSuperAdminTest}
                onChange={(e) => setIsSuperAdminTest(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Evaluate as SaaS Super Admin</span>
            </label>

            <div
              className={`rounded-xl border p-3.5 flex items-start gap-2.5 ${
                isolationAllowed
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/35 dark:border-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/35 dark:border-rose-800 dark:text-rose-200'
              }`}
            >
              {isolationAllowed ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
              ) : (
                <Lock className="w-5 h-5 shrink-0 text-rose-600" />
              )}
              <div>
                <p className="font-bold">
                  {isolationAllowed ? 'Access ALLOWED (Isolated Scope)' : 'Access BLOCKED (Cross-Tenant Denied)'}
                </p>
                <p className="mt-0.5 opacity-90">
                  {isolationAllowed
                    ? isSuperAdminTest
                      ? 'Super Admin is permitted to inspect all society tenants.'
                      : `Actor and target match tenant ${actorTenant}.`
                    : `Society admin (${actorTenant}) cannot read or write records belonging to ${targetTenant}.`}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
