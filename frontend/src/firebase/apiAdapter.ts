import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import QRCode from 'qrcode';
import { auth } from './config';
import {
  AnyRecord,
  createRecord,
  DEFAULT_SOCIETY_NAME,
  deleteRecord,
  getRecord,
  getWorkspaceMeta,
  listRecords,
  RoleType,
  updateRecord,
  updateUserProfileDoc,
} from './store';
import { seedFourFloorParking, seedStarterWorkspace, seedTenSocieties, SIX_TOWERS } from './seed';
import { normalizeFloorCode, PARKING_FLOORS } from '../utils/parkingLayout';
import {
  buildGatePosterUrl,
  buildResidentGateQrUrl,
  computeResidentGateToken,
  decideGatePosterAction,
  GATE_POSTERS,
  getGatePosterConfig,
  normalizeLoginEmail,
  normalizePlate,
  parseGatePosterInput,
  verifyGateQrAllotment,
  type GateBulkAllotment,
  type GateQrAllotment,
} from '../utils/gatePoster';
import {
  buildReportData,
  calculateSubscriptionGst,
  canAccessDocument,
  isSafeDocumentUrl,
  redactSensitiveFields,
  resolveReportDateRange,
} from '../utils/platformSuite';
import {
  canActivateMemberLogin,
  computeSocietyCoverage,
  evaluateInviteStatus,
  generateInviteToken,
  generateMemberCode,
  isSafeAttachmentUrl,
  isValidInviteTokenFormat,
  maskReferenceLast4,
  normalizeLoginStatus,
  normalizeMemberStatus,
  normalizeVerificationStatus,
  validateAttachmentFile,
  validateMemberRegistration,
  type AttachedMemberDocument,
  type MemberDocType,
} from '../utils/memberRegistration';

function generateSociety600Units(societyId: number, societyName: string, towers: AnyRecord[]): AnyRecord[] {
  const activeTowers = towers.length >= 6 ? [...towers].sort((a, b) => a.id - b.id).slice(0, 6) : SIX_TOWERS;
  const units: AnyRecord[] = [];
  const bhks = ['2BHK', '3BHK', '2BHK', '3BHK', '4BHK'];
  const areas = [1150, 1450, 1250, 1650, 2100];
  let idCounter = 1;
  for (let ti = 0; ti < activeTowers.length; ti++) {
    const t = activeTowers[ti];
    for (let floor = 1; floor <= 10; floor++) {
      for (let num = 1; num <= 10; num++) {
        const seedIdx = (societyId * 31 + ti * 17 + floor * 7 + num * 3) % 100;
        const bhkIdx = (ti + num + societyId) % bhks.length;
        const occ =
          seedIdx < 68 ? 'owner_occupied' : seedIdx < 92 ? 'tenant_occupied' : 'vacant';
        const flatCode = `${t.code}-${floor}${String(num).padStart(2, '0')}`;
        units.push({
          id: idCounter++,
          tenantId: societyId,
          societyName,
          towerId: t.id,
          towerCode: t.code,
          towerName: t.name,
          flatNumber: flatCode,
          floor,
          areaSqft: areas[bhkIdx],
          bhkType: bhks[bhkIdx],
          occupancyStatus: occ,
          intercomExt: `${ti + 1}${String(floor).padStart(2, '0')}${num % 10}`,
          monthlyParkingFee: bhks[bhkIdx] === '4BHK' ? '600.00' : bhks[bhkIdx] === '3BHK' ? '500.00' : '300.00',
        });
      }
    }
  }
  return units;
}

function parseBody(data: unknown): Record<string, any> {
  if (!data) return {};
  if (typeof FormData !== 'undefined' && data instanceof FormData) {
    const obj: Record<string, any> = {};
    data.forEach((value, key) => {
      if (typeof File !== 'undefined' && value instanceof File) {
        obj[`${key}Name`] = value.name;
      } else {
        if (value === 'true') obj[key] = true;
        else if (value === 'false') obj[key] = false;
        else obj[key] = value;
      }
    });
    return obj;
  }
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as Record<string, any>;
    } catch {
      return {};
    }
  }
  return typeof data === 'object' ? (data as Record<string, any>) : {};
}

function respond(config: InternalAxiosRequestConfig, data: any, status = 200): AxiosResponse {
  return {
    data,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'ERROR',
    headers: {},
    config,
  };
}

function getActorName(): string {
  return auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Society User';
}

function randomCode(len = 6): string {
  let out = '';
  for (let i = 0; i < len; i++) out += Math.floor(Math.random() * 10);
  return out;
}

async function makeQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

async function logAudit(action: string, entityType: string, entityId: number | null, summary: string) {
  try {
    await createRecord('auditLogs', {
      actorName: getActorName(),
      actorRole: 'admin',
      action,
      entityType,
      entityId,
      summary,
      ipAddress: 'client-web',
    });
  } catch {
    // Non-fatal audit trail failure
  }
}

