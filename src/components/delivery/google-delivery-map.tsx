"use client";

import { useEffect, useRef, useState } from 'react';

/**
 * The delivery on Google Maps, like a ride app: the truck, the customer's address, the road left between them as a
 * thick blue line, and the time left in a chip on the map. Frames truck and address together until the customer
 * moves the map. Calls onFail when Google is not available (no key, refused key, no network), so the caller can show
 * the OpenStreetMap version instead.
 */
export type TrackPoint = { label: string; lat: number; lng: number; color: string; kind?: 'truck' | 'home' };

type LatLngLiteral = { lat: number; lng: number };
type GMap = {
  fitBounds: (b: unknown, padding?: number | Record<string, number>) => void;
  getZoom: () => number | undefined;
  setZoom: (z: number) => void;
  addListener: (name: string, fn: () => void) => void;
};
type GOverlay = { setMap: (m: GMap | null) => void };
type Maps = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => GMap;
  Marker: new (opts: Record<string, unknown>) => GOverlay;
  Polyline: new (opts: Record<string, unknown>) => GOverlay;
  LatLngBounds: new () => { extend: (p: LatLngLiteral) => void };
  Point: new (x: number, y: number) => unknown;
  Size: new (w: number, h: number) => unknown;
};

const KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
let loading: Promise<Maps> | null = null;
let refused = false;
const refusedListeners = new Set<() => void>();

export const hasGoogleMapsKey = () => KEY !== '' && !refused;

