"use client";

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, MapPin, Navigation, Truck } from 'lucide-react';
import { DeliveryTrackingError, etaLabel, readDeliveryTracking, sinceLabel, type DeliveryTracking } from '@/lib/delivery-tracking';

const REFRESH_MS = 15000;
const clock = (d: Date) => d.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' });

type MapPoint = { label: string; lat: number; lng: number; color: string };

/* OpenStreetMap (Leaflet) in a frame, no key needed: loaded once, the points are then sent by message. */
const MAP_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{height:100%;margin:0}.tag{background:#111827;color:#fff;border:0;border-radius:8px;padding:2px 6px;font:600 11px system-ui,sans-serif;box-shadow:none}.tag:before{display:none}</style>
</head><body><div id="map"></div><script>
var map = L.map('map').setView([35.7595, -5.834], 12), layer = L.layerGroup().addTo(map), framed = false;
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
window.addEventListener('message', function (e) {
  var d = e.data; if (!d || !d.deliveryMap) return;
  layer.clearLayers(); var bounds = [];
  d.points.forEach(function (p) {
    L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', weight: 2, fillColor: p.color, fillOpacity: 1 }).addTo(layer)
      .bindTooltip(document.createTextNode(p.label), { permanent: true, direction: 'top', className: 'tag', offset: [0, -8] });
    bounds.push([p.lat, p.lng]);
  });
  if (!framed && bounds.length) { framed = true; map.fitBounds(L.latLngBounds(bounds), { padding: [50, 50], maxZoom: 16 }); }
});
parent.postMessage({ deliveryMapReady: true }, '*');
</script></body></html>`;

function DeliveryMap({ points }: { points: MapPoint[] }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const payload = JSON.stringify(points);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && (e.data as { deliveryMapReady?: boolean })?.deliveryMapReady) setReady(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ deliveryMap: true, points: JSON.parse(payload) }, '*');
  }, [ready, payload]);
  return <iframe ref={frame} title="Carte de la livraison" srcDoc={MAP_PAGE} className="h-80 w-full rounded-2xl border border-border sm:h-96" />;
}

/** The customer's tracking page: where the truck is, the delivery point, time and distance left; refreshed live. */
export default function PublicDeliveryTracking({ token }: { token: string }) {
  const [data, setData] = useState<DeliveryTracking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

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

  const points: MapPoint[] = [];
  if (data?.state === 'on_the_way') {
    if (data.destination) points.push({ label: 'Votre adresse', lat: data.destination.lat, lng: data.destination.lng, color: '#f97316' });
    if (data.position) points.push({ label: 'Livreur', lat: data.position.latitude, lng: data.position.longitude, color: data.position.live ? '#2563eb' : '#64748b' });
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
                <p className="mt-1 text-2xl font-bold text-primary">{etaLabel(data.arrival)}</p>
                {data.arrival && !data.arrival.nearby && (
                  <p className="text-xs text-muted-foreground">
                    entre {data.arrival.eta_range[0]} et {data.arrival.eta_range[1]} min {checkedAt ? ` · vers ${clock(new Date(checkedAt.getTime() + data.arrival.eta_minutes * 60000))}` : ''}
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Navigation size={14} aria-hidden="true" /> Distance restante</p>
                <p className="mt-1 text-2xl font-bold">{data.arrival ? `${data.arrival.distance_km.toLocaleString('fr-FR')} km` : '—'}</p>
                <p className="text-xs text-muted-foreground">par la route, estimation</p>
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
            {points.length > 0 && <DeliveryMap points={points} />}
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
