import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, Navigation, Search, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { infrastructureService } from '@/services/apiServices';
import { formatUtcDate, haversineDistanceKm } from '@/lib/formatters';
import { useAppSelector } from '@/hooks/useAuth';
import { PageHeader } from '@/components/common/CommonBlocks';
import { NetworkMap } from '@/components/maps/NetworkMap';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Primitives';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Drawer } from '@/components/ui/Modal';
import { useDebounce } from '@/hooks/useDebounce';
import type { LocationItem } from '@/types';

export function NetworkMapPage() {
  const navigate = useNavigate();
  const timezone = useAppSelector((state) => state.ui.timezone);
  const socketBackendConfirmed = useAppSelector((state) => state.realtime.socketBackendConfirmed);
  const [search, setSearch] = useState('');
  const [connectorFilter, setConnectorFilter] = useState('');
  const [speedFilter, setSpeedFilter] = useState('');
  const [availabilityOnly, setAvailabilityOnly] = useState(false);
  const [selectedLoc, setSelectedLoc] = useState<LocationItem | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const debouncedSearch = useDebounce(search);

  const mapQuery = useQuery({
    queryKey: ['locations', 'map', debouncedSearch],
    queryFn: () => infrastructureService.listMapLocations({ search: debouncedSearch || undefined }),
    refetchInterval: 60_000,
  });

  const detailQuery = useQuery({
    queryKey: ['location-detail', selectedLoc?._id],
    queryFn: () => infrastructureService.getLocation(selectedLoc!._id),
    enabled: Boolean(selectedLoc?._id),
  });

  const handleUseMyLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setGeoError('Location permission denied or unavailable.')
    );
  };

  const filteredLocations = useMemo(() => {
    const raw: LocationItem[] = mapQuery.data?.items || [];
    return raw.filter((loc) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          loc.name.toLowerCase().includes(q) ||
          loc.city.toLowerCase().includes(q) ||
          loc.address.toLowerCase().includes(q) ||
          loc.postalCode.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (connectorFilter && !(loc.stats?.connectorStandards || []).includes(connectorFilter)) {
        return false;
      }
      if (speedFilter === 'fast' && (loc.stats?.maxPowerKw || 0) < 50) return false;
      if (speedFilter === 'ultra' && (loc.stats?.maxPowerKw || 0) < 150) return false;
      if (availabilityOnly && (loc.stats?.availablePorts || 0) === 0) return false;
      return true;
    });
  }, [mapQuery.data, connectorFilter, speedFilter, availabilityOnly]);

  const availablePorts = filteredLocations.reduce((sum, location) => sum + (location.stats?.availablePorts || 0), 0);
  const totalPorts = filteredLocations.reduce((sum, location) => sum + (location.stats?.totalPorts || 0), 0);
  const faultedChargers = filteredLocations.reduce((sum, location) => sum + (location.stats?.faultedChargers || 0), 0);
  const faultedPorts = filteredLocations.reduce((sum, location) => sum + (location.stats?.faultedPorts || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Charging Network Discovery Map"
        description="Locate public and fleet stations by connector standard, speed, availability, and distance."
        actions={
          <Button variant="outline" onClick={handleUseMyLocation}>
            <LocateFixed className="h-4 w-4 text-teal-600" /> Use Current Location
          </Button>
        }
      />

      {geoError && <p className="text-xs text-amber-600">{geoError}</p>}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs">
        <span className="font-semibold text-[var(--text-primary)]">
          Network availability <span className="ml-1 tabular-nums text-teal-700 dark:text-teal-300">{availablePorts}/{totalPorts}</span>
        </span>
        <span className="text-[var(--text-secondary)]">{mapQuery.data?.total ?? 0} locations</span>
        <span className={faultedChargers + faultedPorts > 0 ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-[var(--text-secondary)]'}>
          {faultedChargers} charger faults · {faultedPorts} port faults
        </span>
        <span className="ml-auto text-[11px] text-[var(--text-muted)]">
          {socketBackendConfirmed ? 'Live updates connected' : 'Polling server snapshot'}
          {mapQuery.isFetching ? ' · syncing' : ''}
          {mapQuery.data?.synchronizedAt ? ` · synced ${formatUtcDate(mapQuery.data.synchronizedAt, timezone, true)} (${timezone})` : ''}
        </span>
      </div>

      {mapQuery.data?.truncated && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Showing the first {mapQuery.data.limit.toLocaleString()} of {mapQuery.data.total.toLocaleString()} locations. Search to narrow the map.
        </p>
      )}

      {mapQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          <span>{(mapQuery.error as Error).message}</span>
          <Button size="sm" variant="outline" onClick={() => mapQuery.refetch()}>Retry</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search locations by city, address, postcode, or name"
            placeholder="Search city, address, postcode..."
            className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          />
        </div>

        <Select
          value={connectorFilter}
          onChange={(e) => setConnectorFilter(e.target.value)}
          className="w-40"
        >
          <option value="">All Connectors</option>
          <option value="CCS2">CCS2</option>
          <option value="CCS1">CCS1</option>
          <option value="Type 2">Type 2</option>
          <option value="CHAdeMO">CHAdeMO</option>
          <option value="GB/T">GB/T</option>
          <option value="NACS">NACS</option>
        </Select>

        <Select
          value={speedFilter}
          onChange={(e) => setSpeedFilter(e.target.value)}
          className="w-44"
        >
          <option value="">Any Charging Speed</option>
          <option value="fast">DC Fast (50+ kW)</option>
          <option value="ultra">Ultra-Fast (150+ kW)</option>
        </Select>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={availabilityOnly}
            onChange={(e) => setAvailabilityOnly(e.target.checked)}
            className="rounded border-[var(--border-subtle)] text-teal-600 focus:ring-teal-500"
          />
          Available ports only
        </label>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          {mapQuery.isLoading ? (
            <div className="flex h-[56vh] min-h-80 max-h-[42rem] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm text-[var(--text-muted)]" role="status">
              Loading live locations…
            </div>
          ) : !mapQuery.isError ? (
            <NetworkMap
              locations={filteredLocations}
              selectedLocationId={selectedLoc?._id}
              onSelectLocation={setSelectedLoc}
              userCoords={userCoords}
              heightClass="h-[56vh] min-h-80 max-h-[42rem]"
            />
          ) : (
            <div className="flex h-[56vh] min-h-80 max-h-[42rem] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm text-[var(--text-muted)]">
              Map data is unavailable.
            </div>
          )}
        </div>

        <Card className="flex h-[56vh] min-h-80 max-h-[42rem] flex-col overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)]">
            Locations ({filteredLocations.length}{mapQuery.data?.truncated ? '+' : ''})
          </div>
          <div className="flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {mapQuery.isLoading ? (
              <p className="p-5 text-center text-xs text-[var(--text-muted)]" role="status">Loading locations…</p>
            ) : filteredLocations.length === 0 ? (
              <p className="p-5 text-center text-xs text-[var(--text-muted)]">No locations match these filters.</p>
            ) : filteredLocations.map((loc) => {
              const dist = userCoords
                ? haversineDistanceKm(userCoords.lat, userCoords.lng, loc.latitude, loc.longitude)
                : null;
              return (
                <button
                  key={loc._id}
                  type="button"
                  onClick={() => setSelectedLoc(loc)}
                  className={`w-full text-left p-4 hover:bg-[var(--bg-elevated)]/60 transition-colors cursor-pointer ${
                    selectedLoc?._id === loc._id ? 'bg-teal-500/8' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{loc.name}</p>
                    <StatusBadge status={loc.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {loc.address}, {loc.city}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge variant="teal">
                      {loc.stats?.availablePorts ?? 0}/{loc.stats?.totalPorts ?? 0} ports free
                    </Badge>
                    <Badge variant="neutral">Up to {loc.stats?.maxPowerKw ?? 0} kW</Badge>
                    {(loc.stats?.faultedChargers || loc.stats?.faultedPorts) ? (
                      <Badge variant="danger">
                        {(loc.stats?.faultedChargers || 0) + (loc.stats?.faultedPorts || 0)} faults
                      </Badge>
                    ) : null}
                    <Badge variant="neutral">
                      Heartbeat {formatUtcDate(loc.stats?.latestHeartbeatAt, timezone, true)} ({timezone})
                    </Badge>
                    {(!loc.stats?.latestHeartbeatAt ||
                      Date.now() - new Date(loc.stats.latestHeartbeatAt).getTime() >
                        (mapQuery.data?.staleAfterSec || 180) * 1000) && (
                      <Badge variant="danger">Stale heartbeat</Badge>
                    )}
                    {dist !== null && <Badge variant="info">{dist} km away</Badge>}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      <Drawer
        open={Boolean(selectedLoc)}
        onClose={() => setSelectedLoc(null)}
        title={selectedLoc?.name || ''}
        subtitle={selectedLoc ? `${selectedLoc.city}, ${selectedLoc.state} • ${selectedLoc.accessType}` : ''}
      >
        {selectedLoc && (
          <div className="space-y-4">
            {detailQuery.isError && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                {(detailQuery.error as Error).message}
              </p>
            )}
            <div className="flex items-center justify-between">
              <StatusBadge status={selectedLoc.status} />
              <div className="flex gap-2">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${selectedLoc.latitude}&mlon=${selectedLoc.longitude}#map=16/${selectedLoc.latitude}/${selectedLoc.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="outline">
                    <Navigation className="h-3.5 w-3.5" /> OpenStreetMap
                  </Button>
                </a>
                <Button size="sm" onClick={() => navigate('/reservations')}>
                  <Zap className="h-3.5 w-3.5" /> Reserve Port
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 text-xs space-y-1">
              <p className="font-medium text-[var(--text-primary)]">{selectedLoc.address}</p>
              <p className="text-[var(--text-muted)]">
                Postal: {selectedLoc.postalCode} &bull; Operator: {selectedLoc.operatorName || 'VoltCharge'}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Connectors at this Location
              </h4>
              {detailQuery.isLoading ? (
                <p className="text-xs text-[var(--text-muted)]">Loading connector details…</p>
              ) : (detailQuery.data?.connectors || []).map((cn: any) => (
                <div
                  key={cn._id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-medium">{cn.portId}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {cn.standard} ({cn.powerType}) &bull; {cn.maxPowerKw} kW
                    </p>
                    {cn.status === 'Faulted' && (
                      <p className="mt-1 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        {cn.errorCode || cn.faultDescription || 'Fault reported'}
                      </p>
                    )}
                  </div>
                  <StatusBadge status={cn.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