export const firestoreAxiosAdapter: AxiosAdapter = async (config) => {
  const rawUrl = config.url || '/';
  const base = config.baseURL || '';
  const fullUrl = rawUrl.startsWith('http') ? new URL(rawUrl) : new URL(rawUrl, `http://local${base}/`);
  let path = fullUrl.pathname;
  if (path.startsWith('/api/v1')) path = path.slice('/api/v1'.length);
  if (!path.startsWith('/')) path = '/' + path;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

  const method = (config.method || 'get').toUpperCase();
  const params = new URLSearchParams(fullUrl.search);
  if (config.params && typeof config.params === 'object') {
    for (const [k, v] of Object.entries(config.params)) {
      if (v !== undefined && v !== null) params.set(k, String(v));
    }
  }
  const body = parseBody(config.data);

  // Public health check
  if (path === '/health' && method === 'GET') {
    return respond(config, { status: 'ok', service: 'SocietyMitra Firebase', database: 'connected' });
  }

  // Require Firebase Auth for workspace endpoints
  if (!auth.currentUser) {
    const err: any = new Error('Please sign in with Google to access SocietyMitra.');
    err.response = respond(config, { error: 'Please sign in with Google to access your society data.' }, 401);
    err.isAxiosError = true;
    throw err;
  }

  try {
    // ==================== WORKSPACE SEED ====================
    if (path === '/workspace/seed' && method === 'POST') {
      const result = await seedStarterWorkspace(getActorName());
      return respond(config, result, 200);
    }

    if (path === '/workspace/seed-10-societies' && method === 'POST') {
      const result = await seedTenSocieties(getActorName());
      return respond(config, result, 200);
    }

    // ==================== AUTH ====================
    if (path === '/auth/plans' && method === 'GET') {
      const plans = await listRecords('saasPlans');
      return respond(config, { plans: plans.filter((p) => p.isActive !== false) });
    }

    if (path === '/auth/profile' && method === 'PATCH') {
      await updateUserProfileDoc({
        ...(body.name ? { name: String(body.name) } : {}),
        ...(body.phone ? { phone: String(body.phone) } : {}),
      });
      return respond(config, {
        user: {
          id: 1,
          uid: auth.currentUser.uid,
          email: auth.currentUser.email || '',
          name: body.name || auth.currentUser.displayName || 'Society User',
          phone: body.phone || auth.currentUser.phoneNumber || '',
          role: 'admin',
          unitId: 2,
          flatNumber: 'A-102',
          avatarUrl: auth.currentUser.photoURL || null,
        },
      });
    }

    if (path === '/auth/demo-switch' && method === 'POST') {
      const role = String(body.role || 'admin') as RoleType;
      await updateUserProfileDoc({ activeViewRole: role });
      return respond(config, {
        token: await auth.currentUser.getIdToken(),
        user: {
          id: 1,
          uid: auth.currentUser.uid,
          email: auth.currentUser.email || '',
          name: auth.currentUser.displayName || 'Society User',
          phone: auth.currentUser.phoneNumber || '+91 98000 00000',
          role,
          unitId: role === 'resident' ? 2 : null,
          flatNumber: role === 'resident' ? 'A-102' : null,
          avatarUrl: auth.currentUser.photoURL || null,
        },
      });
    }

    // ==================== DASHBOARD ====================
    if (path === '/dashboard/overview' && method === 'GET') {
      const [
        wsMeta,
        tenants,
        towers,
        dbUnits,
        residents,
        vehicles,
        visitors,
        attendance,
        tickets,
        slots,
        sessions,
        invoices,
        payments,
        expenses,
        notices,
        events,
      ] = await Promise.all([
        getWorkspaceMeta(),
        listRecords('saasTenants'),
        listRecords('towers'),
        listRecords('units'),
        listRecords('residents'),
        listRecords('vehicles'),
        listRecords('visitorLogs'),
        listRecords('staffAttendance'),
        listRecords('tickets'),
        listRecords('parkingSlots'),
        listRecords('parkingSessions'),
        listRecords('invoices'),
        listRecords('payments'),
        listRecords('expenses'),
        listRecords('notices'),
        listRecords('gateEvents'),
      ]);

      const activeSociety = tenants.find((t) => t.id === 1) || tenants[0];
      const baseUnits =
        activeSociety && Number(activeSociety.currentFlats || 0) >= 600
          ? generateSociety600Units(activeSociety.id, activeSociety.name, towers)
          : [];
      const mergedUnitMap = new Map<string, AnyRecord>();
      for (const u of baseUnits) mergedUnitMap.set(u.flatNumber, u);
      for (const u of dbUnits) mergedUnitMap.set(String(u.flatNumber), u);
      const units = Array.from(mergedUnitMap.values());

      const occupiedUnits = units.filter((u) => u.occupancyStatus !== 'vacant').length;
      const visitorsInside = visitors.filter((v) => v.status === 'inside').length;
      const staffInside = attendance.filter((a) => a.status === 'inside').length;
      const openTickets = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
      const overstayAlerts = sessions.filter((s) => s.status === 'overstay').length;
      const occupiedSlots = slots.filter((s) => s.status === 'occupied').length;
      const availableSlots = slots.filter((s) => s.status === 'available').length;
      const totalCollected = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
      const pendingInvoices = invoices.filter((i) => i.status === 'pending' || i.status === 'partial');
      const overdueInvoices = invoices.filter((i) => i.status === 'overdue');
      const paidInvoices = invoices.filter((i) => i.status === 'paid');
      const pendingAmt = pendingInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      const overdueAmt = overdueInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      const collectionRate = invoices.length ? Math.round((paidInvoices.length / invoices.length) * 100) : 0;

      const myUnit = units.find((u) => u.flatNumber === 'A-102') || units[0];
      const myPending = myUnit
        ? invoices
            .filter((i) => i.unitId === myUnit.id && ['pending', 'overdue', 'partial'].includes(i.status))
            .reduce((s, i) => s + Number(i.totalAmount || 0), 0)
        : 0;

      return respond(config, {
        societyName: activeSociety?.name || wsMeta.societyName || DEFAULT_SOCIETY_NAME,
        seeded: wsMeta.seeded,
        totalSocieties: tenants.length,
        kpis: {
          totalUnits: units.length,
          occupiedUnits,
          totalResidents: residents.length,
          totalVehicles: vehicles.length,
          visitorsInside,
          staffInside,
          openTickets,
          overstayAlerts,
          totalParkingSlots: slots.length,
          occupiedParkingSlots: occupiedSlots,
          availableParkingSlots: availableSlots,
          totalCollected,
          totalExpenses,
          netBalance: totalCollected - totalExpenses,
          pendingDues: pendingAmt + overdueAmt,
          overdueDues: overdueAmt,
          collectionRate,
        },
        recentNotices: [...notices]
          .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.id - a.id)
          .slice(0, 4),
        recentEvents: [...events].sort((a, b) => b.id - a.id).slice(0, 6),
        ...(myUnit
          ? {
              myFlat: {
                unit: myUnit,
                pendingDues: myPending,
                openTickets: tickets.filter(
                  (t) => t.unitId === myUnit.id && ['open', 'in_progress'].includes(t.status)
                ).length,
                vehicleCount: vehicles.filter((v) => v.unitId === myUnit.id).length,
              },
            }
          : {}),
      });
    }

    // ==================== SOCIETY STRUCTURE ====================
    if (path === '/towers') {
      if (method === 'GET') return respond(config, { towers: await listRecords('towers') });
      if (method === 'POST') {
        const created = await createRecord('towers', {
          societyName: DEFAULT_SOCIETY_NAME,
          name: body.name,
          code: String(body.code || '').toUpperCase(),
          totalFloors: Number(body.totalFloors || 4),
        });
        return respond(config, { tower: created }, 201);
      }
    }

    if (path === '/units/my-flat' && method === 'GET') {
      const [units, residents, vehicles, slots, invoices, towers] = await Promise.all([
        listRecords('units'),
        listRecords('residents'),
        listRecords('vehicles'),
        listRecords('parkingSlots'),
        listRecords('invoices'),
        listRecords('towers'),
      ]);
      const dbUnit = units.find((u) => u.id === 2 || u.flatNumber === 'A-102') || units[0] || null;
      const fallbackUnits = dbUnit ? [] : generateSociety600Units(1, DEFAULT_SOCIETY_NAME, towers);
      const unit = dbUnit || fallbackUnits.find((u) => u.flatNumber === 'A-102') || null;
      return respond(config, {
        unit,
        residents: unit ? residents.filter((r) => r.unitId === unit.id) : [],
        vehicles: unit ? vehicles.filter((v) => v.unitId === unit.id) : [],
        parkingSlots: unit ? slots.filter((s) => s.unitId === unit.id) : [],
        invoices: unit ? invoices.filter((i) => i.unitId === unit.id) : [],
      });
    }

    if (path === '/units') {
      if (method === 'GET') {
        const [tenants, dbUnits, towers] = await Promise.all([
          listRecords('saasTenants'),
          listRecords('units'),
          listRecords('towers'),
        ]);
        const reqTenantId = Number(params.get('tenantId') || 1);
        const activeSoc = tenants.find((t) => t.id === reqTenantId) || tenants[0];
        const sortedTowers = [...towers].sort((a, b) => a.id - b.id);
        const towerMap = new Map(sortedTowers.map((t) => [t.id, t]));
        const baseUnits =
          activeSoc && Number(activeSoc.currentFlats || 0) >= 600
            ? generateSociety600Units(activeSoc.id, activeSoc.name, sortedTowers)
            : [];
        const merged = new Map<string, AnyRecord>();
        for (const u of baseUnits) merged.set(u.flatNumber, u);
        if (!params.get('tenantId') || Number(params.get('tenantId')) === 1) {
          for (const u of dbUnits) {
            const t = towerMap.get(u.towerId);
            merged.set(String(u.flatNumber), {
              ...u,
              towerCode: u.towerCode || t?.code || String(u.flatNumber || 'A').charAt(0),
              towerName: u.towerName || t?.name || 'Tower',
            });
          }
        }
        return respond(config, {
          society: activeSoc || null,
          societies: [...tenants].sort((a, b) => a.id - b.id),
          units: Array.from(merged.values()).sort((a, b) =>
            String(a.flatNumber || '').localeCompare(String(b.flatNumber || ''))
          ),
        });
      }
      if (method === 'POST') {
        const created = await createRecord('units', {
          towerId: Number(body.towerId || 1),
          flatNumber: String(body.flatNumber || '').toUpperCase(),
          floor: Number(body.floor || 1),
          areaSqft: Number(body.areaSqft || 1200),
          bhkType: body.bhkType || '2BHK',
          occupancyStatus: body.occupancyStatus || 'vacant',
          intercomExt: body.intercomExt || null,
          monthlyParkingFee: String(body.monthlyParkingFee || '300.00'),
        });
        await logAudit('unit.created', 'unit', created.id, `Created unit ${created.flatNumber}`);
        return respond(config, { unit: created }, 201);
      }
    }

    const unitMatch = path.match(/^\/units\/(\d+)$/);
    if (unitMatch && method === 'PATCH') {
      const updated = await updateRecord('units', Number(unitMatch[1]), body);
      return respond(config, { unit: updated });
    }

    if (path === '/residents') {
      if (method === 'GET') {
        const [residents, units, tenants] = await Promise.all([
          listRecords('residents', 200),
          listRecords('units', 200),
          listRecords('saasTenants', 200),
        ]);
        const uMap = new Map(units.map((u) => [u.id, u.flatNumber]));
        const tMap = new Map(tenants.map((t) => [t.id, t.name]));
        const filterTenant = params.get('tenantId');
        const mapped = residents.map((r) => {
          const tid = Number(r.tenantId || tenants[0]?.id || 1);
          return {
            ...r,
            tenantId: tid,
            societyName: r.societyName || tMap.get(tid) || DEFAULT_SOCIETY_NAME,
            flatNumber: r.flatNumber || uMap.get(r.unitId) || '—',
            membershipStatus: normalizeMemberStatus(r.membershipStatus),
            memberCode: r.memberCode || generateMemberCode(tid, r.id),
          };
        });
        return respond(config, {
          residents:
            filterTenant && filterTenant !== 'ALL'
              ? mapped.filter((r) => Number(r.tenantId) === Number(filterTenant))
              : mapped,
        });
      }
      if (method === 'POST') {
        const created = await createRecord('residents', {
          ...body,
          tenantId: Number(body.tenantId || 1),
          unitId: Number(body.unitId || 1),
          isPrimary: Boolean(body.isPrimary),
          membershipStatus: normalizeMemberStatus(body.membershipStatus || 'approved'),
        });
        return respond(config, { resident: created }, 201);
      }
    }

    const resItemMatch = path.match(/^\/residents\/(\d+)$/);
    if (resItemMatch) {
      const rid = Number(resItemMatch[1]);
      if (method === 'PATCH') {
        const updated = await updateRecord('residents', rid, body);
        await logAudit('MEMBER_UPDATED', 'resident', rid, `Updated society member #${rid}${body.membershipStatus ? ` (${body.membershipStatus})` : ''}`);
        return respond(config, { resident: updated });
      }
      if (method === 'DELETE') {
        await deleteRecord('residents', rid);
        await logAudit('MEMBER_DELETED', 'resident', rid, `Removed society member #${rid}`);
        return respond(config, { deleted: true });
      }
    }

    if (path === '/member-registrations') {
      if (method === 'GET') {
        const [residents, units, tenants] = await Promise.all([
          listRecords('residents', 200),
          listRecords('units', 200),
          listRecords('saasTenants', 200),
        ]);
        const societies =
          tenants.length > 0
            ? [...tenants].sort((a, b) => a.id - b.id)
            : [{ id: 1, name: DEFAULT_SOCIETY_NAME, city: 'Default', currentFlats: units.length }];
        const uMap = new Map(units.map((u) => [u.id, u.flatNumber]));
        const tMap = new Map(societies.map((t) => [Number(t.id), String(t.name)]));
        const members = [...residents]
          .sort((a, b) => Number(b.id) - Number(a.id))
          .map((r) => {
            const tid = Number(r.tenantId || societies[0].id);
            const memStatus = normalizeMemberStatus(r.membershipStatus);
            return {
              ...r,
              tenantId: tid,
              societyName: String(r.societyName || tMap.get(tid) || societies[0].name),
              flatNumber: String(r.flatNumber || uMap.get(r.unitId) || '—'),
              fullName: String(r.fullName || 'Member'),
              relation: String(r.relation || 'owner'),
              phone: String(r.phone || ''),
              membershipStatus: memStatus,
              verificationStatus: normalizeVerificationStatus(r.verificationStatus, memStatus),
              loginStatus: normalizeLoginStatus(r.loginStatus, memStatus),
              attachedDocs: Array.isArray(r.attachedDocs) ? r.attachedDocs : [],
              memberCode: String(r.memberCode || generateMemberCode(tid, r.id)),
            };
          });
        const coverage = computeSocietyCoverage(
          societies.map((s) => ({ id: Number(s.id), name: String(s.name), city: String(s.city || ''), currentFlats: Number(s.currentFlats || 0) })),
          members
        );
        return respond(config, { societies, members, coverage });
      }
      if (method === 'POST') {
        const check = validateMemberRegistration({
          tenantId: body.tenantId,
          societyName: body.societyName,
          flatNumber: body.flatNumber,
          fullName: body.fullName,
          relation: body.relation,
          phone: body.phone,
          email: body.email,
          emergencyContact: body.emergencyContact,
          moveInDate: body.moveInDate,
          vehicleNumber: body.vehicleNumber,
        });
        if (!check.valid) {
          const err: any = new Error(Object.values(check.errors)[0] || 'Invalid registration data.');
          err.response = respond(config, { error: err.message, details: Object.entries(check.errors).map(([field, message]) => ({ field, message })) }, 400);
          err.isAxiosError = true;
          throw err;
        }
        const [tenants, units] = await Promise.all([
          listRecords('saasTenants', 200),
          listRecords('units', 200),
        ]);
        const tid = Number(body.tenantId);
        const soc = tenants.find((t) => Number(t.id) === tid);
        const socName = String(soc?.name || body.societyName || DEFAULT_SOCIETY_NAME);
        const cleanFlat = String(body.flatNumber).trim().toUpperCase();
        const matchedUnit = units.find(
          (u) => String(u.flatNumber || '').toUpperCase() === cleanFlat
        );
        const initialStatus = normalizeMemberStatus(body.initialStatus || 'pending');
        const initialVerification = initialStatus === 'approved' ? 'verified' : 'pending';
        const initialLogin = initialStatus === 'approved' && body.email ? 'active' : 'inactive';
        const created = await createRecord('residents', {
          tenantId: tid,
          societyName: socName,
          unitId: matchedUnit ? Number(matchedUnit.id) : 1,
          flatNumber: cleanFlat,
          fullName: String(body.fullName).trim(),
          relation: String(body.relation || 'owner'),
          phone: String(body.phone).trim(),
          email: body.email ? String(body.email).trim().toLowerCase() : null,
          emergencyContact: body.emergencyContact ? String(body.emergencyContact).trim() : null,
          moveInDate: body.moveInDate ? String(body.moveInDate).slice(0, 10) : new Date().toISOString().split('T')[0],
          vehicleNumber: body.vehicleNumber ? String(body.vehicleNumber).trim().toUpperCase() : null,
          isPrimary: body.relation === 'owner',
          membershipStatus: initialStatus,
          verificationStatus: initialVerification,
          loginStatus: initialLogin,
          verifiedAt: initialVerification === 'verified' ? new Date().toISOString() : null,
          verifiedByName: initialVerification === 'verified' ? getActorName() : null,
          loginActivatedAt: initialLogin === 'active' ? new Date().toISOString() : null,
          attachedDocs: [],
          memberCode: generateMemberCode(tid, randomCode(4)),
          registeredByName: getActorName(),
        });
        await logAudit(
          'MEMBER_REGISTERED',
          'resident',
          created.id,
          `Registered ${created.fullName} (${created.relation}) in ${socName} · Flat ${cleanFlat} [${initialStatus}]`
        );
        return respond(config, { member: created }, 201);
      }
    }

    const memRegMatch = path.match(/^\/member-registrations\/(\d+)$/);
    if (memRegMatch) {
      const mid = Number(memRegMatch[1]);
      if (method === 'PATCH') {
        const existing = await getRecord('residents', mid);
        if (!existing) {
          const err: any = new Error('Member registration not found.');
          err.response = respond(config, { error: err.message }, 404);
          err.isAxiosError = true;
          throw err;
        }
        const patch: Record<string, unknown> = {};
        const units = body.flatNumber ? await listRecords('units', 200) : [];

        if (body.fullName) patch.fullName = String(body.fullName).trim();
        if (body.phone) patch.phone = String(body.phone).trim();
        if (body.email !== undefined) {
          patch.email = body.email ? String(body.email).trim().toLowerCase() : null;
        }
        if (body.flatNumber) {
          const cleanFlat = String(body.flatNumber).trim().toUpperCase();
          patch.flatNumber = cleanFlat;
          const matchedUnit = units.find((u) => String(u.flatNumber || '').toUpperCase() === cleanFlat);
          if (matchedUnit) patch.unitId = Number(matchedUnit.id);
        }
        if (body.relation) patch.relation = String(body.relation);
        if (body.emergencyContact !== undefined) {
          patch.emergencyContact = body.emergencyContact ? String(body.emergencyContact).trim() : null;
        }
        if (body.vehicleNumber !== undefined) {
          patch.vehicleNumber = body.vehicleNumber ? String(body.vehicleNumber).trim().toUpperCase() : null;
        }
        if (body.verificationNotes !== undefined) {
          patch.verificationNotes = String(body.verificationNotes || '').slice(0, 400);
        }

        // Validate and normalize attached documents if sent
        if (Array.isArray(body.attachedDocs)) {
          const cleanedDocs: AttachedMemberDocument[] = [];
          for (const rawDoc of body.attachedDocs.slice(0, 12)) {
            const fname = String(rawDoc?.fileName || '').trim();
            if (!fname) continue;
            const fileCheck = validateAttachmentFile({ name: fname, size: typeof rawDoc?.fileSize === 'number' ? rawDoc.fileSize : undefined });
            if (!fileCheck.valid) {
              const err: any = new Error(fileCheck.error || 'Invalid attachment file.');
              err.response = respond(config, { error: err.message }, 400);
              err.isAxiosError = true;
              throw err;
            }
            const safeUrl = String(rawDoc?.fileUrl || '').trim();
            if (safeUrl && !isSafeAttachmentUrl(safeUrl)) {
              const err: any = new Error('Attachment link must start with https:// or http://.');
              err.response = respond(config, { error: err.message }, 400);
              err.isAxiosError = true;
              throw err;
            }
            cleanedDocs.push({
              id: String(rawDoc?.id || `doc_${randomCode(6)}`),
              docType: String(rawDoc?.docType || 'other') as MemberDocType,
              fileName: fname.slice(0, 140),
              fileSize: typeof rawDoc?.fileSize === 'number' ? Math.max(0, Math.round(rawDoc.fileSize)) : undefined,
              fileUrl: safeUrl ? safeUrl.slice(0, 500) : undefined,
              refLast4: rawDoc?.refLast4 ? maskReferenceLast4(String(rawDoc.refLast4)) : undefined,
              uploadedAt: String(rawDoc?.uploadedAt || new Date().toISOString()),
              uploadedBy: String(rawDoc?.uploadedBy || getActorName()),
              verified: Boolean(rawDoc?.verified),
            });
          }
          patch.attachedDocs = cleanedDocs;
        }

        const effectiveEmail = String(patch.email !== undefined ? patch.email || '' : existing.email || '');
        const effectiveFlat = String(patch.flatNumber || existing.flatNumber || '');
        let actionAudit = 'MEMBER_STATUS_UPDATED';
        let auditNote = `Updated member registration #${mid}`;
        const nowIso = new Date().toISOString();

        if (body.action === 'verify') {
          patch.verificationStatus = 'verified';
          patch.membershipStatus = 'approved';
          patch.verifiedAt = nowIso;
          patch.verifiedByName = getActorName();
          actionAudit = 'MEMBER_VERIFIED';
          auditNote = `Verified ${existing.fullName} (Flat ${effectiveFlat})`;
        } else if (body.action === 'verify_and_activate') {
          const gate = canActivateMemberLogin({
            verificationStatus: 'verified',
            membershipStatus: 'approved',
            email: effectiveEmail,
            flatNumber: effectiveFlat,
          });
          if (!gate.allowed) {
            const err: any = new Error(gate.reason || 'Cannot activate login.');
            err.response = respond(config, { error: err.message }, 400);
            err.isAxiosError = true;
            throw err;
          }
          patch.verificationStatus = 'verified';
          patch.membershipStatus = 'approved';
          patch.loginStatus = 'active';
          patch.verifiedAt = nowIso;
          patch.verifiedByName = getActorName();
          patch.loginActivatedAt = nowIso;
          if (Array.isArray(patch.attachedDocs)) {
            patch.attachedDocs = (patch.attachedDocs as AttachedMemberDocument[]).map((d) => ({ ...d, verified: true }));
          }
          actionAudit = 'MEMBER_LOGIN_ACTIVATED';
          auditNote = `Verified ${existing.fullName} and activated login (${effectiveEmail}) for Flat ${effectiveFlat}`;
          await createRecord('emailLogs', {
            recipientEmail: effectiveEmail,
            subject: `Your Society Mitra login is now active (${existing.societyName || DEFAULT_SOCIETY_NAME})`,
            template: 'member_login_activated',
            status: 'queued',
            preview: `Flat ${effectiveFlat} verified. Sign in to attach documents and access resident services.`,
          });
        } else if (body.action === 'activate_login') {
          const gate = canActivateMemberLogin({
            verificationStatus: patch.verificationStatus || existing.verificationStatus,
            membershipStatus: patch.membershipStatus || existing.membershipStatus,
            email: effectiveEmail,
            flatNumber: effectiveFlat,
          });
          if (!gate.allowed) {
            const err: any = new Error(gate.reason || 'Cannot activate login.');
            err.response = respond(config, { error: err.message }, 400);
            err.isAxiosError = true;
            throw err;
          }
          patch.loginStatus = 'active';
          patch.loginActivatedAt = nowIso;
          actionAudit = 'MEMBER_LOGIN_ACTIVATED';
          auditNote = `Activated login (${effectiveEmail}) for ${existing.fullName} · Flat ${effectiveFlat}`;
          await createRecord('emailLogs', {
            recipientEmail: effectiveEmail,
            subject: `Your Society Mitra login is now active (${existing.societyName || DEFAULT_SOCIETY_NAME})`,
            template: 'member_login_activated',
            status: 'queued',
            preview: `Your login has been activated by the society admin.`,
          });
        } else if (body.action === 'suspend_login') {
          patch.loginStatus = 'suspended';
          actionAudit = 'MEMBER_LOGIN_SUSPENDED';
          auditNote = `Suspended login for ${existing.fullName} (Flat ${effectiveFlat})`;
        } else if (body.action === 'reject') {
          patch.verificationStatus = 'rejected';
          patch.membershipStatus = 'rejected';
          patch.loginStatus = 'inactive';
          actionAudit = 'MEMBER_REJECTED';
          auditNote = `Rejected registration for ${existing.fullName}`;
        } else if (body.action === 'attach_docs') {
          actionAudit = 'MEMBER_DOCS_ATTACHED';
          auditNote = `Updated attached documents/flat details for ${existing.fullName} (Flat ${effectiveFlat})`;
        } else if (body.membershipStatus) {
          const nextStatus = normalizeMemberStatus(body.membershipStatus);
          patch.membershipStatus = nextStatus;
          if (nextStatus === 'approved') {
            patch.verificationStatus = 'verified';
            patch.verifiedAt = existing.verifiedAt || nowIso;
            patch.verifiedByName = existing.verifiedByName || getActorName();
          } else if (nextStatus === 'rejected') {
            patch.verificationStatus = 'rejected';
            patch.loginStatus = 'inactive';
          } else if (nextStatus === 'inactive') {
            patch.loginStatus = 'suspended';
          }
          auditNote = `Updated member registration #${mid} → ${nextStatus.toUpperCase()}`;
        }

        const updated = await updateRecord('residents', mid, patch);
        await logAudit(actionAudit, 'resident', mid, auditNote);
        return respond(config, { member: updated });
      }
      if (method === 'DELETE') {
        await deleteRecord('residents', mid);
        await logAudit('MEMBER_REGISTRATION_DELETED', 'resident', mid, `Deleted member registration #${mid}`);
        return respond(config, { deleted: true });
      }
    }

    if (path === '/member-invites') {
      if (method === 'GET') {
        const docs = await listRecords('documents', 200);
        const invites = docs
          .filter((d) => d.category === 'sm_ext_member_invite')
          .map((d) => {
            const evalRes = evaluateInviteStatus({
              status: (d.inviteStatus as 'active' | 'used' | 'expired' | 'revoked') || 'active',
              expiresAt: String(d.expiresAt || ''),
              maxUses: Number(d.maxUses || 1),
              usedCount: Number(d.usedCount || 0),
            });
            return {
              id: d.id,
              token: String(d.token || ''),
              tenantId: Number(d.tenantId || 1),
              societyName: String(d.societyName || DEFAULT_SOCIETY_NAME),
              flatNumber: String(d.flatNumber || ''),
              relation: String(d.relation || 'owner'),
              recipientName: String(d.recipientName || ''),
              recipientEmail: String(d.recipientEmail || ''),
              recipientPhone: String(d.recipientPhone || ''),
              maxUses: Number(d.maxUses || 1),
              usedCount: Number(d.usedCount || 0),
              expiresAt: String(d.expiresAt || ''),
              status: evalRes.status,
              createdByName: String(d.createdByName || ''),
              createdAt: String(d.createdAt || ''),
              lastUsedByName: d.lastUsedByName ? String(d.lastUsedByName) : undefined,
              lastUsedAt: d.lastUsedAt ? String(d.lastUsedAt) : undefined,
            };
          })
          .sort((a, b) => b.id - a.id);
        return respond(config, { invites });
      }
      if (method === 'POST') {
        const tid = Number(body.tenantId || 1);
        const tenants = await listRecords('saasTenants', 200);
        const soc = tenants.find((t) => Number(t.id) === tid);
        const socName = String(soc?.name || body.societyName || DEFAULT_SOCIETY_NAME);
        const token = generateInviteToken();
        const expiryHours = Math.min(24 * 90, Math.max(1, Number(body.expiryHours || 168)));
        const expiresAt = new Date(Date.now() + expiryHours * 3600 * 1000).toISOString();
        const maxUses = Math.min(50, Math.max(1, Number(body.maxUses || 1)));
        const cleanEmail = body.recipientEmail ? String(body.recipientEmail).trim().toLowerCase() : '';
        const cleanFlat = body.flatNumber ? String(body.flatNumber).trim().toUpperCase() : '';

        const created = await createRecord('documents', {
          category: 'sm_ext_member_invite',
          title: `Invite ${token} (${socName})`,
          visibility: 'admin',
          fileName: 'sm_ext_member_invite.json',
          fileUrl: '#sm_ext_member_invite',
          token,
          tenantId: tid,
          societyName: socName,
          flatNumber: cleanFlat,
          relation: String(body.relation || 'owner'),
          recipientName: body.recipientName ? String(body.recipientName).trim() : '',
          recipientEmail: cleanEmail,
          recipientPhone: body.recipientPhone ? String(body.recipientPhone).trim() : '',
          maxUses,
          usedCount: 0,
          expiresAt,
          inviteStatus: 'active',
          createdByName: getActorName(),
        });

        if (cleanEmail) {
          await createRecord('emailLogs', {
            recipientEmail: cleanEmail,
            subject: `Invitation to register at ${socName} — Society Mitra`,
            template: 'member_registration_invite',
            status: 'queued',
            preview: `Registration link created for ${cleanFlat || 'your flat'} (expires ${expiresAt.slice(0, 10)}).`,
          });
        }
        await logAudit(
          'MEMBER_INVITE_CREATED',
          'document',
          created.id,
          `Created member invite ${token} for ${socName}${cleanFlat ? ` · Flat ${cleanFlat}` : ''} (max ${maxUses})`
        );
        return respond(config, {
          invite: {
            ...created,
            status: 'active',
          },
        }, 201);
      }
    }

    if (path === '/member-invites/lookup' && method === 'GET') {
      const token = String(params.get('token') || '').trim().toUpperCase();
      if (!isValidInviteTokenFormat(token)) {
        const err: any = new Error('Invalid registration link code.');
        err.response = respond(config, { error: err.message, status: 'invalid' }, 400);
        err.isAxiosError = true;
        throw err;
      }
      const docs = await listRecords('documents', 200);
      const found = docs.find((d) => d.category === 'sm_ext_member_invite' && String(d.token || '').toUpperCase() === token);
      if (!found) {
        const err: any = new Error('This registration link was not found in your workspace.');
        err.response = respond(config, { error: err.message, status: 'not_found' }, 404);
        err.isAxiosError = true;
        throw err;
      }
      const evalRes = evaluateInviteStatus({
        status: (found.inviteStatus as 'active' | 'used' | 'expired' | 'revoked') || 'active',
        expiresAt: String(found.expiresAt || ''),
        maxUses: Number(found.maxUses || 1),
        usedCount: Number(found.usedCount || 0),
      });
      return respond(config, {
        valid: evalRes.valid,
        status: evalRes.status,
        reason: evalRes.reason,
        invite: {
          id: found.id,
          token: String(found.token),
          tenantId: Number(found.tenantId || 1),
          societyName: String(found.societyName || DEFAULT_SOCIETY_NAME),
          flatNumber: String(found.flatNumber || ''),
          relation: String(found.relation || 'owner'),
          recipientName: String(found.recipientName || ''),
          recipientEmail: String(found.recipientEmail || ''),
          expiresAt: String(found.expiresAt || ''),
          maxUses: Number(found.maxUses || 1),
          usedCount: Number(found.usedCount || 0),
        },
      });
    }

    if (path === '/member-invites/submit' && method === 'POST') {
      const token = String(body.token || '').trim().toUpperCase();
      if (!isValidInviteTokenFormat(token)) {
        const err: any = new Error('Invalid registration link code.');
        err.response = respond(config, { error: err.message }, 400);
        err.isAxiosError = true;
        throw err;
      }
      const docs = await listRecords('documents', 200);
      const found = docs.find((d) => d.category === 'sm_ext_member_invite' && String(d.token || '').toUpperCase() === token);
      if (!found) {
        const err: any = new Error('Registration link not found.');
        err.response = respond(config, { error: err.message }, 404);
        err.isAxiosError = true;
        throw err;
      }
      const evalRes = evaluateInviteStatus({
        status: (found.inviteStatus as 'active' | 'used' | 'expired' | 'revoked') || 'active',
        expiresAt: String(found.expiresAt || ''),
        maxUses: Number(found.maxUses || 1),
        usedCount: Number(found.usedCount || 0),
      });
      if (!evalRes.valid) {
        const err: any = new Error(evalRes.reason);
        err.response = respond(config, { error: evalRes.reason }, 400);
        err.isAxiosError = true;
        throw err;
      }

      const tid = Number(found.tenantId || 1);
      const socName = String(found.societyName || DEFAULT_SOCIETY_NAME);
      const targetFlat = String(found.flatNumber || body.flatNumber || '').trim().toUpperCase();
      const regCheck = validateMemberRegistration({
        tenantId: tid,
        societyName: socName,
        flatNumber: targetFlat,
        fullName: body.fullName,
        relation: body.relation || found.relation || 'owner',
        phone: body.phone,
        email: body.email,
        emergencyContact: body.emergencyContact,
        moveInDate: body.moveInDate,
        vehicleNumber: body.vehicleNumber,
      });
      if (!regCheck.valid) {
        const err: any = new Error(Object.values(regCheck.errors)[0] || 'Please fix highlighted fields.');
        err.response = respond(config, { error: err.message }, 400);
        err.isAxiosError = true;
        throw err;
      }
      if (!body.email || !String(body.email).trim()) {
        const err: any = new Error('Login email is required so the society admin can activate your account after verification.');
        err.response = respond(config, { error: err.message }, 400);
        err.isAxiosError = true;
        throw err;
      }

      const cleanedDocs: AttachedMemberDocument[] = [];
      if (Array.isArray(body.attachedDocs)) {
        for (const rawDoc of body.attachedDocs.slice(0, 8)) {
          const fname = String(rawDoc?.fileName || '').trim();
          if (!fname) continue;
          const fileCheck = validateAttachmentFile({ name: fname, size: typeof rawDoc?.fileSize === 'number' ? rawDoc.fileSize : undefined });
          if (!fileCheck.valid) {
            const err: any = new Error(fileCheck.error || 'Invalid attachment file.');
            err.response = respond(config, { error: err.message }, 400);
            err.isAxiosError = true;
            throw err;
          }
          const safeUrl = String(rawDoc?.fileUrl || '').trim();
          if (safeUrl && !isSafeAttachmentUrl(safeUrl)) {
            const err: any = new Error('Attachment link must start with https:// or http://.');
            err.response = respond(config, { error: err.message }, 400);
            err.isAxiosError = true;
            throw err;
          }
          cleanedDocs.push({
            id: String(rawDoc?.id || `doc_${randomCode(6)}`),
            docType: String(rawDoc?.docType || 'other') as MemberDocType,
            fileName: fname.slice(0, 140),
            fileSize: typeof rawDoc?.fileSize === 'number' ? Math.max(0, Math.round(rawDoc.fileSize)) : undefined,
            fileUrl: safeUrl ? safeUrl.slice(0, 500) : undefined,
            refLast4: rawDoc?.refLast4 ? maskReferenceLast4(String(rawDoc.refLast4)) : undefined,
            uploadedAt: new Date().toISOString(),
            uploadedBy: String(body.fullName).trim(),
            verified: false,
          });
        }
      }

      const units = await listRecords('units', 200);
      const matchedUnit = units.find((u) => String(u.flatNumber || '').toUpperCase() === targetFlat);
      const cleanEmail = String(body.email).trim().toLowerCase();

      const createdMember = await createRecord('residents', {
        tenantId: tid,
        societyName: socName,
        unitId: matchedUnit ? Number(matchedUnit.id) : 1,
        flatNumber: targetFlat,
        fullName: String(body.fullName).trim(),
        relation: String(body.relation || found.relation || 'owner'),
        phone: String(body.phone).trim(),
        email: cleanEmail,
        emergencyContact: body.emergencyContact ? String(body.emergencyContact).trim() : null,
        moveInDate: body.moveInDate ? String(body.moveInDate).slice(0, 10) : new Date().toISOString().split('T')[0],
        vehicleNumber: body.vehicleNumber ? String(body.vehicleNumber).trim().toUpperCase() : null,
        isPrimary: (body.relation || found.relation) === 'owner',
        membershipStatus: 'pending',
        verificationStatus: 'pending',
        loginStatus: 'inactive',
        inviteToken: token,
        linkedUserUid: auth.currentUser?.uid || null,
        attachedDocs: cleanedDocs,
        memberCode: generateMemberCode(tid, randomCode(4)),
        registeredByName: String(body.fullName).trim(),
      });

      const nextUsed = Number(found.usedCount || 0) + 1;
      const maxUses = Math.max(1, Number(found.maxUses || 1));
      await updateRecord('documents', found.id, {
        usedCount: nextUsed,
        inviteStatus: nextUsed >= maxUses ? 'used' : 'active',
        lastUsedByName: String(body.fullName).trim(),
        lastUsedAt: new Date().toISOString(),
      });

      await logAudit(
        'MEMBER_SELF_REGISTERED',
        'resident',
        createdMember.id,
        `${createdMember.fullName} registered via invite ${token} for ${socName} · Flat ${targetFlat} (${cleanedDocs.length} attachment${cleanedDocs.length === 1 ? '' : 's'})`
      );

      return respond(config, { member: createdMember }, 201);
    }

    const memInviteMatch = path.match(/^\/member-invites\/(\d+)$/);
    if (memInviteMatch) {
      const iid = Number(memInviteMatch[1]);
      if (method === 'PATCH') {
        const nextStatus = body.status === 'revoked' ? 'revoked' : 'active';
        const updated = await updateRecord('documents', iid, { inviteStatus: nextStatus });
        await logAudit('MEMBER_INVITE_UPDATED', 'document', iid, `Invite #${iid} set to ${nextStatus}`);
        return respond(config, { invite: { ...updated, status: nextStatus } });
      }
      if (method === 'DELETE') {
        await deleteRecord('documents', iid);
        await logAudit('MEMBER_INVITE_DELETED', 'document', iid, `Deleted member invite #${iid}`);
        return respond(config, { deleted: true });
      }
    }

    if (path === '/vehicles') {
      if (method === 'GET') {
        const [vehicles, units] = await Promise.all([listRecords('vehicles'), listRecords('units')]);
        const uMap = new Map(units.map((u) => [u.id, u.flatNumber]));
        return respond(config, {
          vehicles: vehicles.map((v) => ({ ...v, flatNumber: v.flatNumber || uMap.get(v.unitId) || '—' })),
        });
      }
      if (method === 'POST') {
        const unitId = Number(body.unitId || 2);
        const unit = await getRecord('units', unitId);
        const created = await createRecord('vehicles', {
          unitId,
          flatNumber: unit?.flatNumber || body.flatNumber || 'A-102',
          vehicleType: body.vehicleType || 'car',
          registrationNumber: String(body.registrationNumber || '').toUpperCase(),
          makeModel: body.makeModel || 'Vehicle',
          color: body.color || '',
          stickerTag: `GH-${randomCode(4)}`,
        });
        return respond(config, { vehicle: created }, 201);
      }
    }

    const vehQrMatch = path.match(/^\/vehicles\/(\d+)\/qr$/);
    if (vehQrMatch && method === 'GET') {
      const v = await getRecord('vehicles', Number(vehQrMatch[1]));
      if (!v) return respond(config, { error: 'Vehicle not found' }, 404);
      const qrToken = `SM-VEH-${v.id}-${String(v.registrationNumber).replace(/\s+/g, '')}`;
      return respond(config, {
        vehicle: v,
        qrPayload: qrToken,
        qrDataUrl: await makeQrDataUrl(qrToken),
      });
    }

    const vehDelMatch = path.match(/^\/vehicles\/(\d+)$/);
    if (vehDelMatch && method === 'DELETE') {
      await deleteRecord('vehicles', Number(vehDelMatch[1]));
      return respond(config, { deleted: true });
    }

    if (path === '/staff') {
      if (method === 'GET') {
        const [staff, attendance] = await Promise.all([
          listRecords('dailyStaff'),
          listRecords('staffAttendance'),
        ]);
        const insideSet = new Set(attendance.filter((a) => a.status === 'inside').map((a) => a.staffId));
        return respond(config, {
          staff: staff.map((s) => ({
            ...s,
            isInside: insideSet.has(s.id),
            activeAttendance: attendance.find((a) => a.staffId === s.id && a.status === 'inside') || null,
          })),
        });
      }
      if (method === 'POST') {
        const created = await createRecord('dailyStaff', {
          fullName: body.fullName,
          phone: body.phone,
          role: body.role || 'maid',
          passCode: body.passCode || `DS${randomCode(3)}`,
          assignedUnits: Array.isArray(body.assignedUnits)
            ? body.assignedUnits
            : String(body.assignedUnits || '')
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
          status: 'active',
        });
        return respond(config, { staff: created }, 201);
      }
    }

    if (path === '/directory/emergency' && method === 'GET') {
      return respond(config, {
        contacts: [
          { category: 'Security', name: 'Main Gate Security Desk', phone: '+91 20 6600 1001', hours: '24x7' },
          { category: 'Emergency', name: 'Fire & Rescue Helpline', phone: '101', hours: '24x7' },
          { category: 'Emergency', name: 'Ambulance / Medical', phone: '108', hours: '24x7' },
          { category: 'Emergency', name: 'Police Control Room', phone: '100', hours: '24x7' },
          { category: 'Maintenance', name: 'Electrician On-Call', phone: '+91 98200 77001', hours: '7 AM – 10 PM' },
          { category: 'Maintenance', name: 'Plumber On-Call', phone: '+91 98200 77002', hours: '7 AM – 10 PM' },
          { category: 'Committee', name: 'RWA Estate Manager', phone: '+91 98200 10000', hours: '9 AM – 6 PM' },
        ],
      });
    }

    // ==================== PARKING ====================
    if (path === '/parking/map' && method === 'GET') {
      const [slots, sessions] = await Promise.all([
        listRecords('parkingSlots'),
        listRecords('parkingSessions'),
      ]);
      const activeBySlot = new Map<number, AnyRecord>();
      for (const s of sessions) {
        if (s.status !== 'closed') activeBySlot.set(Number(s.slotId), s);
      }
      const normalized = [...slots]
        .sort((a, b) =>
          String(a.slotCode).localeCompare(String(b.slotCode), undefined, { numeric: true })
        )
        .map((slot) => ({
          ...slot,
          floor: normalizeFloorCode(slot as any),
          activeSession: activeBySlot.get(Number(slot.id)) || null,
        }));
      return respond(config, {
        floors: PARKING_FLOORS,
        slots: normalized,
      });
    }

    if (path === '/parking/seed-floors' && method === 'POST') {
      const res = await seedFourFloorParking();
      return respond(config, res);
    }

    if (path === '/parking/slots' && method === 'POST') {
      const slotCode = String(body.slotCode || '').trim().toUpperCase();
      if (!slotCode) return respond(config, { error: 'Slot code is required' }, 400);
      const zone = String(body.zone || 'A').toUpperCase();
      const slotType = String(body.slotType || (zone === 'B' ? 'ev_bay' : zone === 'C' ? 'two_wheeler' : zone === 'V' ? 'visitor' : 'covered_car'));
      const floor = normalizeFloorCode({ floor: body.floor, zone, slotCode, slotType });
      const created = await createRecord('parkingSlots', {
        slotCode,
        floor,
        zone,
        label: String(body.label || `${floor} Parking Bay ${slotCode}`).trim(),
        slotType,
        unitId: body.unitId ? Number(body.unitId) : null,
        flatNumber: body.flatNumber ? String(body.flatNumber).trim().toUpperCase() : null,
        status: String(body.status || 'available'),
        hourlyRate: Number(body.hourlyRate || (zone === 'V' ? 30 : zone === 'B' ? 25 : 0)).toFixed(2),
        freeWindowMinutes: Number(body.freeWindowMinutes || (zone === 'V' ? 120 : zone === 'B' ? 180 : 1440)),
      });
      return respond(config, { slot: created }, 201);
    }

    if (path === '/parking/sessions') {
      if (method === 'GET') return respond(config, { sessions: await listRecords('parkingSessions') });
      if (method === 'POST') {
        const slotId = Number(body.slotId);
        const slot = await getRecord('parkingSlots', slotId);
        if (!slot) return respond(config, { error: 'Parking slot not found' }, 404);
        const session = await createRecord('parkingSessions', {
          slotId,
          slotCode: slot.slotCode,
          vehiclePlate: String(body.vehiclePlate || '').toUpperCase(),
          vehicleType: body.vehicleType || (slot.slotType === 'ev_bay' ? 'ev' : slot.slotType === 'two_wheeler' ? 'two_wheeler' : 'car'),
          ticketCode: `PK-${randomCode(4)}`,
          entryTime: new Date().toISOString(),
          exitTime: null,
          feeAmount: '0.00',
          paymentStatus: 'free',
          status: 'active',
          notes: body.notes || '',
        });
        await updateRecord('parkingSlots', slotId, { status: 'occupied' });
        await createRecord('gateEvents', {
          gateName: 'Parking Entry',
          action: 'opened',
          summary: `Vehicle ${session.vehiclePlate} parked at ${slot.slotCode} (${normalizeFloorCode(slot as any)})`,
        });
        return respond(config, { session }, 201);
      }
    }

    const parkCloseMatch = path.match(/^\/parking\/sessions\/(\d+)\/close$/);
    if (parkCloseMatch && method === 'PATCH') {
      const sessionId = Number(parkCloseMatch[1]);
      const session = await getRecord('parkingSessions', sessionId);
      if (!session) return respond(config, { error: 'Session not found' }, 404);
      const slot = await getRecord('parkingSlots', Number(session.slotId));
      const minutesParked = Math.max(
        1,
        Math.round((Date.now() - new Date(session.entryTime || Date.now()).getTime()) / 60000)
      );
      const freeMins = Number(slot?.freeWindowMinutes || 120);
      const rate = Number(slot?.hourlyRate || 30);
      const billableHours = minutesParked > freeMins ? Math.ceil((minutesParked - freeMins) / 60) : 0;
      const calculatedFee = slot?.zone === 'A' ? 0 : billableHours * rate;
      await updateRecord('parkingSessions', sessionId, {
        status: 'closed',
        exitTime: new Date().toISOString(),
        feeAmount: calculatedFee.toFixed(2),
        paymentStatus: calculatedFee > 0 ? 'paid' : 'free',
      });
      if (slot) await updateRecord('parkingSlots', slot.id, { status: 'available' });
      return respond(config, { minutesParked, calculatedFee });
    }

    if (path === '/parking/check-overstays' && method === 'POST') {
      const [sessions, slots] = await Promise.all([
        listRecords('parkingSessions'),
        listRecords('parkingSlots'),
      ]);
      const slotMap = new Map(slots.map((s) => [Number(s.id), s]));
      let newlyFlagged = 0;
      const active = sessions.filter((s) => s.status !== 'closed');
      for (const s of active) {
        const slot = slotMap.get(Number(s.slotId));
        if (!slot) continue;
        const rate = Number(slot.hourlyRate || 0);
        if (slot.zone !== 'V' && rate <= 0) continue;
        const freeWindow = Number(slot.freeWindowMinutes || 120);
        const mins = Math.floor((Date.now() - new Date(s.entryTime).getTime()) / 60000);
        if (mins > freeWindow) {
          const hrs = Math.ceil((mins - freeWindow) / 60);
          const fee = hrs * (rate > 0 ? rate : 30);
          if (s.status !== 'overstay') newlyFlagged += 1;
          await updateRecord('parkingSessions', s.id, {
            status: 'overstay',
            feeAmount: fee.toFixed(2),
            paymentStatus: 'pending',
          });
        }
      }
      return respond(config, { checked: active.length, newlyFlagged });
    }

    const slotUpdateMatch = path.match(/^\/parking\/slots\/(\d+)$/);
    if (slotUpdateMatch) {
      const slotId = Number(slotUpdateMatch[1]);
      if (method === 'PATCH') {
        const nextPayload = { ...body };
        if (nextPayload.floor) {
          nextPayload.floor = normalizeFloorCode({
            floor: nextPayload.floor,
            zone: nextPayload.zone || 'A',
            slotCode: nextPayload.slotCode || '',
            slotType: nextPayload.slotType || '',
          });
        }
        return respond(config, { slot: await updateRecord('parkingSlots', slotId, nextPayload) });
      }
      if (method === 'DELETE') {
        const sessions = await listRecords('parkingSessions');
        const active = sessions.find((s) => Number(s.slotId) === slotId && s.status !== 'closed');
        if (active) {
          return respond(config, { error: 'Cannot delete an occupied bay. Release the vehicle first.' }, 409);
        }
        await deleteRecord('parkingSlots', slotId);
        return respond(config, { deleted: true, id: slotId });
      }
    }

    // ==================== GATE & VISITORS ====================
    if (path === '/gate/invites') {
      if (method === 'GET') return respond(config, { invites: await listRecords('visitorInvites') });
      if (method === 'POST') {
        const passCode = randomCode(6);
        const unitId = Number(body.unitId || 2);
        const unit = await getRecord('units', unitId);
        const invite = await createRecord('visitorInvites', {
          unitId,
          flatNumber: unit?.flatNumber || 'A-102',
          visitorName: body.visitorName,
          visitorPhone: body.visitorPhone || '',
          purpose: body.purpose || 'guest',
          vehiclePlate: body.vehiclePlate ? String(body.vehiclePlate).toUpperCase() : null,
          inviteType: body.inviteType || 'single_use',
          passCode,
          qrPayload: `SM-OTP-${passCode}`,
          validFrom: new Date().toISOString(),
          validUntil: body.validUntil || new Date(Date.now() + 86400000).toISOString(),
          status: 'active',
        });
        return respond(config, { invite, qrDataUrl: await makeQrDataUrl(invite.qrPayload) }, 201);
      }
    }

    const invQrMatch = path.match(/^\/gate\/invites\/(\d+)\/qr$/);
    if (invQrMatch && method === 'GET') {
      const inv = await getRecord('visitorInvites', Number(invQrMatch[1]));
      if (!inv) return respond(config, { error: 'Invite not found' }, 404);
      return respond(config, {
        invite: inv,
        qrDataUrl: await makeQrDataUrl(inv.qrPayload || `SM-OTP-${inv.passCode}`),
      });
    }

    const invCancelMatch = path.match(/^\/gate\/invites\/(\d+)\/cancel$/);
    if (invCancelMatch && method === 'PATCH') {
      return respond(config, {
        invite: await updateRecord('visitorInvites', Number(invCancelMatch[1]), { status: 'cancelled' }),
      });
    }

    const resolveUnitFlat = async (unitId: number, fallback = 'A-101'): Promise<string> => {
      const dbUnit = await getRecord('units', unitId);
      if (dbUnit?.flatNumber) return String(dbUnit.flatNumber);
      const towers = await listRecords('towers');
      const generated = generateSociety600Units(1, DEFAULT_SOCIETY_NAME, towers);
      const found = generated.find((u) => u.id === unitId);
      return found ? String(found.flatNumber) : fallback;
    };

    if (path === '/gate/check-otp' && method === 'POST') {
      const invites = await listRecords('visitorInvites');
      const code = String(body.passCode || body.otp || '').trim();
      const inv = invites.find((i) => String(i.passCode) === code && i.status === 'active');
      if (!inv) {
        return respond(
          config,
          { error: 'Invalid or expired OTP pass code. Load sample data or pre-approve a guest first.' },
          404
        );
      }
      return respond(config, {
        invite: {
          ...inv,
          flatNumber: inv.flatNumber || (await resolveUnitFlat(Number(inv.unitId || 2), 'A-102')),
          inviteType: inv.inviteType || 'single_use',
          validUntil: inv.validUntil || new Date(Date.now() + 8 * 3600000).toISOString(),
        },
      });
    }

    if (path === '/gate/verify-otp' && method === 'POST') {
      const invites = await listRecords('visitorInvites');
      const code = String(body.passCode || body.otp || '').trim();
      const inv = invites.find((i) => String(i.passCode) === code && i.status === 'active');
      if (!inv) return respond(config, { error: 'Invalid or expired OTP pass code.' }, 404);

      const flatNumber = inv.flatNumber || (await resolveUnitFlat(Number(inv.unitId || 2), 'A-102'));
      const slotId = body.parkingSlotId ? Number(body.parkingSlotId) : null;
      let slotCode: string | null = null;
      let parkingTicket: string | null = null;

      if (slotId) {
        const slot = await getRecord('parkingSlots', slotId);
        if (slot) {
          slotCode = String(slot.slotCode);
          parkingTicket = `PK-${randomCode(4)}`;
          await updateRecord('parkingSlots', slotId, { status: 'occupied' });
          await createRecord('parkingSessions', {
            slotId,
            slotCode,
            vehiclePlate: body.vehiclePlate || inv.vehiclePlate || 'GUEST',
            vehicleType: 'car',
            ticketCode: parkingTicket,
            entryTime: new Date().toISOString(),
            exitTime: null,
            feeAmount: '0.00',
            paymentStatus: 'free',
            status: 'active',
            notes: `OTP guest for ${flatNumber}`,
          });
        }
      }

      const log = await createRecord('visitorLogs', {
        inviteId: inv.id,
        unitId: Number(inv.unitId || 2),
        flatNumber,
        visitorName: inv.visitorName,
        visitorPhone: inv.visitorPhone || '+91 00000 00000',
        purpose: inv.purpose || 'guest',
        vehiclePlate: body.vehiclePlate || inv.vehiclePlate || null,
        parkingSlotId: slotId,
        parkingSlotCode: slotCode,
        slotCode,
        guardName: getActorName(),
        photoUrl: null,
        entryTime: new Date().toISOString(),
        exitTime: null,
        status: 'inside',
        denialReason: null,
      });

      if ((inv.inviteType || 'single_use') === 'single_use') {
        await updateRecord('visitorInvites', inv.id, { status: 'used' });
      }
      await createRecord('gateEvents', {
        gateName: 'Main Entry',
        action: 'opened',
        actorName: getActorName(),
        summary: `OTP verified: ${inv.visitorName} for Flat ${flatNumber}`,
      });
      return respond(config, { ...log, visitor: log, flatNumber, parkingTicket }, 201);
    }

    if (path === '/gate/visitors') {
      if (method === 'GET') {
        const list = await listRecords('visitorLogs');
        const st = params.get('status');
        const filtered = (st ? list.filter((v) => v.status === st) : list).map((v) => ({
          ...v,
          flatNumber: v.flatNumber || '—',
          parkingSlotCode: v.parkingSlotCode || v.slotCode || null,
          guardName: v.guardName || 'Main Gate',
          photoUrl: v.photoUrl || null,
          denialReason: v.denialReason || null,
        }));
        return respond(config, { logs: filtered, visitors: filtered });
      }
    }

    if (path === '/gate/visitors/walk-in' && method === 'POST') {
      const unitId = Number(body.unitId || 1);
      const flatNumber = await resolveUnitFlat(unitId, 'A-101');
      const slotId = body.parkingSlotId ? Number(body.parkingSlotId) : null;
      let slotCode: string | null = null;
      let parkingTicket: string | null = null;

      if (slotId) {
        const slot = await getRecord('parkingSlots', slotId);
        if (slot) {
          slotCode = String(slot.slotCode);
          parkingTicket = `PK-${randomCode(4)}`;
          await updateRecord('parkingSlots', slotId, { status: 'occupied' });
          await createRecord('parkingSessions', {
            slotId,
            slotCode,
            vehiclePlate: body.vehiclePlate ? String(body.vehiclePlate).toUpperCase() : 'VISITOR',
            vehicleType: body.vehicleType || 'car',
            ticketCode: parkingTicket,
            entryTime: new Date().toISOString(),
            exitTime: null,
            feeAmount: '0.00',
            paymentStatus: 'free',
            status: 'active',
            notes: `Walk-in for ${flatNumber}`,
          });
        }
      }

      const log = await createRecord('visitorLogs', {
        unitId,
        flatNumber,
        visitorName: body.visitorName,
        visitorPhone: body.visitorPhone || '',
        purpose: body.purpose || 'guest',
        vehiclePlate: body.vehiclePlate ? String(body.vehiclePlate).toUpperCase() : null,
        parkingSlotId: slotId,
        parkingSlotCode: slotCode,
        slotCode,
        guardName: getActorName(),
        photoUrl: null,
        entryTime: new Date().toISOString(),
        exitTime: null,
        status: 'inside',
        denialReason: null,
        notes: body.notes || '',
      });
      await createRecord('gateEvents', {
        gateName: 'Main Entry',
        action: 'opened',
        actorName: getActorName(),
        summary: `Walk-in visitor ${log.visitorName} checked in to ${log.flatNumber}`,
      });
      return respond(config, { ...log, visitor: log, parkingTicket }, 201);
    }

    const visOutMatch = path.match(/^\/gate\/visitors\/(\d+)\/checkout$/);
    if (visOutMatch && method === 'PATCH') {
      const id = Number(visOutMatch[1]);
      const existing = await getRecord('visitorLogs', id);
      if (!existing) return respond(config, { error: 'Visitor log not found' }, 404);

      let parkingFee = 0;
      const slotId = existing.parkingSlotId ? Number(existing.parkingSlotId) : null;
      if (slotId) {
        const [slot, sessions] = await Promise.all([
          getRecord('parkingSlots', slotId),
          listRecords('parkingSessions'),
        ]);
        const activeSession = sessions.find((s) => s.slotId === slotId && s.status !== 'closed');
        if (activeSession) {
          const mins = Math.max(
            1,
            Math.round((Date.now() - new Date(activeSession.entryTime || existing.entryTime).getTime()) / 60000)
          );
          const freeMins = Number(slot?.freeWindowMinutes || 120);
          const rate = Number(slot?.hourlyRate || 30);
          const billableHours = mins > freeMins ? Math.ceil((mins - freeMins) / 60) : 0;
          parkingFee = billableHours * rate;
          await updateRecord('parkingSessions', activeSession.id, {
            status: 'closed',
            exitTime: new Date().toISOString(),
            feeAmount: parkingFee.toFixed(2),
            paymentStatus: parkingFee > 0 ? 'paid' : 'free',
          });
        }
        if (slot) await updateRecord('parkingSlots', slotId, { status: 'available' });
      }

      const updated = await updateRecord('visitorLogs', id, {
        status: 'exited',
        exitTime: new Date().toISOString(),
      });
      await createRecord('gateEvents', {
        gateName: 'Main Exit',
        action: 'closed',
        actorName: getActorName(),
        summary: `Visitor ${existing.visitorName} checked out from ${existing.flatNumber}`,
      });
      return respond(config, { visitor: updated, parkingFee });
    }

    if (path === '/gate/visitors/deny' && method === 'POST') {
      const unitId = Number(body.unitId || 1);
      const flatNumber = await resolveUnitFlat(unitId, 'A-101');
      const denialReason = String(body.denialReason || body.reason || 'Unverified');
      const log = await createRecord('visitorLogs', {
        unitId,
        flatNumber,
        visitorName: body.visitorName || 'Unknown Visitor',
        visitorPhone: body.visitorPhone || '—',
        purpose: body.purpose || 'vendor',
        vehiclePlate: null,
        parkingSlotId: null,
        parkingSlotCode: null,
        guardName: getActorName(),
        photoUrl: null,
        entryTime: new Date().toISOString(),
        exitTime: null,
        status: 'denied',
        denialReason,
      });
      await createRecord('gateEvents', {
        gateName: 'Main Entry',
        action: 'denied',
        actorName: getActorName(),
        summary: `Visitor denied: ${log.visitorName} for Flat ${flatNumber} (${denialReason})`,
      });
      return respond(config, { denied: true, log }, 201);
    }

    const staffInMatch = path.match(/^\/gate\/staff\/(\d+)\/check-in$/);
    if (staffInMatch && method === 'POST') {
      const staffId = Number(staffInMatch[1]);
      const st = await getRecord('dailyStaff', staffId);
      const rec = await createRecord('staffAttendance', {
        staffId,
        staffName: st?.fullName || 'Staff',
        status: 'inside',
        entryTime: new Date().toISOString(),
        exitTime: null,
      });
      return respond(config, { attendance: rec }, 201);
    }

    const staffOutMatch = path.match(/^\/gate\/staff\/(\d+)\/check-out$/);
    if (staffOutMatch && method === 'POST') {
      const staffId = Number(staffOutMatch[1]);
      const list = await listRecords('staffAttendance');
      const active = list.find((a) => a.staffId === staffId && a.status === 'inside');
      if (active) {
        await updateRecord('staffAttendance', active.id, {
          status: 'exited',
          exitTime: new Date().toISOString(),
        });
      }
      return respond(config, { checkedOut: true });
    }

    if (path === '/gate/events') {
      if (method === 'GET') return respond(config, { events: await listRecords('gateEvents') });
      if (method === 'POST') {
        const ev = await createRecord('gateEvents', {
          gateName: body.gateName || 'Main Entry',
          action: body.action || 'opened',
          actorName: getActorName(),
          summary: body.summary || `Manual gate ${body.action || 'opened'} at ${body.gateName || 'Main Entry'}`,
        });
        return respond(config, { event: ev }, 201);
      }
    }

    if (path === '/gate/car-qr/scan' && method === 'POST') {
      const [vehicles, slots, sessions, blacklist] = await Promise.all([
        listRecords('vehicles'),
        listRecords('parkingSlots'),
        listRecords('parkingSessions'),
        listRecords('blacklist'),
      ]);
      const rawInput = String(body.qrPayload || body.plate || '').trim();
      const norm = rawInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const authMethod: 'qr' | 'manual_plate' = body.qrPayload ? 'qr' : 'manual_plate';

      const matched = vehicles.find((v) => {
        const plateNorm = String(v.registrationNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return (
          (plateNorm && norm.includes(plateNorm)) ||
          (body.qrPayload && String(body.qrPayload).includes(`SM-VEH-${v.id}-`))
        );
      });

      const isBlacklisted = blacklist.some((b) => {
        const blPlate = String(b.vehiclePlate || b.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return blPlate && norm.includes(blPlate);
      });

      if (!matched || isBlacklisted) {
        const reason = isBlacklisted ? 'Vehicle is blacklisted' : 'Vehicle QR or plate not registered';
        const message = `${reason}: ${rawInput || 'Unknown'}. Boom barrier remains locked.`;
        await createRecord('gateEvents', {
          gateName: body.gateName || 'Boom Barrier',
          action: 'denied',
          actorName: getActorName(),
          summary: `Car QR denied for ${rawInput || 'Unknown'} (${reason})`,
        });
        return respond(
          config,
          {
            decision: 'DENIED',
            barrier: 'Barrier LOCKED',
            authMethod,
            reason,
            message,
          },
          403
        );
      }

      const activeSession = sessions.find(
        (s) =>
          s.status !== 'closed' &&
          String(s.vehiclePlate || '').toUpperCase().replace(/[^A-Z0-9]/g, '') ===
            String(matched.registrationNumber || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
      );
      const requestedDir = String(body.direction || 'auto');
      const isExit = requestedDir === 'exit' || (requestedDir === 'auto' && Boolean(activeSession));
      const matchedSlot = slots.find(
        (s) => (activeSession && s.id === activeSession.slotId) || s.flatNumber === matched.flatNumber
      );

      let decision: 'ENTRY_ALLOWED' | 'EXIT_ALLOWED' = isExit ? 'EXIT_ALLOWED' : 'ENTRY_ALLOWED';
      let barrier = isExit ? 'Exit Barrier OPENED' : 'Entry Barrier OPENED';
      let durationMinutes: number | undefined;
      let fee: number | undefined;

      if (isExit && activeSession) {
        durationMinutes = Math.max(
          1,
          Math.round((Date.now() - new Date(activeSession.entryTime || Date.now()).getTime()) / 60000)
        );
        fee = 0;
        await updateRecord('parkingSessions', activeSession.id, {
          status: 'closed',
          exitTime: new Date().toISOString(),
          feeAmount: '0.00',
          paymentStatus: 'free',
        });
        if (matchedSlot) {
          await updateRecord('parkingSlots', matchedSlot.id, { status: 'available' });
        }
      } else if (!isExit && !activeSession && matchedSlot) {
        await createRecord('parkingSessions', {
          slotId: matchedSlot.id,
          slotCode: matchedSlot.slotCode,
          vehiclePlate: matched.registrationNumber,
          vehicleType: matched.vehicleType || 'car',
          ticketCode: `PK-${randomCode(4)}`,
          entryTime: new Date().toISOString(),
          exitTime: null,
          feeAmount: '0.00',
          paymentStatus: 'free',
          status: 'active',
          notes: `Resident Car QR entry (${matched.flatNumber})`,
        });
        await updateRecord('parkingSlots', matchedSlot.id, { status: 'occupied' });
      }

      const message = isExit
        ? `Exit cleared for ${matched.registrationNumber} (Flat ${matched.flatNumber}).`
        : `Entry cleared for ${matched.registrationNumber} (Flat ${matched.flatNumber}).`;
      const ev = await createRecord('gateEvents', {
        gateName: isExit ? 'Main Exit Barrier' : 'Main Entry Barrier',
        action: isExit ? 'closed' : 'opened',
        actorName: getActorName(),
        summary: `Car QR ${isExit ? 'exit' : 'entry'} verified for ${matched.registrationNumber} (Flat ${matched.flatNumber})`,
      });

      return respond(config, {
        allowed: true,
        decision,
        barrier,
        authMethod,
        message,
        durationMinutes,
        fee,
        vehicle: {
          id: matched.id,
          flatNumber: matched.flatNumber || '—',
          towerName: matched.towerName || `Tower ${String(matched.flatNumber || 'A').charAt(0)}`,
          vehicleType: matched.vehicleType || 'car',
          registrationNumber: matched.registrationNumber,
          makeModel: matched.makeModel || 'Vehicle',
          rfidTag: matched.rfidTag || matched.stickerTag || null,
        },
        slot: matchedSlot
          ? { slotCode: String(matchedSlot.slotCode), zone: String(matchedSlot.zone || 'A') }
          : null,
        event: ev,
      });
    }

    if (path === '/gate/car-qr/history' && method === 'GET') {
      const events = await listRecords('gateEvents');
      const rows = events.filter((e) => {
        const s = String(e.summary || '').toLowerCase();
        return s.includes('car qr') || s.includes('gate poster qr');
      });
      return respond(config, { events: rows, history: rows });
    }

    const readGateAllotments = async (): Promise<GateQrAllotment[]> => {
      const docs = await listRecords('documents');
      return docs
        .filter((d) => d.category === 'gate_qr_allotment')
        .map((d) => ({
          id: Number(d.id),
          gateCode: String(d.gateCode || '').toUpperCase(),
          residentEmail: normalizeLoginEmail(d.residentEmail),
          residentName: String(d.residentName || 'Resident'),
          flatNumber: String(d.flatNumber || '—'),
          vehiclePlate: d.vehiclePlate ? String(d.vehiclePlate) : null,
          status: (d.status === 'revoked' ? 'revoked' : 'active') as 'active' | 'revoked',
          token: String(d.token || computeResidentGateToken(String(d.gateCode || 'MAIN-ENTRY'), String(d.residentEmail || ''))),
          allottedBy: d.uploadedByName ? String(d.uploadedByName) : 'Admin',
          allottedAt: String(d.allottedAt || d.createdAt || new Date().toISOString()),
        }));
    };

    const readGateBulkAllotments = async (): Promise<GateBulkAllotment[]> => {
      const docs = await listRecords('documents');
      return docs
        .filter((d) => d.category === 'gate_qr_allotment_bulk')
        .map((d) => ({
          id: Number(d.id),
          gateCode: String(d.gateCode || '').toUpperCase(),
          enabled: Boolean(d.enabled),
          totalFlats: Number(d.totalFlats || 600),
          excludedEmails: Array.isArray(d.excludedEmails)
            ? d.excludedEmails.map((e: unknown) => normalizeLoginEmail(String(e || ''))).filter(Boolean)
            : [],
          excludedFlats: Array.isArray(d.excludedFlats)
            ? d.excludedFlats.map((f: unknown) => String(f || '').trim().toUpperCase()).filter(Boolean)
            : [],
          allottedBy: d.uploadedByName ? String(d.uploadedByName) : 'Admin',
          allottedAt: String(d.allottedAt || d.createdAt || new Date().toISOString()),
        }));
    };

    const upsertGateBulkAllotment = async (
      gateCode: string,
      patch: Partial<Pick<GateBulkAllotment, 'enabled' | 'totalFlats' | 'excludedEmails' | 'excludedFlats'>>
    ): Promise<GateBulkAllotment> => {
      const code = gateCode.toUpperCase().trim();
      const all = await readGateBulkAllotments();
      const existing = all.find((b) => b.gateCode === code);
      const nextExcludedEmails = Array.from(
        new Set(
          (patch.excludedEmails ?? existing?.excludedEmails ?? [])
            .map((e) => normalizeLoginEmail(e))
            .filter(Boolean)
        )
      );
      const nextExcludedFlats = Array.from(
        new Set(
          (patch.excludedFlats ?? existing?.excludedFlats ?? [])
            .map((f) => String(f || '').trim().toUpperCase())
            .filter(Boolean)
        )
      );
      const nextEnabled = patch.enabled ?? existing?.enabled ?? false;
      const nextTotalFlats = patch.totalFlats ?? existing?.totalFlats ?? 600;
      const nowIso = new Date().toISOString();

      let saved: AnyRecord;
      if (existing?.id) {
        saved = await updateRecord('documents', existing.id, {
          enabled: nextEnabled,
          totalFlats: nextTotalFlats,
          excludedEmails: nextExcludedEmails,
          excludedFlats: nextExcludedFlats,
          allottedAt: nowIso,
        });
      } else {
        saved = await createRecord('documents', {
          title: `Gate QR Bulk Allotment — ${code}`,
          category: 'gate_qr_allotment_bulk',
          description: `All-flats gate QR allotment settings for ${code}`,
          fileName: `${code}-all-flats.qr`,
          fileUrl: '#gate-qr-bulk',
          visibility: 'admin',
          uploadedByName: getActorName(),
          gateCode: code,
          enabled: nextEnabled,
          totalFlats: nextTotalFlats,
          excludedEmails: nextExcludedEmails,
          excludedFlats: nextExcludedFlats,
          allottedAt: nowIso,
        });
      }

      return {
        id: Number(saved.id),
        gateCode: code,
        enabled: nextEnabled,
        totalFlats: nextTotalFlats,
        excludedEmails: nextExcludedEmails,
        excludedFlats: nextExcludedFlats,
        allottedBy: getActorName(),
        allottedAt: nowIso,
      };
    };

    const getTotalSocietyFlats = async (): Promise<number> => {
      const [units, towers] = await Promise.all([listRecords('units'), listRecords('towers')]);
      if (units.length >= 600) return units.length;
      const generated = generateSociety600Units(1, DEFAULT_SOCIETY_NAME, towers);
      return Math.max(units.length, generated.length, 600);
    };

    const findResidentFlatByEmail = (residents: AnyRecord[], email: string): string | null => {
      const norm = normalizeLoginEmail(email);
      if (!norm) return null;
      const found = residents.find((r) => normalizeLoginEmail(r.email) === norm);
      return found?.flatNumber ? String(found.flatNumber).trim().toUpperCase() : null;
    };

    if (path === '/gate/posters' && method === 'GET') {
      const [meta, allotments, bulkAllotments, residents, totalSocietyFlats] = await Promise.all([
        getWorkspaceMeta(),
        readGateAllotments(),
        readGateBulkAllotments(),
        listRecords('residents'),
        getTotalSocietyFlats(),
      ]);
      const societyName = meta.societyName || DEFAULT_SOCIETY_NAME;
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://societymitra.app';
      const posters = await Promise.all(
        GATE_POSTERS.map(async (g) => {
          const url = buildGatePosterUrl(origin, g);
          const qrDataUrl = await makeQrDataUrl(url);
          return {
            ...g,
            societyName,
            qrUrl: url,
            qrDataUrl,
          };
        })
      );
      const enrichedAllotments = await Promise.all(
        allotments.map(async (a) => {
          const gateCfg = getGatePosterConfig(a.gateCode) || GATE_POSTERS[0];
          const qrUrl = buildResidentGateQrUrl(origin, gateCfg, a.residentEmail);
          const qrDataUrl = await makeQrDataUrl(qrUrl);
          return { ...a, qrUrl, qrDataUrl };
        })
      );
      const currentEmail = normalizeLoginEmail(auth.currentUser?.email);
      return respond(config, {
        societyName,
        currentUserEmail: currentEmail,
        totalSocietyFlats,
        posters,
        allotments: enrichedAllotments,
        bulkAllotments,
        residents: residents.map((r) => ({
          id: r.id,
          fullName: r.fullName,
          email: normalizeLoginEmail(r.email),
          flatNumber: r.flatNumber || 'A-101',
        })),
      });
    }

    if (path === '/gate/allotments/all-flats' && method === 'POST') {
      const gateCode = String(body.gateCode || 'MAIN-ENTRY').toUpperCase().trim();
      const applyAllGates = body.scope === 'all_gates';
      const targetGates = applyAllGates
        ? GATE_POSTERS
        : [getGatePosterConfig(gateCode)].filter(Boolean) as typeof GATE_POSTERS;
      if (targetGates.length === 0) return respond(config, { error: 'Invalid gate code' }, 400);

      const [totalFlats, existingIndividual] = await Promise.all([
        getTotalSocietyFlats(),
        readGateAllotments(),
      ]);

      const updatedBulks: GateBulkAllotment[] = [];
      for (const gateCfg of targetGates) {
        const bulk = await upsertGateBulkAllotment(gateCfg.code, {
          enabled: true,
          totalFlats,
          excludedEmails: [],
          excludedFlats: [],
        });
        updatedBulks.push(bulk);

        // Reactivate any previously revoked individual allotments on this gate
        const revokedDocs = existingIndividual.filter(
          (a) => a.gateCode === gateCfg.code && a.status !== 'active' && a.id
        );
        await Promise.all(
          revokedDocs.map((docItem) =>
            updateRecord('documents', docItem.id!, {
              status: 'active',
              allottedAt: new Date().toISOString(),
            })
          )
        );
        await logAudit(
          'gate_qr.all_flats_allotted',
          'gate_qr',
          bulk.id || 0,
          `Allotted all ${totalFlats} flats to ${gateCfg.name} QR`
        );
      }

      return respond(config, {
        totalFlats,
        bulkAllotments: updatedBulks,
        gatesUpdated: targetGates.length,
      });
    }

    const bulkDelMatch = path.match(/^\/gate\/allotments\/all-flats\/([^/]+)$/);
    if (bulkDelMatch && method === 'DELETE') {
      const gateCode = decodeURIComponent(bulkDelMatch[1]).toUpperCase().trim();
      const gateCfg = getGatePosterConfig(gateCode);
      if (!gateCfg) return respond(config, { error: 'Invalid gate code' }, 400);
      const bulk = await upsertGateBulkAllotment(gateCfg.code, {
        enabled: false,
      });
      await logAudit(
        'gate_qr.all_flats_cleared',
        'gate_qr',
        bulk.id || 0,
        `Cleared all-flats QR allotment for ${gateCfg.name}`
      );
      return respond(config, { bulkAllotment: bulk });
    }

    if (path === '/gate/allotments/remove-member' && method === 'POST') {
      const gateCode = String(body.gateCode || 'MAIN-ENTRY').toUpperCase().trim();
      const gateCfg = getGatePosterConfig(gateCode);
      if (!gateCfg) return respond(config, { error: 'Invalid gate code' }, 400);
      const residentEmail = normalizeLoginEmail(body.residentEmail);
      const flatNumber = body.flatNumber ? String(body.flatNumber).trim().toUpperCase() : '';
      if (!residentEmail && !flatNumber) {
        return respond(config, { error: 'Provide a resident email or flat number to remove' }, 400);
      }

      const [existingIndividual, existingBulks] = await Promise.all([
        readGateAllotments(),
        readGateBulkAllotments(),
      ]);

      // Delete any matching individual allotment doc(s) for this gate
      const toDelete = existingIndividual.filter(
        (a) =>
          a.gateCode === gateCfg.code &&
          ((residentEmail && normalizeLoginEmail(a.residentEmail) === residentEmail) ||
            (!residentEmail && flatNumber && String(a.flatNumber).toUpperCase() === flatNumber))
      );
      await Promise.all(
        toDelete.filter((d) => d.id).map((d) => deleteRecord('documents', d.id!))
      );

      // If bulk All-Flats is enabled on this gate, exclude the removed member/flat
      const bulk = existingBulks.find((b) => b.gateCode === gateCfg.code);
      let updatedBulk: GateBulkAllotment | null = bulk || null;
      if (bulk?.enabled) {
        const nextEmails = residentEmail
          ? Array.from(new Set([...bulk.excludedEmails, residentEmail]))
          : bulk.excludedEmails;
        const nextFlats =
          !residentEmail && flatNumber
            ? Array.from(new Set([...bulk.excludedFlats, flatNumber]))
            : bulk.excludedFlats;
        updatedBulk = await upsertGateBulkAllotment(gateCfg.code, {
          enabled: true,
          excludedEmails: nextEmails,
          excludedFlats: nextFlats,
        });
      }

      await logAudit(
        'gate_qr.member_removed',
        'gate_qr',
        updatedBulk?.id || 0,
        `Removed ${residentEmail || `Flat ${flatNumber}`} from ${gateCfg.name} QR allotments`
      );
      return respond(config, { removed: true, deletedCount: toDelete.length, bulkAllotment: updatedBulk });
    }

    if (path === '/gate/allotments/restore-member' && method === 'POST') {
      const gateCode = String(body.gateCode || 'MAIN-ENTRY').toUpperCase().trim();
      const gateCfg = getGatePosterConfig(gateCode);
      if (!gateCfg) return respond(config, { error: 'Invalid gate code' }, 400);
      const residentEmail = normalizeLoginEmail(body.residentEmail);
      const flatNumber = body.flatNumber ? String(body.flatNumber).trim().toUpperCase() : '';
      const existingBulks = await readGateBulkAllotments();
      const bulk = existingBulks.find((b) => b.gateCode === gateCfg.code);
      if (!bulk) return respond(config, { restored: true, bulkAllotment: null });
      const updatedBulk = await upsertGateBulkAllotment(gateCfg.code, {
        excludedEmails: residentEmail
          ? bulk.excludedEmails.filter((e) => e !== residentEmail)
          : bulk.excludedEmails,
        excludedFlats: flatNumber
          ? bulk.excludedFlats.filter((f) => f !== flatNumber)
          : bulk.excludedFlats,
      });
      await logAudit(
        'gate_qr.member_restored',
        'gate_qr',
        updatedBulk.id || 0,
        `Restored ${residentEmail || `Flat ${flatNumber}`} to ${gateCfg.name} QR allotments`
      );
      return respond(config, { restored: true, bulkAllotment: updatedBulk });
    }

    if (path === '/gate/allotments') {
      if (method === 'GET') {
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://societymitra.app';
        const allotments = await readGateAllotments();
        const enriched = await Promise.all(
          allotments.map(async (a) => {
            const gateCfg = getGatePosterConfig(a.gateCode) || GATE_POSTERS[0];
            const qrUrl = buildResidentGateQrUrl(origin, gateCfg, a.residentEmail);
            return { ...a, qrUrl, qrDataUrl: await makeQrDataUrl(qrUrl) };
          })
        );
        return respond(config, { allotments: enriched });
      }
      if (method === 'POST') {
        const gateCode = String(body.gateCode || 'MAIN-ENTRY').toUpperCase().trim();
        const gateCfg = getGatePosterConfig(gateCode);
        if (!gateCfg) return respond(config, { error: 'Invalid gate code' }, 400);
        const residentEmail = normalizeLoginEmail(body.residentEmail);
        if (!residentEmail || !residentEmail.includes('@')) {
          return respond(config, { error: 'A valid resident login email is required' }, 400);
        }
        const residentName = String(body.residentName || residentEmail.split('@')[0]).trim();
        const flatNumber = String(body.flatNumber || 'A-102').trim().toUpperCase();
        const vehiclePlate = body.vehiclePlate ? String(body.vehiclePlate).trim().toUpperCase() : null;
        const token = computeResidentGateToken(gateCfg.code, residentEmail);
        const [existingList, existingBulks] = await Promise.all([
          readGateAllotments(),
          readGateBulkAllotments(),
        ]);
        const dup = existingList.find(
          (a) => a.gateCode === gateCfg.code && normalizeLoginEmail(a.residentEmail) === residentEmail
        );
        let saved: AnyRecord;
        if (dup && dup.id) {
          saved = await updateRecord('documents', dup.id, {
            residentName,
            flatNumber,
            vehiclePlate,
            status: 'active',
            token,
            allottedAt: new Date().toISOString(),
          });
        } else {
          saved = await createRecord('documents', {
            title: `Gate QR Allotment — ${gateCfg.code} — ${residentEmail}`,
            category: 'gate_qr_allotment',
            description: `Gate QR allotted to ${residentName} (${residentEmail})`,
            fileName: `${gateCfg.code}-${residentEmail}.qr`,
            fileUrl: '#gate-qr',
            visibility: 'admin',
            uploadedByName: getActorName(),
            gateCode: gateCfg.code,
            residentEmail,
            residentName,
            flatNumber,
            vehiclePlate,
            status: 'active',
            token,
            allottedAt: new Date().toISOString(),
          });
        }

        // Un-exclude this email/flat if it was previously removed from bulk all-flats grant
        const bulk = existingBulks.find((b) => b.gateCode === gateCfg.code);
        if (
          bulk &&
          (bulk.excludedEmails.includes(residentEmail) ||
            (flatNumber && bulk.excludedFlats.includes(flatNumber)))
        ) {
          await upsertGateBulkAllotment(gateCfg.code, {
            excludedEmails: bulk.excludedEmails.filter((e) => e !== residentEmail),
            excludedFlats: bulk.excludedFlats.filter((f) => f !== flatNumber),
          });
        }

        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://societymitra.app';
        const qrUrl = buildResidentGateQrUrl(origin, gateCfg, residentEmail);
        const qrDataUrl = await makeQrDataUrl(qrUrl);
        await logAudit('gate_qr.allotted', 'gate_qr', saved.id, `Allotted ${gateCfg.name} QR to ${residentEmail} (${flatNumber})`);
        return respond(
          config,
          {
            allotment: {
              id: saved.id,
              gateCode: gateCfg.code,
              residentEmail,
              residentName,
              flatNumber,
              vehiclePlate,
              status: 'active',
              token,
              qrUrl,
              qrDataUrl,
            },
          },
          201
        );
      }
    }

    const allotMatch = path.match(/^\/gate\/allotments\/(\d+)$/);
    if (allotMatch) {
      const allotId = Number(allotMatch[1]);
      if (method === 'PATCH') {
        const nextStatus = body.status === 'revoked' ? 'revoked' : 'active';
        const updated = await updateRecord('documents', allotId, { status: nextStatus });
        return respond(config, { allotment: updated });
      }
      if (method === 'DELETE') {
        const existing = await getRecord('documents', allotId);
        await deleteRecord('documents', allotId);
        // If bulk all-flats is enabled on that gate, also exclude the removed email so they lose access immediately
        if (existing?.category === 'gate_qr_allotment' && existing.gateCode && existing.residentEmail) {
          const gateCode = String(existing.gateCode).toUpperCase();
          const email = normalizeLoginEmail(existing.residentEmail);
          const bulks = await readGateBulkAllotments();
          const bulk = bulks.find((b) => b.gateCode === gateCode);
          if (bulk?.enabled && email) {
            await upsertGateBulkAllotment(gateCode, {
              enabled: true,
              excludedEmails: Array.from(new Set([...bulk.excludedEmails, email])),
            });
          }
          await logAudit(
            'gate_qr.member_removed',
            'gate_qr',
            allotId,
            `Removed ${email} from ${gateCode} QR allotments`
          );
        }
        return respond(config, { deleted: true, id: allotId });
      }
    }

    if (path === '/gate/poster/verify' && method === 'POST') {
      const parsed = body.qrPayload ? parseGatePosterInput(String(body.qrPayload)) : null;
      const gateCode = String(parsed?.gateCode || body.gateCode || '').toUpperCase().trim();
      const gateCfg = parsed?.config || getGatePosterConfig(gateCode);
      const loggedInEmail = normalizeLoginEmail(auth.currentUser?.email);
      if (!gateCfg) {
        return respond(config, {
          valid: false,
          loggedInEmail,
          reason: 'Invalid QR code — unrecognized gate poster.',
        });
      }
      const [allotments, bulkAllotments, residents] = await Promise.all([
        readGateAllotments(),
        readGateBulkAllotments(),
        listRecords('residents'),
      ]);
      const bulkAllotment = bulkAllotments.find((b) => b.gateCode === gateCfg.code) || null;
      const residentFlatNumber = findResidentFlatByEmail(residents, loggedInEmail);
      const check = verifyGateQrAllotment({
        gateCode: gateCfg.code,
        loggedInEmail,
        qrAllottedEmail: parsed?.allottedEmail || (body.allottedEmail ? normalizeLoginEmail(body.allottedEmail) : null),
        qrToken: parsed?.token || (body.token ? String(body.token) : null),
        allotments,
        bulkAllotment,
        residentFlatNumber,
      });
      return respond(config, {
        ...check,
        loggedInEmail,
        gate: gateCfg,
      });
    }

    if (path === '/gate/poster/history' && method === 'GET') {
      const events = await listRecords('gateEvents');
      const rows = events.filter((e) => {
        const s = String(e.summary || '').toLowerCase();
        return s.includes('gate poster qr') || s.includes('invalid qr');
      });
      return respond(config, { events: rows });
    }

    if (path === '/gate/poster/open' && method === 'POST') {
      const parsed = body.qrPayload ? parseGatePosterInput(String(body.qrPayload)) : null;
      const gateCode = String(parsed?.gateCode || body.gateCode || 'MAIN-ENTRY').toUpperCase();
      const gateCfg = parsed?.config || getGatePosterConfig(gateCode);
      const token = String(parsed?.token || body.token || '');
      const qrAllottedEmail = parsed?.allottedEmail || (body.allottedEmail ? normalizeLoginEmail(body.allottedEmail) : null);
      const loggedInEmail = normalizeLoginEmail(auth.currentUser?.email);

      if (!gateCfg) {
        return respond(config, {
          allowed: false,
          decision: 'INVALID',
          barrier: 'Gate LOCKED — Invalid QR',
          message: 'Invalid QR code — unrecognized gate poster.',
        }, 403);
      }

      // STRICT RESIDENT-LOGIN QR ALLOTMENT CHECK (individual + bulk all-flats grant)
      const [allotments, bulkAllotments, residents] = await Promise.all([
        readGateAllotments(),
        readGateBulkAllotments(),
        listRecords('residents'),
      ]);
      const bulkAllotment = bulkAllotments.find((b) => b.gateCode === gateCfg.code) || null;
      const residentFlatNumber = findResidentFlatByEmail(residents, loggedInEmail);
      const allotCheck = verifyGateQrAllotment({
        gateCode: gateCfg.code,
        loggedInEmail,
        qrAllottedEmail,
        qrToken: token || null,
        allotments,
        bulkAllotment,
        residentFlatNumber,
      });
      if (!allotCheck.valid) {
        const msg = allotCheck.reason || `Invalid QR code — not allotted to your login (${loggedInEmail}).`;
        await createRecord('gateEvents', {
          gateName: gateCfg.name,
          action: 'denied',
          actorName: getActorName(),
          summary: `Invalid QR blocked at ${gateCfg.name} for login ${loggedInEmail || 'unknown'} (${msg})`,
        });
        return respond(
          config,
          {
            allowed: false,
            decision: 'INVALID',
            barrier: 'Gate LOCKED — Invalid QR',
            message: msg,
          },
          403
        );
      }

      const [vehicles, slots, sessions, blacklist] = await Promise.all([
        listRecords('vehicles'),
        listRecords('parkingSlots'),
        listRecords('parkingSessions'),
        listRecords('blacklist'),
      ]);

      const requestedVehicleId = body.vehicleId ? Number(body.vehicleId) : null;
      const plateNorm = normalizePlate(body.plate);
      const matched = requestedVehicleId
        ? vehicles.find((v) => Number(v.id) === requestedVehicleId)
        : plateNorm
        ? vehicles.find((v) => normalizePlate(v.registrationNumber) === plateNorm)
        : null;

      if (!matched) {
        const label = body.plate || 'Unknown Vehicle';
        await createRecord('gateEvents', {
          gateName: gateCfg.name,
          action: 'denied',
          actorName: getActorName(),
          summary: `Gate Poster QR denied for ${label} at ${gateCfg.name} (vehicle not registered)`,
        });
        return respond(
          config,
          {
            allowed: false,
            decision: 'DENIED',
            barrier: 'Barrier LOCKED',
            message: `Vehicle ${label} is not registered in this society.`,
          },
          403
        );
      }

      const vPlateNorm = normalizePlate(matched.registrationNumber);
      const isBlacklisted = blacklist.some((b) => {
        const blPlate = normalizePlate(b.vehiclePlate || b.plate);
        return blPlate && blPlate === vPlateNorm;
      });
      if (isBlacklisted) {
        await createRecord('gateEvents', {
          gateName: gateCfg.name,
          action: 'denied',
          actorName: getActorName(),
          summary: `Gate Poster QR blocked blacklisted vehicle ${matched.registrationNumber} at ${gateCfg.name}`,
        });
        return respond(
          config,
          {
            allowed: false,
            decision: 'DENIED',
            barrier: 'Barrier LOCKED',
            message: `Vehicle ${matched.registrationNumber} is blocked by security.`,
          },
          403
        );
      }

      const activeSession = sessions.find(
        (s) => s.status !== 'closed' && normalizePlate(s.vehiclePlate) === vPlateNorm
      );
      const effectiveDir = decideGatePosterAction(
        parsed?.direction || (body.direction as 'auto' | 'entry' | 'exit') || gateCfg.direction,
        Boolean(activeSession)
      );
      const isExit = effectiveDir === 'exit';

      const matchedSlot =
        slots.find((s) => activeSession && Number(s.id) === Number(activeSession.slotId)) ||
        slots.find(
          (s) =>
            s.flatNumber &&
            matched.flatNumber &&
            String(s.flatNumber).toUpperCase() === String(matched.flatNumber).toUpperCase() &&
            ((matched.vehicleType === 'ev' && s.slotType === 'ev_bay') ||
              (matched.vehicleType === 'two_wheeler' && s.slotType === 'two_wheeler') ||
              s.slotType === 'covered_car')
        ) ||
        slots.find(
          (s) =>
            s.flatNumber &&
            matched.flatNumber &&
            String(s.flatNumber).toUpperCase() === String(matched.flatNumber).toUpperCase()
        ) ||
        slots.find((s) => s.status === 'available' && s.zone === 'A');

      let durationMinutes: number | undefined;
      if (isExit && activeSession) {
        durationMinutes = Math.max(
          1,
          Math.round((Date.now() - new Date(activeSession.entryTime || Date.now()).getTime()) / 60000)
        );
        await updateRecord('parkingSessions', activeSession.id, {
          status: 'closed',
          exitTime: new Date().toISOString(),
          feeAmount: '0.00',
          paymentStatus: 'free',
        });
        if (matchedSlot) {
          await updateRecord('parkingSlots', matchedSlot.id, { status: 'available' });
        }
      } else if (!isExit && !activeSession && matchedSlot) {
        await createRecord('parkingSessions', {
          slotId: matchedSlot.id,
          slotCode: matchedSlot.slotCode,
          vehiclePlate: matched.registrationNumber,
          vehicleType: matched.vehicleType || 'car',
          ticketCode: `PK-${randomCode(4)}`,
          entryTime: new Date().toISOString(),
          exitTime: null,
          feeAmount: '0.00',
          paymentStatus: 'free',
          status: 'active',
          notes: `Gate Poster QR entry (${gateCfg.name}) · ${loggedInEmail}`,
        });
        await updateRecord('parkingSlots', matchedSlot.id, { status: 'occupied' });
      }

      const floorCode = matchedSlot ? normalizeFloorCode(matchedSlot as any) : null;
      const summary = `Gate Poster QR ${isExit ? 'exit' : 'entry'} opened for ${matched.registrationNumber} (Flat ${matched.flatNumber || '—'}, login ${loggedInEmail}) at ${gateCfg.name}`;
      const ev = await createRecord('gateEvents', {
        gateName: gateCfg.name,
        action: 'opened',
        actorName: getActorName(),
        summary,
      });

      return respond(config, {
        allowed: true,
        decision: isExit ? 'EXIT_ALLOWED' : 'ENTRY_ALLOWED',
        action: isExit ? 'exit' : 'entry',
        barrier: `${gateCfg.name} OPENED`,
        gate: gateCfg,
        allotment: allotCheck.allotment,
        vehicle: {
          id: matched.id,
          flatNumber: matched.flatNumber || '—',
          vehicleType: matched.vehicleType || 'car',
          registrationNumber: matched.registrationNumber,
          makeModel: matched.makeModel || 'Registered Vehicle',
        },
        slot: matchedSlot
          ? {
              slotCode: String(matchedSlot.slotCode),
              floor: floorCode,
              zone: String(matchedSlot.zone || 'A'),
              label: String(matchedSlot.label || ''),
            }
          : null,
        durationMinutes,
        message: isExit
          ? `Safe travels! ${gateCfg.name} is open for ${matched.registrationNumber}.`
          : `Welcome home! ${gateCfg.name} is open for ${matched.registrationNumber}.`,
        event: ev,
      });
    }

    if (path === '/gate/blacklist') {
      if (method === 'GET') return respond(config, { entries: await listRecords('blacklist') });
      if (method === 'POST') {
        const entry = await createRecord('blacklist', body);
        return respond(config, { entry }, 201);
      }
    }
    const blDelMatch = path.match(/^\/gate\/blacklist\/(\d+)$/);
    if (blDelMatch && method === 'DELETE') {
      await deleteRecord('blacklist', Number(blDelMatch[1]));
      return respond(config, { deleted: true });
    }

    // ==================== BILLING & ACCOUNTING ====================
    if (path === '/billing/invoices' && method === 'GET') {
      const [invoices, units] = await Promise.all([listRecords('invoices'), listRecords('units')]);
      const uMap = new Map(units.map((u) => [u.id, u.flatNumber]));
      return respond(config, {
        invoices: invoices.map((i) => ({ ...i, flatNumber: i.flatNumber || uMap.get(i.unitId) || '—' })),
      });
    }

    if (path === '/billing/invoices/generate' && method === 'POST') {
      const units = await listRecords('units');
      const month = Number(body.billingMonth || new Date().getMonth() + 1);
      const year = Number(body.billingYear || new Date().getFullYear());
      const base = Number(body.baseAmount || 2500);
      const water = Number(body.waterCharge || 400);
      const sinking = Number(body.sinkingFund || 500);
      let count = 0;
      for (const u of units) {
        const park = Number(u.monthlyParkingFee || 300);
        const area = Math.round(Number(u.areaSqft || 1200) * 0.5);
        const total = base + area + water + park + sinking;
        await createRecord('invoices', {
          invoiceNumber: `INV-${year}-${String(month).padStart(2, '0')}-${String(u.id).padStart(3, '0')}-${randomCode(2)}`,
          unitId: u.id,
          flatNumber: u.flatNumber,
          billingMonth: month,
          billingYear: year,
          baseAmount: base.toFixed(2),
          areaCharge: area.toFixed(2),
          waterCharge: water.toFixed(2),
          parkingCharge: park.toFixed(2),
          sinkingFund: sinking.toFixed(2),
          latePenalty: '0.00',
          totalAmount: total.toFixed(2),
          dueDate: new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0],
          status: 'pending',
        });
        count++;
      }
      return respond(config, { generatedCount: count, message: `Generated ${count} invoices.` }, 201);
    }

    if (path === '/billing/payments') {
      if (method === 'GET') return respond(config, { payments: await listRecords('payments') });
      if (method === 'POST') {
        const inv = await getRecord('invoices', Number(body.invoiceId));
        if (!inv) return respond(config, { error: 'Invoice not found' }, 404);
        const amt = Number(body.amount || inv.totalAmount || 0);
        const payment = await createRecord('payments', {
          receiptNumber: `RCP-${new Date().getFullYear()}-${randomCode(4)}`,
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          unitId: inv.unitId,
          flatNumber: inv.flatNumber,
          amount: amt.toFixed(2),
          method: body.method || 'upi',
          transactionRef: body.transactionRef || `TXN-${randomCode(6)}`,
          paidAt: new Date().toISOString(),
          notes: body.notes || '',
        });
        await updateRecord('invoices', inv.id, { status: 'paid' });
        return respond(config, { payment }, 201);
      }
    }

    if (path === '/billing/expenses') {
      if (method === 'GET') return respond(config, { expenses: await listRecords('expenses') });
      if (method === 'POST') {
        const exp = await createRecord('expenses', {
          voucherNumber: `EXP-${new Date().getFullYear()}-${randomCode(3)}`,
          category: body.category || 'other',
          vendorName: body.vendorName || 'Vendor',
          description: body.description || '',
          amount: Number(body.amount || 0).toFixed(2),
          expenseDate: body.expenseDate || new Date().toISOString().split('T')[0],
          status: body.status || 'paid',
        });
        return respond(config, { expense: exp }, 201);
      }
    }

    if (path === '/billing/summary' && method === 'GET') {
      const [payments, expenses, invoices] = await Promise.all([
        listRecords('payments'),
        listRecords('expenses'),
        listRecords('invoices'),
      ]);
      const collected = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const spent = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      const pending = invoices
        .filter((i) => i.status !== 'paid')
        .reduce((s, i) => s + Number(i.totalAmount || 0), 0);
      return respond(config, {
        totalIncome: collected,
        totalCollected: collected,
        totalExpenses: spent,
        netBalance: collected - spent,
        pendingDues: pending,
      });
    }

    // ==================== RAZORPAY ====================
    if (path === '/razorpay/config' && method === 'GET') {
      return respond(config, {
        isEnabled: true,
        configured: false,
        mode: 'demo',
        source: 'demo',
        keyId: 'rzp_test_demo_societymitra',
        currency: 'INR',
        companyName: DEFAULT_SOCIETY_NAME,
        themeColor: '#059669',
      });
    }

    if (path === '/razorpay/settings') {
      if (method === 'GET') {
        const list = await listRecords('paymentSettings');
        const row = list.find((r) => r.provider === 'razorpay') || {};
        return respond(config, { settings: { isEnabled: true, mode: 'test', displayName: DEFAULT_SOCIETY_NAME, currency: 'INR', themeColor: '#059669', ...row } });
      }
      if (method === 'PUT') {
        const saved = await createRecord('paymentSettings', { ...body, provider: 'razorpay' }, 1);
        return respond(config, { settings: saved, message: 'Payment settings saved to Firestore.' });
      }
    }

    if (path === '/razorpay/create-order' && method === 'POST') {
      return respond(config, {
        mode: 'demo',
        keyId: 'rzp_test_demo_societymitra',
        orderId: `order_demo_${randomCode(8)}`,
        amount: Math.round(Number(body.amountInRupees || body.amount || 100) * 100),
        currency: 'INR',
        displayName: DEFAULT_SOCIETY_NAME,
        themeColor: '#059669',
      });
    }

    if (path === '/razorpay/verify' && method === 'POST') {
      const invId = Number(body.invoiceId);
      if (invId) {
        const inv = await getRecord('invoices', invId);
        if (inv) {
          await updateRecord('invoices', invId, { status: 'paid' });
          const payment = await createRecord('payments', {
            receiptNumber: `RCP-${new Date().getFullYear()}-${randomCode(4)}`,
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            unitId: inv.unitId,
            flatNumber: inv.flatNumber,
            amount: inv.totalAmount,
            method: 'upi',
            transactionRef: body.razorpay_payment_id || `pay_demo_${randomCode(6)}`,
            paidAt: new Date().toISOString(),
          });
          return respond(config, { verified: true, payment });
        }
      }
      return respond(config, { verified: true });
    }

    if (path === '/razorpay/transactions' && method === 'GET') {
      return respond(config, { transactions: await listRecords('payments') });
    }

    // ==================== HELPDESK ====================
    if (path === '/helpdesk/tickets') {
      if (method === 'GET') return respond(config, { tickets: await listRecords('tickets') });
      if (method === 'POST') {
        const ticket = await createRecord('tickets', {
          ticketNumber: `TKT-${randomCode(3)}`,
          unitId: Number(body.unitId || 2),
          flatNumber: body.flatNumber || 'A-102',
          category: body.category || 'other',
          priority: body.priority || 'medium',
          title: body.title || 'Maintenance issue',
          description: body.description || '',
          status: 'open',
          assignedTo: null,
          comments: [],
        });
        return respond(config, { ticket }, 201);
      }
    }

    const tktCommentMatch = path.match(/^\/helpdesk\/tickets\/(\d+)\/comments$/);
    if (tktCommentMatch && method === 'POST') {
      const id = Number(tktCommentMatch[1]);
      const t = await getRecord('tickets', id);
      if (!t) return respond(config, { error: 'Ticket not found' }, 404);
      const nextComments = [
        ...(Array.isArray(t.comments) ? t.comments : []),
        {
          id: Date.now(),
          authorName: getActorName(),
          comment: body.comment || '',
          createdAt: new Date().toISOString(),
        },
      ];
      return respond(config, { ticket: await updateRecord('tickets', id, { comments: nextComments }) });
    }

    const tktMatch = path.match(/^\/helpdesk\/tickets\/(\d+)$/);
    if (tktMatch) {
      const id = Number(tktMatch[1]);
      if (method === 'GET') {
        const ticket = await getRecord('tickets', id);
        return respond(config, { ticket, comments: ticket?.comments || [] });
      }
      if (method === 'PATCH') {
        return respond(config, { ticket: await updateRecord('tickets', id, body) });
      }
    }

    // ==================== AMENITIES ====================
    if (path === '/amenities' && method === 'GET') {
      return respond(config, { amenities: await listRecords('amenities') });
    }
    if (path === '/amenities/bookings') {
      if (method === 'GET') return respond(config, { bookings: await listRecords('amenityBookings') });
      if (method === 'POST') {
        const am = await getRecord('amenities', Number(body.amenityId));
        const bk = await createRecord('amenityBookings', {
          amenityId: Number(body.amenityId),
          amenityName: am?.name || 'Amenity',
          unitId: Number(body.unitId || 2),
          flatNumber: body.flatNumber || 'A-102',
          bookingDate: body.bookingDate,
          startTime: body.startTime,
          endTime: body.endTime,
          slotType: body.slotType || 'hourly',
          amount: String(body.amount || am?.hourlyRate || '0.00'),
          status: 'confirmed',
          purpose: body.purpose || '',
        });
        return respond(config, { booking: bk }, 201);
      }
    }
    const bkCancelMatch = path.match(/^\/amenities\/bookings\/(\d+)\/cancel$/);
    if (bkCancelMatch && method === 'PATCH') {
      return respond(config, {
        booking: await updateRecord('amenityBookings', Number(bkCancelMatch[1]), { status: 'cancelled' }),
      });
    }

    // ==================== COMMUNITY ====================
    if (path === '/community/notices') {
      if (method === 'GET') {
        const notices = await listRecords('notices');
        return respond(config, {
          notices: [...notices].sort(
            (a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.id - a.id
          ),
        });
      }
      if (method === 'POST') {
        const n = await createRecord('notices', {
          title: body.title,
          body: body.body,
          category: body.category || 'general',
          priority: body.priority || 'normal',
          isPinned: Boolean(body.isPinned),
          attachmentUrl: null,
          createdByName: getActorName(),
        });
        return respond(config, { notice: n }, 201);
      }
    }
    const noticeDelMatch = path.match(/^\/community\/notices\/(\d+)$/);
    if (noticeDelMatch && method === 'DELETE') {
      await deleteRecord('notices', Number(noticeDelMatch[1]));
      return respond(config, { deleted: true });
    }

    if (path === '/community/posts') {
      if (method === 'GET') return respond(config, { posts: await listRecords('communityPosts') });
      if (method === 'POST') {
        const p = await createRecord('communityPosts', {
          unitId: 2,
          flatNumber: 'A-102',
          authorName: getActorName(),
          postType: body.postType || 'discussion',
          title: body.title,
          content: body.content,
          likesCount: 0,
        });
        return respond(config, { post: p }, 201);
      }
    }
    const postLikeMatch = path.match(/^\/community\/posts\/(\d+)\/like$/);
    if (postLikeMatch && method === 'POST') {
      const p = await getRecord('communityPosts', Number(postLikeMatch[1]));
      if (p) {
        return respond(config, {
          post: await updateRecord('communityPosts', p.id, { likesCount: Number(p.likesCount || 0) + 1 }),
        });
      }
      return respond(config, { ok: false }, 404);
    }

    if (path === '/community/polls') {
      if (method === 'GET') {
        const polls = await listRecords('polls');
        const myUid = auth.currentUser?.uid;
        return respond(config, {
          polls: polls.map((p) => {
            const votes = Array.isArray(p.votes) ? p.votes : [];
            const rawOptions = Array.isArray(p.optionsJson)
              ? p.optionsJson
              : Array.isArray(p.options)
              ? p.options
              : [];
            const totalVotes = votes.length;
            const formattedOptions = rawOptions.map((opt: unknown, idx: number) => {
              const label =
                typeof opt === 'string'
                  ? opt
                  : opt && typeof opt === 'object' && 'label' in opt
                  ? String((opt as { label?: unknown }).label || '')
                  : String(opt ?? '');
              const count = votes.filter((v: any) => Number(v.optionIndex) === idx).length;
              const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              return { index: idx, label, votes: count, percentage };
            });
            const counts = formattedOptions.map((o) => o.votes);
            const myVoteEntry = myUid ? votes.find((v: any) => v.userId === myUid) : undefined;
            const myVote = myVoteEntry !== undefined ? Number(myVoteEntry.optionIndex) : null;
            return {
              ...p,
              options: formattedOptions,
              voteCounts: counts,
              totalVotes,
              myVote,
              myVoteOption: myVote,
            };
          }),
        });
      }
      if (method === 'POST') {
        const poll = await createRecord('polls', {
          question: body.question,
          description: body.description || '',
          optionsJson: Array.isArray(body.options) ? body.options : [],
          votes: [],
          isActive: true,
        });
        return respond(config, { poll }, 201);
      }
    }
    const pollVoteMatch = path.match(/^\/community\/polls\/(\d+)\/vote$/);
    if (pollVoteMatch && method === 'POST') {
      const p = await getRecord('polls', Number(pollVoteMatch[1]));
      if (!p) return respond(config, { error: 'Poll not found' }, 404);
      const myUid = auth.currentUser.uid;
      const votes = (Array.isArray(p.votes) ? p.votes : []).filter((v: any) => v.userId !== myUid);
      votes.push({ userId: myUid, optionIndex: Number(body.optionIndex || 0) });
      return respond(config, { poll: await updateRecord('polls', p.id, { votes }) });
    }

    // ==================== DOCUMENTS, MEETINGS, AUDIT ====================
    if (path === '/documents') {
      if (method === 'GET') {
        const docs = await listRecords('documents');
        const reqRole = params.get('role') || 'admin';
        const reqEmail = auth.currentUser?.email || null;
        return respond(config, {
          documents: docs
            .filter((d) => {
              const cat = String(d.category || '');
              if (cat.startsWith('gate_qr_allotment') || cat.startsWith('sm_ext_')) return false;
              return canAccessDocument(d.visibility, reqRole, d.ownerEmail, reqEmail);
            })
            .sort((a, b) => Number(b.id) - Number(a.id)),
        });
      }
      if (method === 'POST') {
        const safeUrl = isSafeDocumentUrl(body.fileUrl) ? String(body.fileUrl).trim() : '#document-preview';
        const d = await createRecord('documents', {
          title: String(body.title || '').trim() || 'Untitled Document',
          category: String(body.category || 'rwa'),
          description: String(body.description || '').trim(),
          fileName: String(body.fileName || body.fileNameName || 'document.pdf'),
          fileSizeBytes: Number(body.fileSizeBytes || 0),
          fileUrl: safeUrl,
          visibility: String(body.visibility || 'all'),
          ownerEmail: body.ownerEmail ? String(body.ownerEmail).trim().toLowerCase() : null,
          uploadedByName: getActorName(),
        });
        await logAudit('DOCUMENT_UPLOAD', 'document', d.id, `Uploaded "${d.title}" (${d.category}, ${d.visibility})`);
        return respond(config, { document: d }, 201);
      }
    }
    const docDelMatch = path.match(/^\/documents\/(\d+)$/);
    if (docDelMatch && method === 'DELETE') {
      const docId = Number(docDelMatch[1]);
      await deleteRecord('documents', docId);
      await logAudit('DOCUMENT_DELETE', 'document', docId, `Deleted document #${docId}`);
      return respond(config, { deleted: true });
    }

    if (path === '/meetings') {
      if (method === 'GET') {
        const list = await listRecords('meetings');
        return respond(config, {
          meetings: [...list].sort((a, b) => String(b.meetingDate || '').localeCompare(String(a.meetingDate || ''))),
        });
      }
      if (method === 'POST') {
        const m = await createRecord('meetings', {
          ...body,
          status: body.status || 'scheduled',
          resolutionStatus: body.resolutionStatus || 'pending',
          attendeesCount: Number(body.attendeesCount || 0),
        });
        await logAudit('MEETING_SCHEDULED', 'meeting', m.id, `Scheduled ${String(m.meetingType || 'meeting').toUpperCase()}: "${m.title}"`);
        return respond(config, { meeting: m }, 201);
      }
    }
    const mtgMatch = path.match(/^\/meetings\/(\d+)$/);
    if (mtgMatch) {
      const mtgId = Number(mtgMatch[1]);
      if (method === 'PATCH') {
        const m = await updateRecord('meetings', mtgId, body);
        await logAudit('MEETING_UPDATED', 'meeting', mtgId, `Updated meeting #${mtgId} (${body.status || 'details'}${body.resolutionStatus ? `, resolution: ${body.resolutionStatus}` : ''})`);
        return respond(config, { meeting: m });
      }
      if (method === 'DELETE') {
        await deleteRecord('meetings', mtgId);
        await logAudit('MEETING_DELETED', 'meeting', mtgId, `Deleted meeting #${mtgId}`);
        return respond(config, { deleted: true });
      }
    }

    if (path === '/audit-logs' && method === 'GET') {
      const logs = await listRecords('auditLogs');
      return respond(config, {
        logs: [...logs]
          .sort((a, b) => Number(b.id) - Number(a.id))
          .map((l) => redactSensitiveFields(l)),
      });
    }

    // ==================== VENDORS & AP ====================
    if (path === '/vendors/summary' && method === 'GET') {
      const [vendors, bills, payments] = await Promise.all([
        listRecords('vendors'),
        listRecords('vendorBills'),
        listRecords('vendorPayments'),
      ]);
      const payable = bills
        .filter((b) => b.status !== 'paid' && b.status !== 'cancelled')
        .reduce((s, b) => s + (Number(b.totalAmount || 0) - Number(b.paidAmount || 0)), 0);
      return respond(config, {
        totalVendors: vendors.length,
        activeVendors: vendors.filter((v) => v.status === 'active').length,
        totalBills: bills.length,
        pendingPayable: payable,
        totalPaid: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
      });
    }

    if (path === '/vendors') {
      if (method === 'GET') return respond(config, { vendors: await listRecords('vendors') });
      if (method === 'POST') {
        return respond(config, { vendor: await createRecord('vendors', { ...body, status: 'active' }) }, 201);
      }
    }
    const venMatch = path.match(/^\/vendors\/(\d+)$/);
    if (venMatch) {
      if (method === 'PATCH') return respond(config, { vendor: await updateRecord('vendors', Number(venMatch[1]), body) });
      if (method === 'DELETE') {
        await deleteRecord('vendors', Number(venMatch[1]));
        return respond(config, { deleted: true });
      }
    }

    if (path === '/vendors/bills') {
      if (method === 'GET') return respond(config, { bills: await listRecords('vendorBills') });
      if (method === 'POST') {
        const bill = await createRecord('vendorBills', {
          ...body,
          billNumber: body.billNumber || `VB-${new Date().getFullYear()}-${randomCode(4)}`,
          status: 'pending',
          paidAmount: '0.00',
        });
        return respond(config, { bill }, 201);
      }
    }
    const vbApprove = path.match(/^\/vendors\/bills\/(\d+)\/approve$/);
    if (vbApprove && method === 'PATCH') {
      return respond(config, { bill: await updateRecord('vendorBills', Number(vbApprove[1]), { status: 'approved' }) });
    }
    const vbCancel = path.match(/^\/vendors\/bills\/(\d+)\/cancel$/);
    if (vbCancel && method === 'PATCH') {
      return respond(config, { bill: await updateRecord('vendorBills', Number(vbCancel[1]), { status: 'cancelled' }) });
    }
    const vbPay = path.match(/^\/vendors\/bills\/(\d+)\/pay$/);
    if (vbPay && method === 'POST') {
      const bill = await getRecord('vendorBills', Number(vbPay[1]));
      if (!bill) return respond(config, { error: 'Bill not found' }, 404);
      const amt = Number(body.amount || bill.totalAmount || 0);
      await updateRecord('vendorBills', bill.id, { status: 'paid', paidAmount: amt.toFixed(2) });
      const pay = await createRecord('vendorPayments', {
        billId: bill.id,
        vendorId: bill.vendorId,
        voucherNumber: `VP-${randomCode(4)}`,
        amount: amt.toFixed(2),
        paymentMethod: body.paymentMethod || 'neft',
        paymentDate: new Date().toISOString().split('T')[0],
      });
      return respond(config, { payment: pay }, 201);
    }
    if (path === '/vendors/payments' && method === 'GET') {
      return respond(config, { payments: await listRecords('vendorPayments') });
    }

    // ==================== ACCOUNTING ====================
    if (path === '/accounting/coa' && method === 'GET') {
      return respond(config, { accounts: await listRecords('chartOfAccounts') });
    }
    if (path === '/accounting/journals') {
      if (method === 'GET') return respond(config, { journals: await listRecords('journalEntries') });
      if (method === 'POST') {
        const j = await createRecord('journalEntries', {
          ...body,
          entryNumber: `JV-${new Date().getFullYear()}-${randomCode(4)}`,
        });
        return respond(config, { journal: j }, 201);
      }
    }
    if (path === '/accounting/trial-balance' && method === 'GET') {
      const [accounts, payments, invoices, expenses, journals] = await Promise.all([
        listRecords('chartOfAccounts'),
        listRecords('payments'),
        listRecords('invoices'),
        listRecords('expenses'),
        listRecords('journalEntries'),
      ]);
      const collected = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const spent = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
      const receivable = invoices
        .filter((i) => i.status !== 'paid')
        .reduce((s, i) => s + Number(i.totalAmount || 0), 0);

      const jvDebit = new Map<number, number>();
      const jvCredit = new Map<number, number>();
      for (const jv of journals) {
        const lines = Array.isArray(jv.lines) ? jv.lines : [];
        for (const l of lines) {
          const id = Number(l.accountId || 0);
          jvDebit.set(id, (jvDebit.get(id) || 0) + Number(l.debit || 0));
          jvCredit.set(id, (jvCredit.get(id) || 0) + Number(l.credit || 0));
        }
      }

      const rows = [...accounts]
        .sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')))
        .map((a) => {
          let debit = jvDebit.get(a.id) || 0;
          let credit = jvCredit.get(a.id) || 0;
          if (a.code === '1001') {
            debit += Math.max(0, collected - spent);
            credit += Math.max(0, spent - collected);
          } else if (a.code === '1101') {
            debit += receivable;
          } else if (a.code === '2001') {
            credit += receivable;
          } else if (a.code === '4001') {
            credit += collected;
          } else if (a.code === '5001') {
            debit += spent;
          }
          return { ...a, debit, credit };
        });

      const grandDebit = rows.reduce((s, r) => s + r.debit, 0);
      const grandCredit = rows.reduce((s, r) => s + r.credit, 0);
      return respond(config, {
        rows,
        grandDebit,
        grandCredit,
        totalDebit: grandDebit,
        totalCredit: grandCredit,
        balanced: Math.abs(grandDebit - grandCredit) < 0.01,
      });
    }

    // ==================== SUPER ADMIN ====================
    if (path === '/super-admin/overview' && method === 'GET') {
      const [tenants, plans, payments, emailLogs] = await Promise.all([
        listRecords('saasTenants'),
        listRecords('saasPlans'),
        listRecords('saasPayments'),
        listRecords('emailLogs'),
      ]);
      const sortedTenants = [...tenants].sort((a, b) => a.id - b.id);
      const sortedPlans = [...plans].sort((a, b) => Number(a.monthlyPrice || 0) - Number(b.monthlyPrice || 0));
      const mrr = sortedTenants
        .filter((t) => t.status === 'active')
        .reduce((s, t) => s + Number(t.monthlyPrice || 0), 0);
      const totalSaasCollected = payments
        .filter((p) => p.status === 'paid')
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      const totalSaasPending = payments
        .filter((p) => p.status !== 'paid')
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      return respond(config, {
        kpis: {
          totalSocieties: sortedTenants.length,
          activeSocieties: sortedTenants.filter((t) => t.status === 'active').length,
          trialSocieties: sortedTenants.filter((t) => t.status === 'trial').length,
          suspendedSocieties: sortedTenants.filter((t) => t.status === 'suspended').length,
          totalManagedFlats: sortedTenants.reduce((s, t) => s + Number(t.currentFlats || 0), 0),
          mrr,
          arr: mrr * 12,
          totalSaasCollected,
          totalSaasPending,
        },
        plans: sortedPlans,
        planDistribution: sortedPlans.map((p) => ({
          ...p,
          tenantCount: sortedTenants.filter((t) => t.planId === p.id).length,
        })),
        tenants: sortedTenants.map((t) => {
          const p = sortedPlans.find((pl) => pl.id === t.planId);
          return {
            ...t,
            planName: t.planName || p?.name || 'Enterprise Township',
            planCode: t.planCode || p?.code || 'enterprise',
          };
        }),
        payments: [...payments].sort((a, b) => b.id - a.id),
        emailLogs,
      });
    }
    if (path === '/super-admin/tenants') {
      if (method === 'POST') return respond(config, { tenant: await createRecord('saasTenants', body) }, 201);
    }
    const saTenant = path.match(/^\/super-admin\/tenants\/(\d+)$/);
    if (saTenant) {
      if (method === 'PATCH') return respond(config, { tenant: await updateRecord('saasTenants', Number(saTenant[1]), body) });
      if (method === 'DELETE') {
        await deleteRecord('saasTenants', Number(saTenant[1]));
        return respond(config, { deleted: true });
      }
    }
    if (path === '/super-admin/plans' && method === 'POST') {
      return respond(config, { plan: await createRecord('saasPlans', body) }, 201);
    }
    const saPlan = path.match(/^\/super-admin\/plans\/(\d+)$/);
    if (saPlan) {
      if (method === 'PUT') return respond(config, { plan: await updateRecord('saasPlans', Number(saPlan[1]), body) });
      if (method === 'DELETE') {
        await deleteRecord('saasPlans', Number(saPlan[1]));
        return respond(config, { deleted: true });
      }
    }
    if (path === '/super-admin/payments') {
      if (method === 'GET') return respond(config, { payments: await listRecords('saasPayments') });
      if (method === 'POST') return respond(config, { payment: await createRecord('saasPayments', body) }, 201);
    }
    if (path === '/super-admin/emails' && method === 'GET') {
      return respond(config, { emails: await listRecords('emailLogs') });
    }
    if (path === '/super-admin/razorpay/settings') {
      if (method === 'GET') return respond(config, { settings: { isEnabled: true, mode: 'test', displayName: 'SocietyMitra Platform', currency: 'INR', themeColor: '#4f46e5' } });
      if (method === 'PUT') return respond(config, { settings: body, message: 'Platform gateway settings updated.' });
    }
    if (path === '/saas-billing/overview' && method === 'GET') {
      const [tenants, plans, payments] = await Promise.all([
        listRecords('saasTenants'),
        listRecords('saasPlans'),
        listRecords('saasPayments'),
      ]);
      const sortedPlans = [...plans]
        .filter((p) => p.isActive !== false)
        .sort((a, b) => Number(a.monthlyPrice || 0) - Number(b.monthlyPrice || 0));
      const tenant = tenants[0] || null;
      const currentPlan = tenant
        ? sortedPlans.find((p) => Number(p.id) === Number(tenant.planId)) || sortedPlans[0] || null
        : sortedPlans[0] || null;
      const paymentHistory = [...payments]
        .sort((a, b) => Number(b.id) - Number(a.id))
        .map((p) => ({
          ...p,
          planName: p.planName || currentPlan?.name || 'Standard',
          billingPeriod: p.billingPeriod || '1 Month',
          method: p.method || 'upi',
          status: p.status || 'paid',
          paidAt: p.paidAt || p.createdAt || new Date().toISOString(),
        }));
      return respond(config, {
        gateway: {
          isEnabled: true,
          mode: 'demo' as const,
          companyName: 'Society Mitra Platform',
          themeColor: '#0f2747',
        },
        tenant,
        currentPlan,
        plans: sortedPlans,
        paymentHistory,
      });
    }
    if (path === '/saas-billing/create-order' && method === 'POST') {
      const [tenants, plans] = await Promise.all([
        listRecords('saasTenants'),
        listRecords('saasPlans'),
      ]);
      const tenant = tenants.find((t) => Number(t.id) === Number(body.tenantId)) || tenants[0];
      const plan = plans.find((p) => Number(p.id) === Number(body.planId));
      if (!tenant || !plan) return respond(config, { error: 'Tenant or plan not found' }, 404);
      const billingMonths = Math.max(1, Number(body.billingMonths || 1));
      const gst = calculateSubscriptionGst(Number(plan.monthlyPrice || 0), billingMonths);
      return respond(config, {
        order: {
          mode: 'demo' as const,
          keyId: 'sandbox_key',
          orderId: `ORD-SM-${Date.now()}`,
          amount: Math.round(gst.grandTotal * 100),
          currency: 'INR',
          displayName: 'Society Mitra SaaS',
          themeColor: '#0f2747',
        },
        tenant: { id: tenant.id, name: tenant.name },
        plan: {
          id: plan.id,
          name: plan.name,
          amountRupees: gst.grandTotal,
          billingMonths,
          gst,
        },
        prefill: {
          name: tenant.contactName || getActorName(),
          email: tenant.contactEmail || auth.currentUser?.email || '',
          contact: tenant.contactPhone || '',
        },
        demoPaymentId: `PAY-SM-${randomCode(6)}`,
        demoSignature: `VER-${randomCode(8)}`,
      });
    }
    if (path === '/saas-billing/verify' && method === 'POST') {
      const [tenants, plans] = await Promise.all([
        listRecords('saasTenants'),
        listRecords('saasPlans'),
      ]);
      const tenant = tenants.find((t) => Number(t.id) === Number(body.tenantId)) || tenants[0];
      const plan = plans.find((p) => Number(p.id) === Number(body.planId));
      if (!tenant || !plan) return respond(config, { error: 'Tenant or plan not found' }, 404);
      const billingMonths = Math.max(1, Number(body.billingMonths || 1));
      const gst = calculateSubscriptionGst(Number(plan.monthlyPrice || 0), billingMonths);
      const nextRenewal = new Date(Date.now() + billingMonths * 30 * 86400000).toISOString().split('T')[0];
      await updateRecord('saasTenants', tenant.id, {
        planId: plan.id,
        planName: plan.name,
        planCode: plan.code,
        flatsLimit: Number(plan.maxFlats || tenant.flatsLimit || 200),
        monthlyPrice: String(plan.monthlyPrice || 0),
        status: 'active',
        renewalDate: nextRenewal,
      });
      const receiptNumber = `GST-SM-${new Date().getFullYear()}-${randomCode(4)}`;
      const payment = await createRecord('saasPayments', {
        receiptNumber,
        tenantId: tenant.id,
        tenantName: tenant.name,
        planName: plan.name,
        billingPeriod: `${billingMonths} ${billingMonths === 1 ? 'Month' : 'Months'}`,
        subtotal: gst.subtotal.toFixed(2),
        discount: gst.discount.toFixed(2),
        taxableValue: gst.taxableValue.toFixed(2),
        cgst: gst.cgst.toFixed(2),
        sgst: gst.sgst.toFixed(2),
        amount: gst.grandTotal.toFixed(2),
        method: String(body.method || 'upi'),
        transactionRef: body.razorpay_payment_id || `TXN-${randomCode(6)}`,
        status: 'paid',
        paidAt: new Date().toISOString(),
      });
      await logAudit('SAAS_SUBSCRIPTION_PAID', 'saas_payment', payment.id, `${tenant.name} renewed ${plan.name} (${billingMonths}m) — ₹${gst.grandTotal.toFixed(2)} incl. 18% GST`);
      return respond(config, { payment, renewalDate: nextRenewal });
    }
    if (path === '/saas-billing/start-trial' && method === 'POST') {
      const tenants = await listRecords('saasTenants');
      const tenant = tenants[0];
      if (!tenant) return respond(config, { error: 'No society tenant found.' }, 404);
      const trialEnd = new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];
      await updateRecord('saasTenants', tenant.id, { status: 'trial', renewalDate: trialEnd });
      await logAudit('SAAS_TRIAL_STARTED', 'saas_tenant', tenant.id, `14-day free trial activated until ${trialEnd}`);
      return respond(config, { status: 'trial', renewalDate: trialEnd });
    }

    // ==================== REPORTS & BACKUPS ====================
    if (path === '/reports/catalog' && method === 'GET') {
      return respond(config, {
        reports: [
          { key: 'maintenance_collection', title: 'Maintenance Collection Report', category: 'Finance' },
          { key: 'outstanding_payments', title: 'Outstanding Payment Report', category: 'Finance' },
          { key: 'flat_wise_collection', title: 'Flat-wise Collection Report', category: 'Finance' },
          { key: 'income_expense', title: 'Income & Expense Report', category: 'Finance' },
          { key: 'bank_reconciliation', title: 'Bank Reconciliation Report', category: 'Finance' },
          { key: 'complaints', title: 'Complaint Report', category: 'Operations' },
          { key: 'visitors', title: 'Visitor Report', category: 'Security' },
          { key: 'staff_attendance', title: 'Staff Attendance Report', category: 'Security' },
          { key: 'vendor_payments', title: 'Vendor Payment Report', category: 'Finance' },
          { key: 'amenity_bookings', title: 'Amenity Booking Report', category: 'Operations' },
        ],
      });
    }
    if (path === '/reports/exports' && method === 'GET') return respond(config, { exports: [] });
    if (path === '/backups' && method === 'GET') {
      const docs = await listRecords('documents', 200);
      const files = docs
        .filter((d) => d.category === 'sm_ext_backup_meta')
        .sort((a, b) => Number(b.id) - Number(a.id))
        .map((d) => ({
          id: d.id,
          name: String(d.fileName || d.title || `backup-${d.id}.json`),
          sizeBytes: Number(d.fileSizeBytes || 0),
          collectionsCount: Number(d.collectionsCount || 0),
          recordsCount: Number(d.recordsCount || 0),
          createdAt: d.createdAt || new Date().toISOString(),
        }));
      return respond(config, { files });
    }
    if (path === '/backups/run' && method === 'POST') {
      const cols = [
        'towers',
        'units',
        'residents',
        'invoices',
        'payments',
        'expenses',
        'tickets',
        'visitorLogs',
        'meetings',
        'notices',
        'polls',
        'vendors',
        'vendorBills',
        'vendorPayments',
        'amenityBookings',
        'auditLogs',
      ] as const;
      const snapshot: Record<string, any[]> = {};
      let recordsCount = 0;
      await Promise.all(
        cols.map(async (col) => {
          const rows = await listRecords(col, 200);
          snapshot[col] = redactSensitiveFields(rows);
          recordsCount += rows.length;
        })
      );
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const jsonFileName = `societymitra-firestore-backup-${stamp}.json`;
      const payload = {
        platform: 'Society Mitra',
        exportedAt: new Date().toISOString(),
        redactedFields: ['passwords', 'tokens', 'apiKeys', 'aadhaar', 'pan'],
        collectionsCount: cols.length,
        recordsCount,
        data: snapshot,
      };
      const serialized = JSON.stringify(payload, null, 2);
      const sizeBytes = new Blob([serialized]).size;
      const meta = await createRecord('documents', {
        title: jsonFileName,
        category: 'sm_ext_backup_meta',
        visibility: 'admin_only',
        fileName: jsonFileName,
        fileUrl: '#backup-snapshot',
        fileSizeBytes: sizeBytes,
        collectionsCount: cols.length,
        recordsCount,
        uploadedByName: getActorName(),
      });
      await logAudit('BACKUP_CREATED', 'backup', meta.id, `Created redacted Firestore snapshot (${recordsCount} records, ${(sizeBytes / 1024).toFixed(1)} KB)`);
      return respond(config, {
        id: meta.id,
        jsonFileName,
        sizeBytes,
        recordsCount,
        collectionsCount: cols.length,
        snapshotJson: serialized,
        note: `Redacted snapshot ready: ${jsonFileName} (${recordsCount} records)`,
      });
    }
    if (path.startsWith('/reports/suite/') && method === 'GET') {
      const key = path.split('/')[3] || 'maintenance_collection';
      const range = resolveReportDateRange(
        params.get('preset') || 'this_month',
        params.get('from') || undefined,
        params.get('to') || undefined
      );
      const [
        invoices,
        payments,
        expenses,
        tickets,
        visitorLogs,
        staffAttendance,
        vendorPayments,
        amenityBookings,
        units,
      ] = await Promise.all([
        listRecords('invoices', 200),
        listRecords('payments', 200),
        listRecords('expenses', 200),
        listRecords('tickets', 200),
        listRecords('visitorLogs', 200),
        listRecords('staffAttendance', 200),
        listRecords('vendorPayments', 200),
        listRecords('amenityBookings', 200),
        listRecords('units', 200),
      ]);
      const built = buildReportData(key, range, {
        invoices,
        payments,
        expenses,
        tickets,
        visitorLogs,
        staffAttendance,
        vendorPayments,
        amenityBookings,
        units,
      });
      return respond(config, built);
    }

    // Default graceful empty success for minor read endpoints
    if (method === 'GET') return respond(config, {});
    return respond(config, { ok: true, id: Date.now() });
  } catch (error) {
    const err: any = new Error(error instanceof Error ? error.message : 'Firestore operation failed');
    err.response = respond(config, { error: err.message }, 500);
    err.isAxiosError = true;
    throw err;
  }
};
