import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, MapPin, Plus, Search, Trash2, Edit2 } from 'lucide-react';
import { infrastructureService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { useSearchParamState } from '@/hooks/useSearchParamState';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Drawer, Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';
import { NetworkMap } from '@/components/maps/NetworkMap';
import type { LocationItem } from '@/types';

const DEFAULT_FORM = {
  siteId: '',
  name: '',
  country: 'India',
  state: 'Karnataka',
  city: 'Bengaluru',
  postalCode: '560001',
  address: '',
  latitude: 12.9716,
  longitude: 77.5946,
  contactPerson: '',
  contactPhone: '',
  parkingCapacity: 20,
  amenities: 'Cafe, Restroom, Wi-Fi',
  accessType: 'Public',
  status: 'Active',
  gridCapacityKw: 500,
  solarCapacityKw: 50,
};

interface PlaceSearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
}

function isPlaceSearchResult(value: unknown): value is PlaceSearchResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  const addressIsValid =
    result.address === undefined ||
    (typeof result.address === 'object' &&
      result.address !== null &&
      !Array.isArray(result.address) &&
      Object.values(result.address).every((part) => typeof part === 'string'));
  return (
    typeof result.place_id === 'number' &&
    typeof result.display_name === 'string' &&
    typeof result.lat === 'string' &&
    typeof result.lon === 'string' &&
    addressIsValid
  );
}

