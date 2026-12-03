import { API_CONFIG } from './api-config';

/** A delivery's tracking link, sent by the back office to the customer: "<id>-<signature>". */
export const DELIVERY_TOKEN = /^[1-9]\d{0,9}-[A-Za-z0-9_-]{43}$/;
export const isDeliveryToken = (token: string) => DELIVERY_TOKEN.test(token);

export type DeliveryArrival = { distance_km: number; eta_minutes: number; eta_range: [number, number]; nearby: boolean };
export type DeliveryTracking =
  | { state: 'ended'; numero: string; delivered: boolean }
  /** Sent by a carrier (out of town…): no truck of ours to follow. */
  | { state: 'shipping'; numero: string; carrier: string | null }
  | {
      state: 'on_the_way';
      numero: string;
      started_at: string;
      started_minutes?: number | null;
      vehicule: string | null;
      chauffeur: string | null;
      position: { latitude: number; longitude: number; vitesse_kmh: number | null; recorded_at: string; live: boolean } | null;
      destination: { lat: number; lng: number } | null;
      /** The road left from the truck to the customer, computed by the server (null: draw a straight line). */
      route?: { path: [number, number][]; distance_km: number; eta_minutes: number } | null;
      arrival: DeliveryArrival | null;
    };

export class DeliveryTrackingError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function readDeliveryTracking(token: string, signal?: AbortSignal): Promise<DeliveryTracking> {
  const response = await fetch(`${API_CONFIG.BASE_URL}/api/delivery-tracking/public/${encodeURIComponent(token)}`, {
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new DeliveryTrackingError(body?.message || 'Lien de suivi invalide.', response.status);
  return body as DeliveryTracking;
}

/** "~25 min" while far, "Il arrive" at the door, "—" without an estimate. */
export function etaLabel(arrival: DeliveryArrival | null): string {
  if (!arrival) return '—';
  return arrival.nearby ? 'Il arrive' : `~${arrival.eta_minutes} min`;
}

/** "5 min", "1 h 20" — how long the truck has been on the road. */
export function sinceLabel(minutes: number | null | undefined): string | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return null;
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}
