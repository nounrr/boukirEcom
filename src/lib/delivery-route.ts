/**
 * The road left between the delivery truck and the customer, drawn on the tracking page.
 * Google's directions are used when the site's Maps key allows them; otherwise the page draws a dashed straight line.
 */
export type LatLng = { lat: number; lng: number };
export type RemainingRoute = { path: [number, number][]; distance_km: number; eta_minutes: number };

type DirectionsLeg = { distance?: { value: number }; duration?: { value: number } };
type DirectionsResult = { routes: { overview_path: { lat: () => number; lng: () => number }[]; legs: DirectionsLeg[] }[] };
type MapsWithDirections = {
  maps: {
    Map?: unknown;
    DirectionsService: new () => { route: (request: Record<string, unknown>) => Promise<DirectionsResult> };
  };
};

const KEY = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '').trim();
let loading: Promise<MapsWithDirections> | null = null;

/** Loads the Maps JavaScript API, or reuses it when another part of the site already loaded it. */
function loadMaps(): Promise<MapsWithDirections> {
  const w = window as unknown as { google?: MapsWithDirections; __boukirRouteInit?: () => void };
  if (w.google?.maps?.DirectionsService) return Promise.resolve(w.google);
  if (!KEY) return Promise.reject(new Error('Google Maps non configuré'));
  if (loading) return loading;
  loading = new Promise<MapsWithDirections>((resolve, reject) => {
    const fail = () => {
      loading = null;
      reject(new Error('Google Maps indisponible'));
    };
    const timeout = window.setTimeout(fail, 20000);
    w.__boukirRouteInit = () => {
      window.clearTimeout(timeout);
      if (w.google?.maps?.DirectionsService) resolve(w.google);
      else fail();
    };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(KEY)}&v=weekly&language=fr&region=MA&loading=async&callback=__boukirRouteInit`;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** The driving route from the truck to the customer, or null when Google refuses or finds none. */
export async function remainingRoute(origin: LatLng, destination: LatLng): Promise<RemainingRoute | null> {
  try {
    const google = await loadMaps();
    const result = await new google.maps.DirectionsService().route({ origin, destination, travelMode: 'DRIVING', region: 'MA' });
    const route = result.routes[0];
    if (!route?.overview_path?.length) return null;
    const leg = route.legs[0] ?? {};
    return {
      path: route.overview_path.map((p) => [p.lat(), p.lng()] as [number, number]),
      distance_km: Math.round((leg.distance?.value ?? 0) / 100) / 10,
      eta_minutes: Math.max(1, Math.round((leg.duration?.value ?? 0) / 60)),
    };
  } catch {
    return null;
  }
}

const distanceM = (a: LatLng, b: LatLng) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * A new route is asked for when the truck has moved 200 m or more since the last one, or after 3 minutes: the page
 * refreshes every 15 s, and asking Google each time would cost for nothing.
 */
export function routeIsStale(last: { from: LatLng; at: number } | null, from: LatLng, now: number): boolean {
  if (!last) return true;
  return distanceM(last.from, from) >= 200 || now - last.at >= 3 * 60000;
}
