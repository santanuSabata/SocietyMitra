import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Building2, CarFront, Users, Search, QrCode, FileSpreadsheet, Download } from 'lucide-react';
import { api, downloadAuthorizedFile, formatINR, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { VehicleQrModal } from '../../components/VehicleQrModal';
import { ExcelImportModal } from '../../components/ExcelImportModal';

interface Society {
  id: number;
  name: string;
  city: string;
  currentFlats: number;
}
interface Tower {
  id: number;
  name: string;
  code: string;
  totalFloors: number;
}
interface Unit {
  id: number;
  towerName: string;
  towerCode: string;
  flatNumber: string;
  floor: number;
  areaSqft: number;
  bhkType: string;
  occupancyStatus: string;
  intercomExt: string | null;
  monthlyParkingFee: string;
}
interface Resident {
  id: number;
  flatNumber: string;
  fullName: string;
  relation: string;
  phone: string;
  email: string | null;
}
interface Vehicle {
  id: number;
  flatNumber: string;
  vehicleType: string;
  registrationNumber: string;
  makeModel: string;
  stickerTag: string | null;
  rfidTag: string | null;
}

const PAGE_SIZE = 50;

export function UnitsDirectoryPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState<'units' | 'residents' | 'vehicles'>('units');
  const [societies, setSocieties] = useState<Society[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<number>(1);
  const [towers, setTowers] = useState<Tower[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [towerFilter, setTowerFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openUnitModal, setOpenUnitModal] = useState(false);
  const [openImportModal, setOpenImportModal] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [qrVehicleId, setQrVehicleId] = useState<number | null>(null);
  const [unitForm, setUnitForm] = useState({
    towerId: '',
    flatNumber: '',
    floor: 1,
    areaSqft: 1250,
    bhkType: '2BHK',
    occupancyStatus: 'owner_occupied',
    intercomExt: '',
    monthlyParkingFee: 300,
  });

  const loadAll = async (tenantId = selectedTenantId) => {
    try {
      const [t, u, r, v] = await Promise.all([
        api.get('/towers'),
        api.get(`/units?tenantId=${tenantId}`),
        api.get('/residents'),
        api.get('/vehicles'),
      ]);
      setTowers(t.data.towers);
      if (Array.isArray(u.data.societies)) {
        setSocieties(u.data.societies);
      }
      setUnits(u.data.units);
      setResidents(r.data.residents);
      setVehicles(v.data.vehicles);
      if (t.data.towers[0] && !unitForm.towerId) {
        setUnitForm((prev) => ({ ...prev, towerId: String(t.data.towers[0].id) }));
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    loadAll(selectedTenantId);
  }, [selectedTenantId]);

  useEffect(() => {
    setPage(1);
  }, [tab, towerFilter, search, selectedTenantId]);

  const q = search.trim().toLowerCase();

  const filteredUnits = useMemo(
    () =>
      units.filter((u) => {
        if (towerFilter !== 'ALL' && u.towerCode !== towerFilter) return false;
        if (!q) return true;
        return (
          u.flatNumber.toLowerCase().includes(q) ||
          u.towerName.toLowerCase().includes(q) ||
          u.bhkType.toLowerCase().includes(q) ||
          (u.intercomExt || '').includes(q)
        );
      }),
    [units, towerFilter, q]
  );

  const filteredResidents = useMemo(
    () =>
      residents.filter((r) => {
        if (towerFilter !== 'ALL' && !r.flatNumber.startsWith(`${towerFilter}-`)) return false;
        if (!q) return true;
        return (
          r.fullName.toLowerCase().includes(q) ||
          r.flatNumber.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q)
        );
      }),
    [residents, towerFilter, q]
  );

  const filteredVehicles = useMemo(
    () =>
      vehicles.filter((v) => {
        if (towerFilter !== 'ALL' && !v.flatNumber.startsWith(`${towerFilter}-`)) return false;
        if (!q) return true;
        return (
          v.registrationNumber.toLowerCase().includes(q) ||
          v.flatNumber.toLowerCase().includes(q) ||
          v.makeModel.toLowerCase().includes(q) ||
          (v.rfidTag || '').toLowerCase().includes(q)
        );
      }),
    [vehicles, towerFilter, q]
  );

  const activeTotal =
    tab === 'units'
      ? filteredUnits.length
      : tab === 'residents'
      ? filteredResidents.length
      : filteredVehicles.length;
  const totalPages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
  const sliceStart = (page - 1) * PAGE_SIZE;

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/units', {
        ...unitForm,
        towerId: Number(unitForm.towerId),
      });
      notify(`Flat ${unitForm.flatNumber} added!`);
      setOpenUnitModal(false);
      loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadAuthorizedFile(
        '/api/v1/society-import/export',
        `SocietyMitra_Directory_${stamp}.xlsx`
      );
      notify('Directory exported to Excel!');
    } catch {
      notify('Failed to export directory Excel.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Towers, Units & Directory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {towers.length} towers • {units.length} flats • {residents.length} residents • {vehicles.length} vehicles
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {societies.length > 1 && (
            <select
              aria-label="Select society"
              value={selectedTenantId}
              onChange={(e) => {
                setSelectedTenantId(Number(e.target.value));
                setTowerFilter('ALL');
              }}
              className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-slate-900 dark:text-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {societies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.city}) — {s.currentFlats} flats
                </option>
              ))}
            </select>
          )}
          <button
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exportingExcel ? 'Exporting...' : 'Export Excel'}
          </button>
          <button
            onClick={() => setOpenImportModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-sm font-semibold"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            Import Excel
          </button>
          <Link
            to="/member-registration"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0f2747] hover:bg-[#163661] text-white text-sm font-semibold whitespace-nowrap"
          >
            <Users className="w-4 h-4" />
            Register Member
          </Link>
          <button
            onClick={() => setOpenUnitModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Flat
          </button>
        </div>
      </div>

      {/* Tower summary chips */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
        <button
          onClick={() => setTowerFilter('ALL')}
          className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
            towerFilter === 'ALL'
              ? 'bg-emerald-600 text-white'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
          }`}
        >
          All Towers ({units.length})
        </button>
        {towers.map((t) => {
          const cnt = units.filter((u) => u.towerCode === t.code).length;
          return (
            <button
              key={t.id}
              onClick={() => setTowerFilter(t.code)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                towerFilter === t.code
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
              }`}
            >
              Tower {t.code} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-1 sm:gap-2 overflow-x-auto no-scrollbar">
          {[
            { key: 'units', label: `Flats (${filteredUnits.length})`, icon: Building2 },
            { key: 'residents', label: `Residents (${filteredResidents.length})`, icon: Users },
            { key: 'vehicles', label: `Vehicles (${filteredVehicles.length})`, icon: CarFront },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key as typeof tab)}
              className={`shrink-0 inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                tab === key
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="relative mb-2 w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search flat, name, phone, plate..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {tab === 'units' &&
            filteredUnits.slice(sliceStart, sliceStart + PAGE_SIZE).map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{u.flatNumber}</span>
                    <span className="text-xs text-slate-500">{u.bhkType} • F{u.floor}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {u.areaSqft} sq.ft • Ext {u.intercomExt || '—'} • Park {formatINR(u.monthlyParkingFee)}
                  </p>
                </div>
                <StatusBadge status={u.occupancyStatus} />
              </div>
            ))}
          {tab === 'residents' &&
            filteredResidents.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
              <div key={r.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">{r.fullName}</span>
                  <span className="font-bold text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    {r.flatNumber}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 capitalize">
                  {r.relation.replace('_', ' ')} • <span className="font-mono">{r.phone}</span>
                </p>
              </div>
            ))}
          {tab === 'vehicles' &&
            filteredVehicles.slice(sliceStart, sliceStart + PAGE_SIZE).map((v) => (
              <div key={v.id} className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{v.registrationNumber}</span>
                    <span className="font-semibold text-xs text-slate-500">Flat {v.flatNumber}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 capitalize truncate">
                    {v.makeModel} • {v.vehicleType.replace('_', ' ')} • {v.rfidTag || v.stickerTag || 'No tag'}
                  </p>
                </div>
                <button
                  onClick={() => setQrVehicleId(v.id)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  <QrCode className="w-3.5 h-3.5" /> QR
                </button>
              </div>
            ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          {tab === 'units' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Flat</th>
                  <th className="px-4 py-3">Tower</th>
                  <th className="px-4 py-3">Config</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Intercom</th>
                  <th className="px-4 py-3">Parking Fee</th>
                  <th className="px-4 py-3">Occupancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUnits.slice(sliceStart, sliceStart + PAGE_SIZE).map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-bold">{u.flatNumber}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{u.towerName}</td>
                    <td className="px-4 py-3">{u.bhkType} (F{u.floor})</td>
                    <td className="px-4 py-3 tabular-nums">{u.areaSqft} sq.ft</td>
                    <td className="px-4 py-3 font-mono text-xs">{u.intercomExt || '—'}</td>
                    <td className="px-4 py-3 tabular-nums">{formatINR(u.monthlyParkingFee)}</td>
                    <td className="px-4 py-3"><StatusBadge status={u.occupancyStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'residents' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Flat</th>
                  <th className="px-4 py-3">Relation</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredResidents.slice(sliceStart, sliceStart + PAGE_SIZE).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-semibold">{r.fullName}</td>
                    <td className="px-4 py-3 font-bold">{r.flatNumber}</td>
                    <td className="px-4 py-3 capitalize">{r.relation.replace('_', ' ')}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.phone}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{r.email || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'vehicles' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Reg. Number</th>
                  <th className="px-4 py-3">Flat</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Make / Model</th>
                  <th className="px-4 py-3">Sticker</th>
                  <th className="px-4 py-3">RFID Tag</th>
                  <th className="px-4 py-3 text-right">Auto Gate QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVehicles.slice(sliceStart, sliceStart + PAGE_SIZE).map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono font-bold">{v.registrationNumber}</td>
                    <td className="px-4 py-3 font-semibold">{v.flatNumber}</td>
                    <td className="px-4 py-3 capitalize">{v.vehicleType.replace('_', ' ')}</td>
                    <td className="px-4 py-3">{v.makeModel}</td>
                    <td className="px-4 py-3 font-mono text-xs">{v.stickerTag || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-emerald-700 dark:text-emerald-400">
                      {v.rfidTag || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setQrVehicleId(v.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <QrCode className="w-3.5 h-3.5" /> QR Pass
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {activeTotal === 0 ? 0 : sliceStart + 1}–{Math.min(sliceStart + PAGE_SIZE, activeTotal)} of {activeTotal}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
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
      </div>

      <Modal open={openUnitModal} onClose={() => setOpenUnitModal(false)} title="Add New Flat / Unit">
        <form onSubmit={handleAddUnit} className="space-y-3">
          <select
            required
            value={unitForm.towerId}
            onChange={(e) => setUnitForm({ ...unitForm, towerId: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            {towers.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="Flat # (e.g., A-401)"
              value={unitForm.flatNumber}
              onChange={(e) => setUnitForm({ ...unitForm, flatNumber: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="number"
              required
              placeholder="Floor"
              value={unitForm.floor}
              onChange={(e) => setUnitForm({ ...unitForm, floor: Number(e.target.value) })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              placeholder="Area (sq.ft)"
              value={unitForm.areaSqft}
              onChange={(e) => setUnitForm({ ...unitForm, areaSqft: Number(e.target.value) })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <select
              value={unitForm.bhkType}
              onChange={(e) => setUnitForm({ ...unitForm, bhkType: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option>1BHK</option>
              <option>2BHK</option>
              <option>3BHK</option>
              <option>4BHK</option>
            </select>
          </div>
          <select
            value={unitForm.occupancyStatus}
            onChange={(e) => setUnitForm({ ...unitForm, occupancyStatus: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="owner_occupied">Owner Occupied</option>
            <option value="tenant_occupied">Tenant Occupied</option>
            <option value="vacant">Vacant</option>
          </select>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Save Unit
          </button>
        </form>
      </Modal>

      <VehicleQrModal vehicleId={qrVehicleId} onClose={() => setQrVehicleId(null)} />
      <ExcelImportModal
        open={openImportModal}
        onClose={() => setOpenImportModal(false)}
        onImported={loadAll}
      />
    </div>
  );
}
