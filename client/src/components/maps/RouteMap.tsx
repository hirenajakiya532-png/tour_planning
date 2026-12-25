import { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapPoint {
  id: string;
  label: string;
  subtitle?: string;
  lat: number;
  lng: number;
  day?: number;
}

export function RouteMap({
  points,
  drawRoute = false,
  height = '360px',
}: {
  points: MapPoint[];
  drawRoute?: boolean;
  height?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current, {
        center: [22.9734, 78.6569],
        zoom: 5,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(mapRef.current);
    }

    const map = mapRef.current;
    // Remove previous dynamic layers
    map.eachLayer((layer) => {
      if (layer instanceof L.Marker || layer instanceof L.Polyline) {
        map.removeLayer(layer);
      }
    });

    const valid = points.filter(
      (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat !== 0 && p.lng !== 0
    );

    if (valid.length === 0) return;

    const coords: [number, number][] = [];
    valid.forEach((p, idx) => {
      coords.push([p.lat, p.lng]);
      const icon = L.divIcon({
        className: 'tourify-pin',
        html: `<div style="background:#0B1F3A;color:#fff;border:2px solid #F97316;border-radius:9999px;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 4px 12px rgba(0,0,0,.3)">${idx + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([p.lat, p.lng], { icon }).addTo(map);
      const dayText = p.day ? `<div style="color:#F97316;font-weight:700;font-size:11px">Day ${p.day}</div>` : '';
      const subText = p.subtitle ? `<div style="color:#475569;font-size:12px">${p.subtitle}</div>` : '';
      marker.bindPopup(`${dayText}<div style="font-weight:700;color:#0B1F3A">${p.label}</div>${subText}`);
    });

    if (drawRoute && coords.length > 1) {
      L.polyline(coords, {
        color: '#0EA5E9',
        weight: 3.5,
        dashArray: '8, 6',
        opacity: 0.9,
      }).addTo(map);
    }

    if (coords.length === 1) {
      map.setView(coords[0], 11);
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [40, 40] });
    }
  }, [points, drawRoute]);

  useEffect(() => {
    return () => {
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-navy-700"
    />
  );
}
