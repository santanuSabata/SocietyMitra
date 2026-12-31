import { useEffect, useMemo, useState } from 'react';
import {
  CarFront,
  Zap,
  Bike,
  Clock,
  AlertTriangle,
  RefreshCw,
  LogOut,
  Plus,
  Layers,
  LayoutGrid,
  Search,
  Trash2,
  Building2,
} from 'lucide-react';
import { api, formatDateTime, formatINR, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { Parking3DViewport } from '../../components/parking/Parking3DViewport';
import {
  calculateFloorStats,
  filterParkingSlots,
  getEffectiveSlotStatus,
  getFloorMeta,
  normalizeFloorCode,
  PARKING_FLOORS,
  type ParkingFloorCode,
  type ParkingSlotRecord,
} from '../../utils/parkingLayout';

const zoneIcons: Record<string, typeof CarFront> = {
  A: CarFront,
  B: Zap,
  C: Bike,
  V: Clock,
};

const EMPTY_ADD_FORM = {
  floor: 'B1' as ParkingFloorCode,
  zone: 'A',
  slotCode: '',
  label: '',
  slotType: 'covered_car',
  flatNumber: '',
  hourlyRate: '0',
  freeWindowMinutes: '1440',
};

export function LiveParkingMapPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { notify } = useToast();
  const darkMode = theme === 'dark';

  const [slots, setSlots] = useState<ParkingSlotRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seedingFloors, setSeedingFloors] = useState(false);

  const [viewMode, setViewMode] = useState<'3d' | 'grid'>('3d');
  const [activeFloor, setActiveFloor] = useState<ParkingFloorCode | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedSlot, setSelectedSlot] = useState<ParkingSlotRecord | null>(null);
  const [assignForm, setAssignForm] = useState({ vehiclePlate: '', vehicleType: 'car', notes: '' });
  const [editBayForm, setEditBayForm] = useState({
    floor: 'B1' as ParkingFloorCode,
    label: '',
    flatNumber: '',
    status: 'available',
  });

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_ADD_FORM);
  const [submitting, setSubmitting] = useState(false);

  const canManage = user?.role === 'admin' || user?.role === 'gatekeeper' || user?.role === 'super_admin';

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<{ slots: ParkingSlotRecord[] }>('/parking/map');
      const normalized = (data.slots || []).map((s) => ({
        ...s,
        floor: normalizeFloorCode(s),
      }));
      setSlots(normalized);
      if (selectedSlot) {
        const refreshed = normalized.find((s) => s.id === selectedSlot.id) || null;
        setSelectedSlot(refreshed);
      }
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openSlotModal = (slot: ParkingSlotRecord) => {
    setSelectedSlot(slot);
    setAssignForm({
      vehiclePlate: '',
      vehicleType:
        slot.slotType === 'ev_bay'
          ? 'ev'
          : slot.slotType === 'two_wheeler'
          ? 'two_wheeler'
          : 'car',
      notes: '',
    });
    setEditBayForm({
      floor: normalizeFloorCode(slot),
      label: slot.label || '',
      flatNumber: slot.flatNumber || '',
      status: slot.status || 'available',
    });
  };

  const handleSeedFloors = async () => {
    setSeedingFloors(true);
    try {
      const { data } = await api.post('/parking/seed-floors');
      notify(`Loaded ${data.slotsCount} bays across 4 parking floors (B2, B1, G, P1).`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSeedingFloors(false);
    }
  };

  const handleOverstayCheck = async () => {
    try {
      const { data } = await api.post('/parking/check-overstays');
      notify(`Checked ${data.checked} active sessions. ${data.newlyFlagged} newly flagged.`);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    setSubmitting(true);
    try {
      await api.post('/parking/sessions', {
        slotId: selectedSlot.id,
        vehiclePlate: assignForm.vehiclePlate.trim().toUpperCase(),
        vehicleType: assignForm.vehicleType,
        notes: assignForm.notes.trim(),
      });
      notify(`Vehicle assigned to ${selectedSlot.slotCode}`);
      setSelectedSlot(null);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseSession = async (sessionId: number, slotCode: string) => {
    setSubmitting(true);
    try {
      const { data } = await api.patch(`/parking/sessions/${sessionId}/close`);
      notify(
        `Slot ${slotCode} released. Duration: ${data.minutesParked}m · Fee: ${formatINR(data.calculatedFee)}`
      );
      setSelectedSlot(null);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateBay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot) return;
    setSubmitting(true);
    try {
      await api.patch(`/parking/slots/${selectedSlot.id}`, {
        floor: editBayForm.floor,
        label: editBayForm.label.trim() || selectedSlot.label,
        flatNumber: editBayForm.flatNumber.trim().toUpperCase() || null,
        status: selectedSlot.activeSession ? 'occupied' : editBayForm.status,
      });
      notify(`Updated bay ${selectedSlot.slotCode} (${editBayForm.floor})`);
      await load();
      setSelectedSlot(null);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBay = async (slot: ParkingSlotRecord) => {
    setSubmitting(true);
    try {
      await api.delete(`/parking/slots/${slot.id}`);
      notify(`Deleted bay ${slot.slotCode}`);
      setSelectedSlot(null);
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateBay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/parking/slots', {
        floor: addForm.floor,
        zone: addForm.zone,
        slotCode: addForm.slotCode.trim().toUpperCase(),
        label: addForm.label.trim() || `${addForm.floor} Bay ${addForm.slotCode.trim().toUpperCase()}`,
        slotType: addForm.slotType,
        flatNumber: addForm.flatNumber.trim().toUpperCase() || null,
        hourlyRate: addForm.hourlyRate,
        freeWindowMinutes: Number(addForm.freeWindowMinutes || 120),
      });
      notify(`Added bay ${addForm.slotCode.trim().toUpperCase()} on ${addForm.floor}`);
      setAddModalOpen(false);
      setAddForm({ ...EMPTY_ADD_FORM, floor: activeFloor === 'ALL' ? 'B1' : activeFloor });
      await load();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const scopedStats = useMemo(
    () => calculateFloorStats(slots, activeFloor),
    [slots, activeFloor]
  );

  const floorStatsList = useMemo(
    () => PARKING_FLOORS.map((f) => ({ meta: f, stats: calculateFloorStats(slots, f.code) })),
    [slots]
  );

  const filteredSlots = useMemo(
    () =>
      filterParkingSlots(slots, {
        floor: activeFloor,
        status: statusFilter,
        query: searchQuery,
      }),
    [slots, activeFloor, statusFilter, searchQuery]
  );

  const visibleGridFloors = activeFloor === 'ALL' ? PARKING_FLOORS : [getFloorMeta(activeFloor)];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Live Parking Map
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Floor-wise 3D parking decks and bay management across B2, B1, Ground & Podium levels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && slots.length < 24 && (
            <button
              type="button"
              onClick={handleSeedFloors}
              disabled={seedingFloors}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-sm font-medium hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Building2 className="w-4 h-4" />
              {seedingFloors ? 'Loading 4 Floors...' : 'Load 4-Floor Sample (48 Bays)'}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setAddForm({
                  ...EMPTY_ADD_FORM,
                  floor: activeFloor === 'ALL' ? 'B1' : activeFloor,
                });
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Bay
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={handleOverstayCheck}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 whitespace-nowrap"
            >
              <AlertTriangle className="w-4 h-4" />
              Overstay Check
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip (floor-scoped) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: activeFloor === 'ALL' ? 'Total Bays (All Floors)' : `Total Bays (${activeFloor})`,
            value: scopedStats.total,
            sub: `${scopedStats.occupancyRate}% utilized · ${scopedStats.evCount} EV bays`,
            cls: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
          },
          {
            label: 'Available',
            value: scopedStats.available,
            sub: `${scopedStats.reserved} reserved · ${scopedStats.maintenance} maintenance`,
            cls: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200',
          },
          {
            label: 'Occupied',
            value: scopedStats.occupied,
            sub: `${scopedStats.occupied - scopedStats.overstay} within free window`,
            cls: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200',
          },
          {
            label: 'Overstay Alerts',
            value: scopedStats.overstay,
            sub: scopedStats.overstay > 0 ? 'Action needed at gate' : 'No overtime violations',
            cls: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200',
          },
        ].map((item) => (
          <div key={item.label} className={`rounded-2xl border p-4 ${item.cls}`}>
            <p className="text-xs font-medium opacity-80">{item.label}</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{item.value}</p>
            <p className="text-[11px] opacity-70 mt-0.5 tabular-nums">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Floor-wise Switcher Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveFloor('ALL')}
          aria-pressed={activeFloor === 'ALL'}
          className={`text-left rounded-xl border p-3 transition-colors ${
            activeFloor === 'ALL'
              ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-500'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm">All Levels</span>
            <span className="font-mono text-xs tabular-nums opacity-80">{slots.length}</span>
          </div>
          <p className="text-[11px] opacity-75 mt-1 truncate">4-Floor Stacked View</p>
        </button>

        {floorStatsList.map(({ meta, stats }) => {
          const isSelected = activeFloor === meta.code;
          return (
            <button
              key={meta.code}
              type="button"
              onClick={() => setActiveFloor(meta.code)}
              aria-pressed={isSelected}
              className={`text-left rounded-xl border p-3 transition-colors ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600 dark:border-emerald-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm whitespace-nowrap">
                  {meta.shortLabel} · {meta.name.replace(' Level 1', '').replace(' Level', '')}
                </span>
                <span className="font-mono text-xs tabular-nums opacity-85">
                  {stats.available}/{stats.total}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${stats.occupancyRate}%`,
                    backgroundColor: isSelected ? '#ffffff' : meta.accentHex,
                  }}
                />
              </div>
              <p className="text-[11px] opacity-75 mt-1 truncate tabular-nums">
                {stats.available} free · {stats.occupied} used
              </p>
            </button>
          );
        })}
      </div>

      {/* View Mode & Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            aria-pressed={viewMode === '3d'}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === '3d'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            3D Parking View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            aria-pressed={viewMode === 'grid'}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'grid'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            2D Floor Grid
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bay, flat, or plate..."
              aria-label="Search parking bays"
              className="pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 w-56"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by bay status"
            className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="available">Available</option>
            <option value="occupied">Occupied</option>
            <option value="overstay">Overstay</option>
            <option value="reserved">Reserved</option>
            <option value="maintenance">Maintenance</option>
          </select>
          {(searchQuery || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Reset ({filteredSlots.length})
            </button>
          )}
        </div>
      </div>

      {/* Main Content: 3D Parking Viewport or 2D Floor Grid */}
      {loading ? (
        <div className="h-[540px] rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      ) : viewMode === '3d' ? (
        <div className="space-y-2">
          {(searchQuery || statusFilter !== 'all') && filteredSlots.length === 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
              <span>No parking bays match the current filter on the selected floor.</span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="font-semibold underline whitespace-nowrap"
              >
                Show all bays
              </button>
            </div>
          )}
          <Parking3DViewport
            slots={filteredSlots}
            activeFloor={activeFloor}
            onFloorChange={setActiveFloor}
            selectedSlotId={selectedSlot?.id ?? null}
            onSelectSlot={openSlotModal}
            darkMode={darkMode}
          />
        </div>
      ) : (
        <div className="space-y-5">
          {visibleGridFloors.map((fMeta) => {
            const floorBays = filteredSlots.filter((s) => normalizeFloorCode(s) === fMeta.code);
            return (
              <section
                key={fMeta.code}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="inline-flex items-center justify-center w-10 h-10 rounded-xl text-white font-bold text-sm"
                      style={{ backgroundColor: fMeta.accentHex }}
                    >
                      {fMeta.shortLabel}
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {fMeta.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {fMeta.subtitle} · {floorBays.length} bays shown
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFloor(fMeta.code);
                      setViewMode('3d');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Inspect in 3D
                  </button>
                </div>

                {floorBays.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No bays match your current filter on {fMeta.name}.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {floorBays.map((slot) => {
                      const eff = getEffectiveSlotStatus(slot);
                      const ZoneIcon = zoneIcons[slot.zone] || CarFront;
                      const cardTone =
                        eff === 'overstay'
                          ? 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/35'
                          : eff === 'available'
                          ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/25 hover:border-emerald-500'
                          : eff === 'occupied'
                          ? 'border-rose-300 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/25'
                          : eff === 'reserved'
                          ? 'border-sky-300 bg-sky-50/60 dark:border-sky-800 dark:bg-sky-950/25'
                          : 'border-violet-300 bg-violet-50/60 dark:border-violet-800 dark:bg-violet-950/25';

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => openSlotModal(slot)}
                          className={`text-left rounded-xl border p-3.5 transition-colors hover:shadow-sm ${cardTone}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                              {slot.slotCode}
                            </span>
                            <ZoneIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 truncate">
                            {slot.flatNumber ? `Flat ${slot.flatNumber}` : slot.label}
                          </p>
                          {slot.activeSession ? (
                            <div className="mt-2 pt-2 border-t border-slate-300/60 dark:border-slate-700/60">
                              <p className="font-mono text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                                {slot.activeSession.vehiclePlate}
                              </p>
                              <div className="mt-1">
                                <StatusBadge status={slot.activeSession.status} />
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3">
                              <StatusBadge status={slot.status} />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Selected Bay Quick Drawer / Modal */}
      <Modal
        open={Boolean(selectedSlot)}
        onClose={() => setSelectedSlot(null)}
        title={`Parking Bay ${selectedSlot?.slotCode || ''}`}
        subtitle={
          selectedSlot
            ? `${normalizeFloorCode(selectedSlot)} · ${selectedSlot.label}`
            : ''
        }
      >
        {selectedSlot && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <span>Current Status</span>
              <StatusBadge status={selectedSlot.activeSession?.status || selectedSlot.status} />
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Floor</p>
                <p className="font-semibold mt-0.5">{normalizeFloorCode(selectedSlot)}</p>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Free Window</p>
                <p className="font-semibold mt-0.5 tabular-nums">{selectedSlot.freeWindowMinutes}m</p>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Rate</p>
                <p className="font-semibold mt-0.5 tabular-nums">{formatINR(selectedSlot.hourlyRate)}/hr</p>
              </div>
            </div>

            {selectedSlot.activeSession ? (
              <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Ticket Code</span>
                  <span className="font-mono font-semibold">{selectedSlot.activeSession.ticketCode}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Vehicle Plate</span>
                  <span className="font-mono font-bold">{selectedSlot.activeSession.vehiclePlate}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Entered At</span>
                  <span className="tabular-nums">{formatDateTime(selectedSlot.activeSession.entryTime)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Accrued Fee</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatINR(selectedSlot.activeSession.feeAmount)}
                  </span>
                </div>
                {canManage && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleCloseSession(selectedSlot.activeSession!.id, selectedSlot.slotCode)}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-60"
                  >
                    <LogOut className="w-4 h-4" />
                    Check-Out Vehicle & Release Slot
                  </button>
                )}
              </div>
            ) : canManage && selectedSlot.status !== 'maintenance' ? (
              <form onSubmit={handleAssign} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-emerald-600" />
                  Assign Vehicle to {selectedSlot.slotCode}
                </h4>
                <input
                  required
                  placeholder="Vehicle Plate (e.g., MH 12 AB 9900)"
                  value={assignForm.vehiclePlate}
                  onChange={(e) => setAssignForm({ ...assignForm, vehiclePlate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
                />
                <select
                  value={assignForm.vehicleType}
                  onChange={(e) => setAssignForm({ ...assignForm, vehicleType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="car">Car / SUV</option>
                  <option value="ev">Electric Vehicle (EV)</option>
                  <option value="two_wheeler">Two-Wheeler</option>
                </select>
                <input
                  placeholder="Notes (optional)"
                  value={assignForm.notes}
                  onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  Park Vehicle & Issue Ticket
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-500 text-center py-2">
                This slot is currently {selectedSlot.status}.
              </p>
            )}

            {canManage && (
              <form onSubmit={handleUpdateBay} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Floor & Bay Settings
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={editBayForm.floor}
                    onChange={(e) => setEditBayForm({ ...editBayForm, floor: e.target.value as ParkingFloorCode })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {PARKING_FLOORS.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.shortLabel} · {f.name}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={Boolean(selectedSlot.activeSession)}
                    value={editBayForm.status}
                    onChange={(e) => setEditBayForm({ ...editBayForm, status: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-50"
                  >
                    <option value="available">Available</option>
                    <option value="reserved">Reserved</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    placeholder="Flat (e.g., A-102)"
                    value={editBayForm.flatNumber}
                    onChange={(e) => setEditBayForm({ ...editBayForm, flatNumber: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
                  />
                  <input
                    placeholder="Bay label"
                    value={editBayForm.label}
                    onChange={(e) => setEditBayForm({ ...editBayForm, label: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Save Bay Changes
                  </button>
                  {!selectedSlot.activeSession && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDeleteBay(selectedSlot)}
                      aria-label={`Delete bay ${selectedSlot.slotCode}`}
                      className="inline-flex items-center justify-center p-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      {/* Add New Floor Bay Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Parking Bay"
        subtitle="Create a new bay assigned to a specific floor and zone."
      >
        <form onSubmit={handleCreateBay} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Floor Level
              </label>
              <select
                value={addForm.floor}
                onChange={(e) => setAddForm({ ...addForm, floor: e.target.value as ParkingFloorCode })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {PARKING_FLOORS.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.shortLabel} · {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Zone
              </label>
              <select
                value={addForm.zone}
                onChange={(e) => setAddForm({ ...addForm, zone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="A">Zone A — Resident Car</option>
                <option value="B">Zone B — EV Charging</option>
                <option value="V">Zone V — Visitor</option>
                <option value="C">Zone C — Two-Wheeler</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Bay Code
              </label>
              <input
                required
                placeholder="e.g., B1-A15"
                value={addForm.slotCode}
                onChange={(e) => setAddForm({ ...addForm, slotCode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Bay Type
              </label>
              <select
                value={addForm.slotType}
                onChange={(e) => setAddForm({ ...addForm, slotType: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="covered_car">Covered Car</option>
                <option value="ev_bay">EV Charging Bay</option>
                <option value="visitor">Visitor Bay</option>
                <option value="two_wheeler">Two-Wheeler</option>
              </select>
            </div>
          </div>

          <input
            placeholder="Label (e.g., Tower B Covered Bay)"
            value={addForm.label}
            onChange={(e) => setAddForm({ ...addForm, label: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />

          <div className="grid grid-cols-3 gap-3">
            <input
              placeholder="Flat (opt.)"
              value={addForm.flatNumber}
              onChange={(e) => setAddForm({ ...addForm, flatNumber: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
            <input
              type="number"
              min="0"
              placeholder="₹/hr"
              value={addForm.hourlyRate}
              onChange={(e) => setAddForm({ ...addForm, hourlyRate: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
            />
            <input
              type="number"
              min="0"
              placeholder="Free mins"
              value={addForm.freeWindowMinutes}
              onChange={(e) => setAddForm({ ...addForm, freeWindowMinutes: e.target.value })}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm tabular-nums"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
          >
            Create Parking Bay
          </button>
        </form>
      </Modal>
    </div>
  );
}