/** Loads the Maps JavaScript API once, or reuses it when another part of the site already did. */
function loadMaps(): Promise<Maps> {
  const w = window as unknown as { google?: { maps?: Maps }; __boukirTrackInit?: () => void; gm_authFailure?: () => void };
  if (w.google?.maps?.Map && w.google.maps.Polyline) return Promise.resolve(w.google.maps);
  if (!KEY || refused) return Promise.reject(new Error('Google Maps indisponible'));
  if (loading) return loading;
  const previous = w.gm_authFailure;
  w.gm_authFailure = () => {
    refused = true;
    refusedListeners.forEach((fn) => fn());
    previous?.();
  };
  loading = new Promise<Maps>((resolve, reject) => {
    const fail = () => {
      loading = null;
      reject(new Error('Google Maps indisponible'));
    };
    if (document.querySelector('script[src*="maps.googleapis.com/maps/api/js"]')) {
      // Another map of the site is loading the script: wait for it (20 s at most).
      let tries = 0;
      const timer = window.setInterval(() => {
        tries += 1;
        if (w.google?.maps?.Map) {
          window.clearInterval(timer);
          resolve(w.google.maps);
        } else if (tries > 80) {
          window.clearInterval(timer);
          fail();
        }
      }, 250);
      return;
    }
    const timeout = window.setTimeout(fail, 20000);
    w.__boukirTrackInit = () => {
      window.clearTimeout(timeout);
      if (w.google?.maps?.Map) resolve(w.google.maps);
      else fail();
    };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&language=fr&region=MA&loading=async&callback=__boukirTrackInit`;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

const svgUrl = (svg: string) => `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
/** The truck: a dark round badge with a white truck, like a ride app's car. */
const truckIcon = (color: string) =>
  svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="${color}" stroke="#fff" stroke-width="4"/><g transform="translate(11 13)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1 3h15v13H1z"/><path d="M16 8h5l4 4v4h-9z"/><circle cx="6" cy="18" r="2.6" fill="${color}"/><circle cx="20" cy="18" r="2.6" fill="${color}"/></g></svg>`);
/** The customer's address: an orange map pin. */
const homeIcon = (color: string) =>
  svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="52" viewBox="0 0 40 52"><path d="M20 2C10 2 2 10 2 20c0 13 18 30 18 30s18-17 18-30C38 10 30 2 20 2z" fill="${color}" stroke="#fff" stroke-width="3"/><circle cx="20" cy="20" r="7" fill="#fff"/></svg>`);

export function GoogleDeliveryMap({
  points,
  route,
  dashed,
  eta,
  onFail,
}: {
  points: TrackPoint[];
  route: [number, number][];
  dashed: boolean;
  /** "12 min · 4,2 km": shown in a chip on the map. */
  eta?: string | null;
  onFail: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<GMap | null>(null);
  const maps = useRef<Maps | null>(null);
  const drawn = useRef<GOverlay[]>([]);
  const userMoved = useRef(false);
  const [ready, setReady] = useState(false);
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);

  useEffect(() => {
    let alive = true;
    const onRefused = () => fail.current();
    refusedListeners.add(onRefused);
    loadMaps()
      .then((m) => {
        if (!alive || !box.current) return;
        maps.current = m;
        const g = new m.Map(box.current, {
          center: { lat: 35.7595, lng: -5.834 },
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          fullscreenControl: true,
          gestureHandling: 'cooperative',
          clickableIcons: false,
        });
        g.addListener('dragstart', () => (userMoved.current = true));
        map.current = g;
        setReady(true);
      })
      .catch(() => alive && fail.current());
    return () => {
      alive = false;
      refusedListeners.delete(onRefused);
    };
  }, []);

  const payload = JSON.stringify({ points, route, dashed });
  useEffect(() => {
    const m = maps.current;
    const g = map.current;
    if (!ready || !m || !g) return;
    const { points: pts, route: line, dashed: isDashed } = JSON.parse(payload) as { points: TrackPoint[]; route: [number, number][]; dashed: boolean };
    drawn.current.forEach((o) => o.setMap(null));
    drawn.current = [];
    const bounds = new m.LatLngBounds();
    let count = 0;
    const path = line.map(([lat, lng]) => ({ lat, lng }));
    if (path.length > 1) {
      if (isDashed) {
        drawn.current.push(
          new m.Polyline({
            map: g,
            path,
            strokeOpacity: 0,
            icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#2563eb', scale: 3 }, offset: '0', repeat: '14px' }],
          }),
        );
      } else {
        // A white edge under the blue road keeps it readable on any background.
        drawn.current.push(new m.Polyline({ map: g, path, strokeColor: '#ffffff', strokeOpacity: 1, strokeWeight: 10, zIndex: 1 }));
        drawn.current.push(new m.Polyline({ map: g, path, strokeColor: '#1d4ed8', strokeOpacity: 1, strokeWeight: 6, zIndex: 2 }));
      }
      path.forEach((p) => bounds.extend(p));
      count += path.length;
    }
    for (const p of pts) {
      const truck = p.kind === 'truck';
      drawn.current.push(
        new m.Marker({
          map: g,
          position: { lat: p.lat, lng: p.lng },
          title: p.label,
          zIndex: truck ? 20 : 10,
          icon: truck
            ? { url: truckIcon(p.color), scaledSize: new m.Size(44, 44), anchor: new m.Point(22, 22) }
            : { url: homeIcon(p.color), scaledSize: new m.Size(34, 44), anchor: new m.Point(17, 44) },
        }),
      );
      bounds.extend({ lat: p.lat, lng: p.lng });
      count += 1;
    }
    // Truck and address stay in view, until the customer moves the map themself.
    if (count && !userMoved.current) {
      g.fitBounds(bounds, { top: 60, right: 40, bottom: 40, left: 40 });
      if (count === 1) g.setZoom(15);
    }
  }, [ready, payload]);

  return (
    <div className="relative h-80 w-full overflow-hidden rounded-2xl border border-border sm:h-96">
      <div ref={box} className="h-full w-full bg-muted" role="application" aria-label="Carte de la livraison" />
      {eta && (
        <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#111827] px-3.5 py-1.5 text-sm font-bold text-white shadow-lg">
          {eta}
        </div>
      )}
    </div>
  );
}
