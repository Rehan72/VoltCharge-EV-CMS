import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LocationItem } from '@/types';

interface NetworkMapProps {
  locations: LocationItem[];
  selectedLocationId?: string | null;
  onSelectLocation?: (location: LocationItem) => void;
  onPickCoordinates?: (lat: number, lng: number) => void;
  userCoords?: { lat: number; lng: number } | null;
  heightClass?: string;
}

export function NetworkMap({
  locations,
  selectedLocationId,
  onSelectLocation,
  onPickCoordinates,
  userCoords,
  heightClass = 'h-[420px]',
}: NetworkMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const fittedLocationsRef = useRef('');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      locations.length > 0
        ? [locations[0].latitude, locations[0].longitude]
        : [12.9716, 77.5946];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    if (onPickCoordinates) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onPickCoordinates(
          Math.round(e.latlng.lat * 100000) / 100000,
          Math.round(e.latlng.lng * 100000) / 100000
        );
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!map || !layer) return;

    const renderMarkers = (fitToData = false) => {
      layer.clearLayers();
      const zoom = map.getZoom();
      const bounds: [number, number][] = [];
      const groups = new Map<string, LocationItem[]>();

      locations.forEach((location) => {
        if (typeof location.latitude !== 'number' || typeof location.longitude !== 'number') return;
        bounds.push([location.latitude, location.longitude]);
        const point = map.project([location.latitude, location.longitude], zoom);
        const cell = `${Math.floor(point.x / 56)}:${Math.floor(point.y / 56)}`;
        groups.set(cell, [...(groups.get(cell) || []), location]);
      });

      groups.forEach((group) => {
        const available = group.reduce((sum, location) => sum + (location.stats?.availablePorts ?? 0), 0);
        const total = group.reduce((sum, location) => sum + (location.stats?.totalPorts ?? 0), 0);
        const clusterFaults = group.reduce(
          (sum, location) => sum + (location.stats?.faultedChargers ?? 0) + (location.stats?.faultedPorts ?? 0),
          0
        );
        const center: [number, number] = [
          group.reduce((sum, location) => sum + location.latitude, 0) / group.length,
          group.reduce((sum, location) => sum + location.longitude, 0) / group.length,
        ];

        if (group.length > 1) {
          const cluster = L.marker(center, {
            icon: L.divIcon({
              className: '',
              html: `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;width:56px;height:56px;border:3px solid #fff;border-radius:50%;background:${clusterFaults ? '#e11d48' : '#0d9488'};color:#fff;box-shadow:0 2px 8px #0005;font:600 12px system-ui"><span>${group.length} sites</span><span style="font-size:10px;font-weight:400">${available}/${total} free</span>${clusterFaults ? `<span style="font-size:9px">${clusterFaults} faults</span>` : ''}</div>`,
              iconSize: [56, 56],
              iconAnchor: [28, 28],
            }),
            keyboard: true,
            title: `${group.length} locations, ${available} of ${total} ports available`,
          });
          cluster.on('click', () => {
            map.fitBounds(
              L.latLngBounds(group.map((location) => [location.latitude, location.longitude])),
              { padding: [36, 36], maxZoom: Math.min(18, zoom + 3) }
            );
          });
          cluster.addTo(layer);
          return;
        }

        const location = group[0];
        const selected = location._id === selectedLocationId;
        const faults = (location.stats?.faultedChargers || 0) + (location.stats?.faultedPorts || 0);
        const color =
          faults > 0
            ? '#e11d48'
            : location.status === 'Active'
              ? '#0d9488'
            : location.status === 'Maintenance'
              ? '#d97706'
              : '#64748b';
        const marker = L.marker(center, {
          icon: L.divIcon({
            className: '',
            html: `<span style="display:block;width:${selected ? 20 : 16}px;height:${selected ? 20 : 16}px;border:3px solid ${selected ? '#172033' : '#fff'};border-radius:50%;background:${color};box-shadow:0 1px 5px #0006"></span>`,
            iconSize: [selected ? 20 : 16, selected ? 20 : 16],
            iconAnchor: [selected ? 10 : 8, selected ? 10 : 8],
          }),
          keyboard: true,
          title: `${location.name}, ${location.stats?.availablePorts || 0} of ${location.stats?.totalPorts || 0} ports available${faults ? `, ${faults} faults` : ''}`,
        });
        const tooltip = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = location.name;
        const summary = document.createElement('span');
        summary.textContent = `${location.city} · ${available}/${total} ports free${faults ? ` · ${faults} faults` : ''}`;
        tooltip.append(name, document.createElement('br'), summary);
        marker.bindTooltip(tooltip, { direction: 'top' });
        if (location) marker.on('click', () => onSelectLocation?.(location));
        marker.addTo(layer);
      });

      if (userCoords) {
        bounds.push([userCoords.lat, userCoords.lng]);
        L.circleMarker([userCoords.lat, userCoords.lng], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#0284c7',
          fillOpacity: 1,
        })
          .bindTooltip('Your Location')
          .addTo(layer);
      }

      if (fitToData && bounds.length === 1) map.setView(bounds[0], 13);
      else if (fitToData && bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    };

    const updateClusters = () => renderMarkers();
    const locationSignature = locations.map((location) => location._id).join('|');
    const fitToData = locationSignature !== fittedLocationsRef.current;
    if (fitToData) fittedLocationsRef.current = locationSignature;
    renderMarkers(fitToData);
    map.on('zoomend moveend', updateClusters);
    return () => {
      map.off('zoomend moveend', updateClusters);
    };
  }, [locations, selectedLocationId, onSelectLocation, userCoords]);

  return (
    <div
      ref={containerRef}
      className={`w-full rounded-xl border border-[var(--border-subtle)] z-0 ${heightClass}`}
    />
  );
}
