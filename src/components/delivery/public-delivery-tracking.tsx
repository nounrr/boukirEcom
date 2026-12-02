"use client";

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, MapPin, Navigation, Package, Truck } from 'lucide-react';
import { DeliveryTrackingError, etaLabel, readDeliveryTracking, sinceLabel, type DeliveryArrival, type DeliveryTracking } from '@/lib/delivery-tracking';
import { GoogleDeliveryMap, hasGoogleMapsKey } from '@/components/delivery/google-delivery-map';
import { remainingRoute, routeIsStale, type LatLng, type RemainingRoute } from '@/lib/delivery-route';

const REFRESH_MS = 15000;
const clock = (d: Date) => d.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' });

type MapPoint = { label: string; lat: number; lng: number; color: string; kind?: 'truck' | 'home' };

/* OpenStreetMap (Leaflet) in a frame, no key needed: loaded once, the points are then sent by message. */
const MAP_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{height:100%;margin:0}.tag{background:#111827;color:#fff;border:0;border-radius:8px;padding:2px 6px;font:600 11px system-ui,sans-serif;box-shadow:none}.tag:before{display:none}</style>
</head><body><div id="map"></div><script>
var map = L.map('map').setView([35.7595, -5.834], 12), layer = L.layerGroup().addTo(map), userMoved = false;
map.on('dragstart', function () { userMoved = true; });
map.getContainer().addEventListener('wheel', function () { userMoved = true; }, { passive: true });
var lastBounds = null;
// The frame can still be 0 px wide when the first points arrive: frame again once it has its real size.
function frame() {
  if (userMoved || !lastBounds) return;
  map.invalidateSize();
  var size = map.getSize();
  if (!size.x || !size.y) return setTimeout(frame, 150);
  map.fitBounds(L.latLngBounds(lastBounds), { padding: [50, 50], maxZoom: 16 });
}
window.addEventListener('resize', frame);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
window.addEventListener('message', function (e) {
  var d = e.data; if (!d || !d.deliveryMap) return;
  layer.clearLayers(); var bounds = [];
  // The road left to the customer (Google), or a dashed straight line when no road is known.
  if (d.route && d.route.length > 1) {
    L.polyline(d.route, d.dashed ? { color: '#2563eb', weight: 3, opacity: 0.8, dashArray: '6 8' } : { color: '#2563eb', weight: 5, opacity: 0.85 }).addTo(layer);
    bounds = bounds.concat(d.route);
  }
  d.points.forEach(function (p) {
    L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', weight: 2, fillColor: p.color, fillOpacity: 1 }).addTo(layer)
      .bindTooltip(document.createTextNode(p.label), { permanent: true, direction: 'top', className: 'tag', offset: [0, -8] });
    bounds.push([p.lat, p.lng]);
  });
  // Keep the truck and the customer in view, until the customer moves the map themself.
  if (bounds.length) { lastBounds = bounds; frame(); }
});
parent.postMessage({ deliveryMapReady: true }, '*');
</script></body></html>`;

export type { MapPoint };

/**
 * The truck, the delivery point and the road between them with the time left: on Google Maps when the site has its
 * key, on OpenStreetMap otherwise (or when Google refuses).
 */
export function DeliveryMap({ points, route, dashed, eta }: { points: MapPoint[]; route: [number, number][]; dashed: boolean; eta?: string | null }) {
  const [google, setGoogle] = useState(hasGoogleMapsKey);
  if (google) return <GoogleDeliveryMap points={points} route={route} dashed={dashed} eta={eta} onFail={() => setGoogle(false)} />;
  return (
    <div className="relative">
      <OsmDeliveryMap points={points} route={route} dashed={dashed} />
      {eta && <div className="pointer-events-none absolute left-12 top-3 rounded-full bg-[#111827] px-3.5 py-1.5 text-sm font-bold text-white shadow-lg">{eta}</div>}
    </div>
  );
}

/** The OpenStreetMap version (no key needed). */
function OsmDeliveryMap({ points, route, dashed }: { points: MapPoint[]; route: [number, number][]; dashed: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const payload = JSON.stringify({ points, route, dashed });
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && (e.data as { deliveryMapReady?: boolean })?.deliveryMapReady) setReady(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ deliveryMap: true, ...JSON.parse(payload) }, '*');
  }, [ready, payload]);
  return <iframe ref={frame} title="Carte de la livraison" srcDoc={MAP_PAGE} className="h-80 w-full rounded-2xl border border-border sm:h-96" />;
}

/** The customer's tracking page: where the truck is, the delivery point, time and distance left; refreshed live. */
export default function PublicDeliveryTracking({ token }: { token: string }) {
  const [data, setData] = useState<DeliveryTracking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  // The road left to the customer, asked again when the truck has moved enough (see routeIsStale).
  const [road, setRoad] = useState<(RemainingRoute & { from: LatLng; at: number }) | null>(null);
  const roadRef = useRef(road);
  useEffect(() => {
    roadRef.current = road;
  }, [road]);

  const live = data?.state === 'on_the_way' && data.position?.live && data.destination ? data : null;
  const from = live?.position ? { lat: live.position.latitude, lng: live.position.longitude } : null;
  const to = live?.destination ?? null;
  // The server already sends the road (OSRM): Google is only asked when it could not.
  const serverRoute = data?.state === 'on_the_way' ? data.route ?? null : null;
  useEffect(() => {
    if (!from || !to || !checkedAt || serverRoute) return;
    const now = checkedAt.getTime();
    const last = roadRef.current;
    if (!routeIsStale(last ? { from: last.from, at: last.at } : null, from, now)) return;
    let alive = true;
    void remainingRoute(from, to).then((found) => {
      if (alive) setRoad(found ? { ...found, from, at: now } : null);
    });
    return () => {
      alive = false;
    };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, checkedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const load = async () => {
      try {
        const body = await readDeliveryTracking(token, controller.signal);
        if (!alive) return;
        setError(null);
        setData(body);
        setCheckedAt(new Date());
        // Nothing left to follow once the delivery is over.
        if (body.state === 'on_the_way') timer = setTimeout(load, REFRESH_MS);
      } catch (err) {
        if (!alive) return;
        if (err instanceof DeliveryTrackingError && err.status === 404) return setError(err.message);
        setError('Connexion impossible, nouvel essai dans quelques secondes…');
        timer = setTimeout(load, REFRESH_MS);
      }
    };
    void load();
    return () => {
      alive = false;
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [token]);

  // Google's road distance and time when known, else the server's estimate.
  const arrival: DeliveryArrival | null =
    serverRoute ? (data?.state === 'on_the_way' ? data.arrival : null)
    : data?.state === 'on_the_way' && data.arrival && road && from
      ? { ...data.arrival, distance_km: road.distance_km, eta_minutes: road.eta_minutes, eta_range: [Math.max(1, road.eta_minutes - 2), road.eta_minutes + 5] }
      : data?.state === 'on_the_way' ? data.arrival : null;
  const routeLine: [number, number][] = serverRoute && from ? [[from.lat, from.lng], ...serverRoute.path] : road && from ? [[from.lat, from.lng], ...road.path] : from && to ? [[from.lat, from.lng], [to.lat, to.lng]] : [];
  const points: MapPoint[] = [];
  if (data?.state === 'on_the_way') {
    if (data.destination) points.push({ label: 'Votre adresse', lat: data.destination.lat, lng: data.destination.lng, color: '#f97316', kind: 'home' });
    if (data.position) points.push({ label: 'Livreur', lat: data.position.latitude, lng: data.position.longitude, color: data.position.live ? '#111827' : '#64748b', kind: 'truck' });
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><Truck size={22} aria-hidden="true" /></span>
          <div>
            <h1 className="text-xl font-bold">Suivi de votre livraison</h1>
            {data && <p className="text-sm text-muted-foreground">Bon {data.numero}</p>}
          </div>
        </header>

        {error && !data && <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm">{error}</p>}
        {!data && !error && <p className="text-sm text-muted-foreground">Chargement…</p>}

        {data?.state === 'shipping' && (
          <section className="rounded-2xl border border-border bg-card p-6 text-center">
            <Package className="mx-auto mb-2 text-primary" size={36} aria-hidden="true" />
            <p className="font-semibold">Votre commande est expédiée{data.carrier ? ` par ${data.carrier}` : ' par transporteur'}.</p>
            <p className="mt-1 text-sm text-muted-foreground">Le suivi en direct du véhicule n’est disponible que pour les livraisons effectuées par Boukir.</p>
          </section>
        )}

        {data?.state === 'ended' && (
          <section className="rounded-2xl border border-border bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto mb-2 text-emerald-600" size={36} aria-hidden="true" />
            <p className="font-semibold">{data.delivered ? 'Votre livraison a été effectuée.' : 'Cette tournée de livraison est terminée.'}</p>
            <p className="mt-1 text-sm text-muted-foreground">Le suivi n’est plus disponible pour ce lien.</p>
          </section>
        )}

        {data?.state === 'on_the_way' && (
          <>
            <section className="grid grid-cols-2 gap-3" aria-live="polite">
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 size={14} aria-hidden="true" /> Temps restant estimé</p>
                <p className="mt-1 text-2xl font-bold text-primary">{etaLabel(arrival)}</p>
                {arrival && !arrival.nearby && (
                  <p className="text-xs text-muted-foreground">
                    entre {arrival.eta_range[0]} et {arrival.eta_range[1]} min {checkedAt ? ` · vers ${clock(new Date(checkedAt.getTime() + arrival.eta_minutes * 60000))}` : ''}
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Navigation size={14} aria-hidden="true" /> Distance restante</p>
                <p className="mt-1 text-2xl font-bold">{arrival ? `${arrival.distance_km.toLocaleString('fr-FR')} km` : '—'}</p>
                <p className="text-xs text-muted-foreground">{serverRoute || road ? 'par la route' : 'estimation'}</p>
              </div>
            </section>
            {!data.destination && (
              <p className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                Votre point de livraison n’est pas encore localisé : le temps restant s’affichera dès qu’il le sera.
              </p>
            )}
            {!data.position?.live && (
              <p className="rounded-2xl border border-border bg-card p-3 text-sm text-muted-foreground">
                {data.position ? 'Position du véhicule momentanément indisponible : dernière position connue affichée.' : 'Position du véhicule en attente du GPS.'}
              </p>
            )}
            {points.length > 0 && <DeliveryMap points={points} route={routeLine} dashed={!road && !serverRoute} eta={arrival ? (arrival.nearby ? 'Tout proche' : `~${arrival.eta_minutes} min · ${arrival.distance_km.toLocaleString('fr-FR')} km`) : null} />}
            <section className="space-y-1 rounded-2xl border border-border bg-card p-4 text-sm">
              <p className="flex items-center gap-2"><Truck size={15} className="text-muted-foreground" aria-hidden="true" /> {sinceLabel(data.started_minutes) ? `En route depuis ${sinceLabel(data.started_minutes)}` : 'En route'}{data.vehicule ? ` · ${data.vehicule}` : ''}{data.chauffeur ? ` · livreur : ${data.chauffeur}` : ''}</p>
              <p className="flex items-center gap-2"><MapPin size={15} className="text-muted-foreground" aria-hidden="true" /> Mise à jour automatique{checkedAt ? ` · ${clock(checkedAt)}` : ''}</p>
              {error && <p className="text-xs text-amber-700">{error}</p>}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
