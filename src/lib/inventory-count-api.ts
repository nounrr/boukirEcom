import { API_CONFIG } from './api-config';
export interface InventoryCountProduct { product_id: number; variant_id: number | null; entity_key: string; designation: string; variant_name: string | null; reference: string; image_url: string | null; kind: 'product' | 'variant'; }
export interface InventoryCountSession { id: number; title: string; }
export interface InventoryCountSubmission { product_id: number; variant_id: number | null; quantity: string; request_key: string; unit_id?: number | null; }
/** A unit the product can be counted in; `id` null is the product's base unit, `factor` base units per unit. */
export interface InventoryCountUnit { id: number | null; name: string; factor: number; }
export class InventoryCountError extends Error { constructor(message: string, public status: number) { super(message); } }
async function request<T>(token: string, path: string, init: RequestInit = {}, employeeToken?: string): Promise<T> {
 const response = await fetch(`${API_CONFIG.BASE_URL}/api/inventory-count/public/${encodeURIComponent(token)}${path}`, { ...init, cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json', ...(employeeToken ? { Authorization: `Bearer ${employeeToken}` } : {}), ...init.headers } });
 const body = await response.json().catch(() => ({}));
 if (!response.ok) throw new InventoryCountError(body.message || 'Connexion impossible. Réessayez.', response.status);
 return body as T;
}
export const loginInventoryCount = (token: string, cin: string, password: string) =>
 request<{ token: string; name: string }>(token, '/login', { method: 'POST', body: JSON.stringify({ cin, password }) });
export const readInventoryCountSession = (token: string, employeeToken: string, signal?: AbortSignal) => request<{ session: InventoryCountSession }>(token, '', { signal }, employeeToken);
export const searchInventoryCountProducts = (token: string, employeeToken: string, q: string, page = 1, signal?: AbortSignal) => request<{ items: InventoryCountProduct[]; pagination: { page: number; limit: number; total: number } }>(token, `/products?q=${encodeURIComponent(q)}&page=${page}`, { signal }, employeeToken);
export const readInventoryCountUnits = (token: string, employeeToken: string, productId: number, signal?: AbortSignal) => request<{ base_unit: string; units: InventoryCountUnit[] }>(token, `/products/${productId}/units`, { signal }, employeeToken);
export const submitInventoryCount = (token: string, employeeToken: string, body: InventoryCountSubmission) => request<{ ok: true; id: number; quantity: number; unit_name: string | null; unit_quantity: number | null; replayed: boolean }>(token, '/entries', { method: 'POST', body: JSON.stringify(body) }, employeeToken);

export interface InventoryCountHistoryEntry extends Omit<InventoryCountProduct, 'image_url' | 'kind'> { id: number; name: string; quantity: number; unit_name: string | null; unit_quantity: number | null; created_at: string; }
export const readInventoryCountHistory = (token: string, employeeToken: string) => request<{ entries: InventoryCountHistoryEntry[] }>(token, '/history', { method: 'POST' }, employeeToken);
export const updateInventoryCount = (token: string, employeeToken: string, id: number, quantity: string) => request<{ ok: true; id: number; quantity: number; unit_quantity: number | null }>(token, `/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }, employeeToken);
export const deleteInventoryCount = (token: string, employeeToken: string, id: number) => request<{ ok: true }>(token, `/entries/${id}`, { method: 'DELETE' }, employeeToken);