export function LocationsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(10);

  const [search, setSearch] = useSearchParamState();
  const [statusFilter, setStatusFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState('');
  const debouncedSearch = useDebounce(search);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LocationItem | null>(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);
  const [placeSearchError, setPlaceSearchError] = useState<string | null>(null);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const lastPlaceSearchAt = useRef(0);
  const [drawerLoc, setDrawerLoc] = useState<LocationItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationItem | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['locations', page, limit, debouncedSearch, statusFilter, accessFilter],
    queryFn: () =>
      infrastructureService.listLocations({
        page,
        limit,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        accessType: accessFilter || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['location-detail', drawerLoc?._id],
    queryFn: () => infrastructureService.getLocation(drawerLoc!._id),
    enabled: Boolean(drawerLoc?._id),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editing
        ? infrastructureService.updateLocation(editing._id, payload)
        : infrastructureService.createLocation(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setModalOpen(false);
      setEditing(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => infrastructureService.deleteLocation(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setDeleteTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(DEFAULT_FORM);
    setPlaceQuery('');
    setPlaceResults([]);
    setPlaceSearchError(null);
    setModalOpen(true);
  };

  const openEdit = (loc: LocationItem) => {
    setEditing(loc);
    setForm({
      siteId: loc.siteId,
      name: loc.name,
      country: loc.country,
      state: loc.state,
      city: loc.city,
      postalCode: loc.postalCode,
      address: loc.address,
      latitude: loc.latitude,
      longitude: loc.longitude,
      contactPerson: loc.contactPerson || '',
      contactPhone: loc.contactPhone || '',
      parkingCapacity: loc.parkingCapacity,
      amenities: (loc.amenities || []).join(', '),
      accessType: loc.accessType,
      status: loc.status,
      gridCapacityKw: loc.gridCapacityKw,
      solarCapacityKw: loc.solarCapacityKw,
    });
    setPlaceQuery('');
    setPlaceResults([]);
    setPlaceSearchError(null);
    setModalOpen(true);
  };

  const searchPlaces = async () => {
    const query = placeQuery.trim();
    if (!query || isSearchingPlaces) return;

    setIsSearchingPlaces(true);
    setPlaceSearchError(null);
    setPlaceResults([]);
    try {
      const waitMs = Math.max(0, 1000 - (Date.now() - lastPlaceSearchAt.current));
      if (waitMs > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      }

      const params = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        addressdetails: '1',
        limit: '5',
      });
      lastPlaceSearchAt.current = Date.now();
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en',
        },
      });
      if (!response.ok) {
        throw new Error(`Place search failed (HTTP ${response.status}). Please try again.`);
      }

      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) {
        throw new Error('Place search returned an unexpected response.');
      }
      const results = payload.filter(isPlaceSearchResult);
      setPlaceResults(results);
      if (results.length === 0) {
        setPlaceSearchError('No matching places found. Try a more specific address.');
      }
    } catch (error) {
      setPlaceSearchError(
        error instanceof Error ? error.message : 'Place search failed. Please try again.'
      );
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const selectPlace = (result: PlaceSearchResult) => {
    const latitude = Number(result.lat);
    const longitude = Number(result.lon);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setPlaceSearchError('This search result did not contain valid coordinates.');
      return;
    }

    const address = result.address || {};
    setForm((current) => ({
      ...current,
      address: result.display_name,
      country: address.country || current.country,
      state: address.state || current.state,
      city:
        address.city ||
        address.town ||
        address.village ||
        address.municipality ||
        current.city,
      postalCode: address.postcode || current.postalCode,
      latitude: Math.round(latitude * 100000) / 100000,
      longitude: Math.round(longitude * 100000) / 100000,
    }));
    setPlaceQuery(result.display_name);
    setPlaceResults([]);
    setPlaceSearchError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate({
      ...form,
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      parkingCapacity: Number(form.parkingCapacity),
      gridCapacityKw: Number(form.gridCapacityKw),
      solarCapacityKw: Number(form.solarCapacityKw),
      amenities: form.amenities
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
  };

  const columns: Column<LocationItem>[] = [
    {
      key: 'name',
      header: 'Location & Site ID',
      sortValue: (loc) => loc.name,
      render: (loc) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{loc.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">{loc.siteId}</p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'City / Address',
      sortValue: (loc) => loc.city,
      render: (loc) => (
        <div className="max-w-[220px]">
          <p className="text-xs font-medium">{loc.city}, {loc.state}</p>
          <p className="text-[11px] text-[var(--text-muted)] truncate">{loc.address}</p>
        </div>
      ),
    },
    {
      key: 'ports',
      header: 'Ports (Avail / Occ / Fault)',
      sortValue: (loc) => loc.stats?.availablePorts ?? 0,
      render: (loc) => (
        <div className="flex items-center gap-1.5 text-xs font-mono">
          <Badge variant="teal">{loc.stats?.availablePorts ?? 0} free</Badge>
          <Badge variant="info">{loc.stats?.occupiedPorts ?? 0} busy</Badge>
          {(loc.stats?.faultedPorts ?? 0) > 0 && (
            <Badge variant="danger">{loc.stats?.faultedPorts} fault</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'access',
      header: 'Access & Power',
      sortValue: (loc) => loc.accessType,
      render: (loc) => (
        <div className="text-xs">
          <p>{loc.accessType}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            Grid {loc.gridCapacityKw} kW &bull; Solar {loc.solarCapacityKw} kW
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (loc) => loc.status,
      render: (loc) => <StatusBadge status={loc.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (loc) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <a
            href={`https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=16/${loc.latitude}/${loc.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-teal-600"
            title="Open in OpenStreetMap"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          {can('locations:manage') && (
            <>
              <button
                type="button"
                onClick={() => openEdit(loc)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Edit location"
              >
                <Edit2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(loc)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                title="Delete location"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Locations & Sites"
        description="Manage physical charging hubs, parking capacity, grid/solar limits, and site coordinates."
        actions={
          can('locations:manage') && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add Location
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
            placeholder="Search site ID, name, city, postcode..."
            className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            resetPage();
          }}
          className="w-36"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Maintenance">Maintenance</option>
          <option value="Inactive">Inactive</option>
        </Select>

        <Select
          value={accessFilter}
          onChange={(e) => {
            setAccessFilter(e.target.value);
            resetPage();
          }}
          className="w-36"
        >
          <option value="">All Access</option>
          <option value="Public">Public</option>
          <option value="Private">Private</option>
          <option value="Restricted">Restricted</option>
        </Select>
      </div>

      <DataTable
        columns={columns}
        data={data?.data || []}
        loading={isLoading}
        error={isError ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={setPage}
        onRowClick={(loc) => setDrawerLoc(loc)}
      />

      {/* Create / Edit Modal with Interactive Map Coordinate Picker */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Location: ${editing.name}` : 'Create Charging Location'}
        description="Search for an address or click the map to set the site coordinates."
        size="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Unique Site ID"
              required
              value={form.siteId}
              onChange={(e) => setForm({ ...form, siteId: e.target.value.toUpperCase() })}
              placeholder="BLR-HUB-09"
            />
            <Input
              label="Location Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Koramangala Fast Plaza"
            />
            <Select
              label="Access Type"
              value={form.accessType}
              onChange={(e) => setForm({ ...form, accessType: e.target.value })}
            >
              <option value="Public">Public</option>
              <option value="Private">Private</option>
              <option value="Restricted">Restricted</option>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Country"
              required
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
            />
            <Input
              label="State"
              required
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
            />
            <Input
              label="City"
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
            <Input
              label="Postal Code"
              required
              value={form.postalCode}
              onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
            />
          </div>

          <Input
            label="Full Street Address"
            required
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />

          <div className="space-y-2">
            <label
              htmlFor="location-place-search"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Search for a place to set coordinates
            </label>
            <div className="flex gap-2">
              <input
                id="location-place-search"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void searchPlaces();
                  }
                }}
                placeholder="Search a street address, business, or landmark"
                className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm focus:border-teal-500 focus:outline-none"
              />
              <Button
                type="button"
                variant="outline"
                loading={isSearchingPlaces}
                disabled={!placeQuery.trim()}
                onClick={() => void searchPlaces()}
              >
                <Search className="h-4 w-4" /> Search
              </Button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Search results provided by{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="text-teal-600 hover:underline"
              >
                OpenStreetMap contributors
              </a>
              .
            </p>
            {placeSearchError && <p className="text-xs text-rose-500">{placeSearchError}</p>}
            {placeResults.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {placeResults.map((result) => (
                  <button
                    key={result.place_id}
                    type="button"
                    onClick={() => selectPlace(result)}
                    className="flex w-full items-start gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 text-left text-xs last:border-b-0 hover:bg-[var(--bg-elevated)]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                    <span>{result.display_name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Latitude"
              type="number"
              step="0.00001"
              required
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })}
            />
            <Input
              label="Longitude"
              type="number"
              step="0.00001"
              required
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })}
            />
            <Input
              label="Grid Capacity (kW)"
              type="number"
              value={form.gridCapacityKw}
              onChange={(e) => setForm({ ...form, gridCapacityKw: Number(e.target.value) })}
            />
            <Input
              label="Solar Capacity (kW)"
              type="number"
              value={form.solarCapacityKw}
              onChange={(e) => setForm({ ...form, solarCapacityKw: Number(e.target.value) })}
            />
          </div>

          <NetworkMap
            locations={[
              {
                _id: 'preview',
                siteId: form.siteId || 'NEW',
                name: form.name || 'Selected Pin',
                country: form.country,
                state: form.state,
                city: form.city,
                postalCode: form.postalCode,
                address: form.address,
                latitude: Number(form.latitude),
                longitude: Number(form.longitude),
                parkingCapacity: Number(form.parkingCapacity),
                amenities: [],
                accessType: form.accessType as any,
                status: form.status as any,
                gridCapacityKw: Number(form.gridCapacityKw),
                solarCapacityKw: Number(form.solarCapacityKw),
              },
            ]}
            onPickCoordinates={(lat, lng) => setForm((f) => ({ ...f, latitude: lat, longitude: lng }))}
            heightClass="h-52"
          />

          <div className="grid gap-3 sm:grid-cols-4">
            <Input
              label="Contact Person"
              value={form.contactPerson}
              onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
            />
            <Input
              label="Contact Phone"
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
            />
            <Input
              label="Parking Bays"
              type="number"
              value={form.parkingCapacity}
              onChange={(e) => setForm({ ...form, parkingCapacity: Number(e.target.value) })}
            />
            <Select
              label="Site Status"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="Active">Active</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Inactive">Inactive</option>
            </Select>
          </div>

          <Input
            label="Site Amenities (comma separated)"
            value={form.amenities}
            onChange={(e) => setForm({ ...form, amenities: e.target.value })}
          />

          {saveMutation.isError && (
            <p className="text-xs text-rose-500">{(saveMutation.error as Error).message}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Location'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Location Detail Drawer */}
      <Drawer
        open={Boolean(drawerLoc)}
        onClose={() => setDrawerLoc(null)}
        title={drawerLoc?.name || ''}
        subtitle={drawerLoc ? `${drawerLoc.siteId} • ${drawerLoc.city}, ${drawerLoc.state}` : ''}
      >
        {drawerLoc && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <StatusBadge status={drawerLoc.status} />
              <a
                href={`https://www.openstreetmap.org/?mlat=${drawerLoc.latitude}&mlon=${drawerLoc.longitude}#map=16/${drawerLoc.latitude}/${drawerLoc.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" /> OpenStreetMap
              </a>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-subtle)] p-4 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Address</p>
                <p className="mt-0.5 font-medium">{drawerLoc.address}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Site Contact</p>
                <p className="mt-0.5 font-medium">
                  {drawerLoc.contactPerson || '—'} ({drawerLoc.contactPhone || '—'})
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Grid / Solar Capacity</p>
                <p className="mt-0.5 font-mono">
                  {drawerLoc.gridCapacityKw} kW / {drawerLoc.solarCapacityKw} kW
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Parking & Access</p>
                <p className="mt-0.5">
                  {drawerLoc.parkingCapacity} bays &bull; {drawerLoc.accessType}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Amenities
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(drawerLoc.amenities || []).map((a) => (
                  <Badge key={a} variant="neutral">
                    {a}
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Installed Chargers ({detailQuery.data?.chargers?.length ?? 0})
              </h4>
              <div className="space-y-2">
                {(detailQuery.data?.chargers || []).map((ch: any) => (
                  <div
                    key={ch._id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                  >
                    <div>
                      <p className="font-medium">{ch.name}</p>
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                        {ch.chargerId} &bull; {ch.chargerType} {ch.maxPowerKw} kW &bull; OCPP{' '}
                        {ch.ocppVersion}
                      </p>
                    </div>
                    <StatusBadge status={ch.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
        title="Delete Location"
        description={`Are you sure you want to delete '${deleteTarget?.name}'? Locations with active chargers cannot be deleted.`}
        confirmText="Delete Location"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
