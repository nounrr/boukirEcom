"use client";

import { useEffect, useRef, useState } from 'react';
import { SearchMediaButtons } from '@/components/layout/search-media-buttons';
import type { FormEvent } from 'react';
import { ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Loader2, Package, Search, UserRound } from 'lucide-react';
import { API_CONFIG } from '@/lib/api-config';
import { InventoryCountError, readInventoryCountSession, readInventoryCountUnits, searchInventoryCountProducts, submitInventoryCount, readInventoryCountHistory, updateInventoryCount, deleteInventoryCount } from '@/lib/inventory-count-api';
import type { InventoryCountProduct, InventoryCountSession, InventoryCountUnit } from '@/lib/inventory-count-api';
import { countIntentFor, normalizeCountName, normalizeCountQuantity, normalizeCountCin } from '@/lib/inventory-count-form';
import type { CountIntent } from '@/lib/inventory-count-form';

type SavedCount = { id: number; item: InventoryCountProduct; name: string; quantity: number; at: Date; unitName?: string | null; unitQuantity?: number | null; baseUnit?: string };
const quantityLabel = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
const timeLabel = (date: Date) => date.toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' });
const inputStyle = 'w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition focus:border-foreground focus:ring-2 focus:ring-primary/40 disabled:opacity-50';
const buttonStyle = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-3 text-sm font-semibold text-background transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50';
function messageOf(error: unknown) { return error instanceof Error ? error.message : 'Connexion impossible. Réessayez.'; }
function isUnavailable(error: unknown) { return error instanceof InventoryCountError && [404, 410].includes(error.status); }
function itemTitle(item: InventoryCountProduct) { return item.variant_id ? item.variant_name || `Variante #${item.variant_id}` : item.designation; }
function itemImage(item: InventoryCountProduct) {
  const image = item.image_url;
  if (!image) return undefined;
  if (/^https?:\/\//i.test(image)) return image;
  return image.startsWith('/') ? `${API_CONFIG.BASE_URL}${image}` : undefined;
}
function ProductImage({ item }: { item: InventoryCountProduct }) {
  const image = itemImage(item);
  return <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted text-muted-foreground"><Package size={22} aria-hidden="true" />{image && <img src={image} alt="" referrerPolicy="no-referrer" loading="lazy" className="absolute inset-0 h-full w-full object-contain bg-card" onError={event => { event.currentTarget.hidden = true; }} />}</span>;
}

export default function InventoryCountPage({ token }: { token: string }) {
  const [session, setSession] = useState<InventoryCountSession | null>(null);
  const [sessionError, setSessionError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [draftCin, setDraftCin] = useState('');
  const [cin, setCin] = useState('');
  const [entering, setEntering] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editQuantity, setEditQuantity] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [draftName, setDraftName] = useState('');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<InventoryCountProduct[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 30, total: 0 });
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [selected, setSelected] = useState<InventoryCountProduct | null>(null);
  const [quantity, setQuantity] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [success, setSuccess] = useState('');
  const [history, setHistory] = useState<SavedCount[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [units, setUnits] = useState<InventoryCountUnit[]>([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [unitId, setUnitId] = useState<number | null>(null);
  const intent = useRef<CountIntent | null>(null);
  const savingGuard = useRef(false);
  const quantityInput = useRef<HTMLInputElement>(null);
  const countForm = useRef<HTMLFormElement>(null);
  const activeToken = useRef(token);
  activeToken.current = token;

  useEffect(() => {
    setDraftCin(''); setCin(''); setEntering(false); setEditingId(null); setDeleteId(null); setHistoryError('');
    setDraftName(''); setName(''); setNameError(''); setQuery(''); setPage(1);
    setItems([]); setPagination({ page: 1, limit: 30, total: 0 }); setSelected(null);
    setQuantity(''); setHistory([]); setSuccess(''); setSaveError(''); setSearchError('');
    setSaving(false); savingGuard.current = false; intent.current = null;
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    setSession(null); setSessionError(''); setUnavailable(false);
    void readInventoryCountSession(token, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        if (!result.session?.id || !result.session.title) throw new Error('Le comptage est indisponible. Réessayez.');
        setSession(result.session);
      }
    }).catch(error => {
      if (!controller.signal.aborted) { setSessionError(messageOf(error)); setUnavailable(isUnavailable(error)); }
    });
    return () => controller.abort();
  }, [token, sessionAttempt]);

  useEffect(() => {
    if (!session || !name || unavailable) return;
    const controller = new AbortController();
    setSearching(true); setSearchError('');
    const timer = window.setTimeout(() => {
      void searchInventoryCountProducts(token, query.trim(), page, controller.signal).then(result => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(result.items) || !result.pagination) throw new Error('La recherche est indisponible. Réessayez.');
          setItems(result.items); setPagination(result.pagination); setSearching(false);
        }
      }).catch(error => {
        if (!controller.signal.aborted) { setSearchError(messageOf(error)); setSearching(false); if (isUnavailable(error)) { setSessionError(messageOf(error)); setUnavailable(true); } }
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [token, session, name, query, page, unavailable, searchAttempt]);

  // The units this product can be counted in (pièce, paquet, boîte…), base unit first.
  const selectedProductId = selected?.product_id ?? null;
  useEffect(() => {
    setUnits([]); setUnitId(null);
    if (!selectedProductId) return;
    const controller = new AbortController();
    setUnitsLoading(true);
    void readInventoryCountUnits(token, selectedProductId, controller.signal).then(result => {
      if (!controller.signal.aborted) { setUnits(Array.isArray(result.units) ? result.units : []); setUnitsLoading(false); }
    }).catch(() => { if (!controller.signal.aborted) { setUnits([]); setUnitsLoading(false); } });
    return () => controller.abort();
  }, [token, selectedProductId]);
  const baseUnit = units[0]?.name || 'u';
  const chosenUnit = units.find(unit => unit.id === unitId) ?? units[0] ?? null;
  const convertedPreview = (() => {
    if (!chosenUnit || chosenUnit.id === null) return null;
    const typed = Number(quantity.trim().replace(',', '.'));
    if (!quantity.trim() || !Number.isFinite(typed)) return `1 ${chosenUnit.name} = ${quantityLabel(chosenUnit.factor)} ${baseUnit}`;
    return `${quantityLabel(typed)} ${chosenUnit.name} = ${quantityLabel(Math.round(typed * chosenUnit.factor * 1000) / 1000)} ${baseUnit}`;
  })();

  const enterName = async (event: FormEvent) => {
    event.preventDefault();
    if (entering) return;
    const tokenAtEnter = token;
    setEntering(true); setNameError('');
    try {
      const normalizedCin = normalizeCountCin(draftCin);
      const result = await readInventoryCountHistory(token, normalizedCin);
      if (activeToken.current !== tokenAtEnter) return;
      const normalized = normalizeCountName(result.entries[0]?.name || draftName);
      setDraftName(normalized); setName(normalized); setDraftCin(normalizedCin); setCin(normalizedCin);
      setHistory(result.entries.map(row => ({ id: row.id, name: row.name, quantity: row.quantity, unitName: row.unit_name, unitQuantity: row.unit_quantity, at: new Date(row.created_at), item: { ...row, image_url: null, kind: row.variant_id == null ? 'product' : 'variant' } })));
      setEditingId(null); setDeleteId(null); setHistoryError(''); intent.current = null;
    } catch (error) { if (activeToken.current === tokenAtEnter) setNameError(messageOf(error)); }
    finally { if (activeToken.current === tokenAtEnter) setEntering(false); }
  };
  const changeHistory = async (row: SavedCount, remove: boolean) => {
    if (savingGuard.current) return;
    const tokenAtSubmit = token;
    setHistoryError('');
    let normalized = '';
    try { if (!remove) normalized = normalizeCountQuantity(editQuantity); }
    catch (error) { setHistoryError(messageOf(error)); return; }
    savingGuard.current = true; setSaving(true);
    try {
      if (remove) {
        await deleteInventoryCount(token, row.id, cin);
        if (activeToken.current !== tokenAtSubmit) return;
        setHistory(previous => previous.filter(entry => entry.id !== row.id));
        setDeleteId(null);
      } else {
        const result = await updateInventoryCount(token, row.id, cin, normalized);
        if (activeToken.current !== tokenAtSubmit) return;
        setHistory(previous => previous.map(entry => entry.id === row.id ? { ...entry, quantity: result.quantity, unitQuantity: result.unit_quantity } : entry));
        setEditingId(null);
      }
    } catch (error) { if (activeToken.current === tokenAtSubmit) setHistoryError(messageOf(error)); }
    finally { if (activeToken.current === tokenAtSubmit) { savingGuard.current = false; setSaving(false); } }
  };
  const selectItem = (item: InventoryCountProduct) => {
    if (savingGuard.current) return;
    setSelected(item); setQuantity(''); setSaveError(''); setSuccess(''); intent.current = null;
    window.requestAnimationFrame(() => {
      if (window.matchMedia('(max-width: 1023px)').matches) countForm.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      quantityInput.current?.focus({ preventScroll: true });
    });
  };
  const saveCount = async (event: FormEvent) => {
    event.preventDefault();
    if (savingGuard.current || !selected || unavailable) return;
    setSaveError(''); setSuccess('');
    let normalized: string;
    try { normalized = normalizeCountQuantity(quantity); } catch (error) { setSaveError(messageOf(error)); return; }
    const payload = { cin, name: normalizeCountName(name), product_id: selected.product_id, variant_id: selected.variant_id, quantity: normalized, unit_id: chosenUnit?.id ?? null };
    intent.current = countIntentFor(intent.current, payload);
    const tokenAtSubmit = token;
    savingGuard.current = true; setSaving(true);
    try {
      const result = await submitInventoryCount(token, { ...payload, request_key: intent.current.requestKey });
      if (activeToken.current !== tokenAtSubmit) return;
      setHistory(previous => [{ id: result.id, item: selected, name, quantity: result.quantity, at: new Date(), unitName: result.unit_name, unitQuantity: result.unit_quantity, baseUnit }, ...previous.filter(row => row.id !== result.id)]);
      setSuccess(result.unit_name && result.unit_quantity != null
        ? `${quantityLabel(result.unit_quantity)} ${result.unit_name} (= ${quantityLabel(result.quantity)} ${baseUnit}) enregistré pour ${itemTitle(selected)}.`
        : `${quantityLabel(result.quantity)} ${baseUnit} enregistré${result.quantity > 1 ? 's' : ''} pour ${itemTitle(selected)}.`);
      setQuantity(''); intent.current = null;
      window.requestAnimationFrame(() => quantityInput.current?.focus({ preventScroll: true }));
    } catch (error) {
      if (activeToken.current !== tokenAtSubmit) return;
      setSaveError(messageOf(error));
      if (isUnavailable(error)) { setSessionError(messageOf(error)); setUnavailable(true); }
    } finally { if (activeToken.current === tokenAtSubmit) { savingGuard.current = false; setSaving(false); } }
  };

  return <main className="min-h-screen border-t-4 border-primary bg-background text-foreground" dir="ltr">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6"><div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ClipboardList size={23} aria-hidden="true" /></span><div><p className="text-xs font-extrabold tracking-[0.18em]">BOUKIR DIAMOND</p><p className="mt-1 text-sm text-muted-foreground">Comptage inventaire</p></div></div>{session && <span className="max-w-full truncate rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs font-medium">{session.title}</span>}</div></header>
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
      {!session && !sessionError ? <div role="status" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-6"><Loader2 size={20} className="animate-spin" /> Ouverture du comptage…</div> : sessionError && (!session || unavailable) ? <section className="mx-auto max-w-lg rounded-2xl border border-border bg-card p-6 sm:p-8"><ClipboardList size={28} className="text-muted-foreground" /><h1 className="mt-4 text-2xl font-bold">{unavailable ? 'Comptage indisponible' : 'Connexion interrompue'}</h1><p role="alert" className="mt-3 text-sm leading-6 text-muted-foreground">{sessionError}</p>{!unavailable && <button type="button" onClick={() => setSessionAttempt(value => value + 1)} className={`${buttonStyle} mt-5`}>Réessayer</button>}{unavailable && <p className="mt-4 text-sm text-muted-foreground">Demandez un lien de comptage actif au responsable.</p>}</section> : session && !name ? <section className="mx-auto max-w-lg"><div className="mb-5 flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="rounded-md bg-primary px-2 py-1 text-primary-foreground">01 · Votre identité</span><ArrowRight size={14} /><span>02 · Vos comptages</span></div><form onSubmit={enterName} className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8"><UserRound size={30} aria-hidden="true" /><h1 className="mt-5 text-3xl font-bold tracking-tight">Qui compte aujourd’hui ?</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">Entrez votre CIN pour retrouver toutes vos saisies et continuer votre comptage. À la première visite, indiquez aussi votre nom.</p><label htmlFor="counter-cin" className="mt-6 block text-sm font-semibold">Votre CIN</label><input id="counter-cin" name="cin" type="text" autoComplete="off" autoFocus required maxLength={20} value={draftCin} disabled={entering} onChange={event => { setDraftCin(event.target.value); setNameError(''); }} className={`${inputStyle} mt-2 uppercase`} placeholder="Ex. AB123456" /><label htmlFor="counter-name" className="mt-6 block text-sm font-semibold">Votre nom complet (première visite)</label><input id="counter-name" name="name" type="text" autoComplete="name" maxLength={100} value={draftName} disabled={entering} onChange={event => { setDraftName(event.target.value); setNameError(''); }} className={`${inputStyle} mt-2`} placeholder="Ex. Amine El…" aria-describedby={nameError ? 'counter-name-error' : undefined} />{nameError && <p id="counter-name-error" role="alert" className="mt-2 text-sm text-destructive">{nameError}</p>}<button disabled={entering} className={`${buttonStyle} mt-5 w-full`} type="submit">{entering ? <><Loader2 size={17} className="animate-spin" /> Chargement…</> : <>Entrer / reprendre le comptage <ArrowRight size={17} /></>}</button></form></section> : session && <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">02 · Vos comptages</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Rechercher, compter, enregistrer.</h1></div><div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2"><UserRound size={18} aria-hidden="true" /><span className="max-w-44 truncate text-sm font-semibold" title={name}>{name}</span><button type="button" disabled={saving} onClick={() => { setDraftName(name); setDraftCin(cin); setName(''); setCin(''); setHistory([]); setSelected(null); setQuantity(''); intent.current = null; setSaveError(''); setSuccess(''); }} className="min-h-9 text-xs font-semibold underline underline-offset-4 disabled:opacity-50">Changer</button></div></div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.85fr)]">
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm" aria-labelledby="catalog-title"><div className="border-b border-border p-4 sm:p-5"><h2 id="catalog-title" className="text-base font-bold">Produits et variantes</h2><label htmlFor="count-search" className="sr-only">Rechercher un produit ou une variante</label><div className="relative mt-3"><Search size={19} className="pointer-events-none absolute left-4 top-3.5 text-muted-foreground" /><input id="count-search" type="search" autoComplete="off" value={query} onChange={event => { setQuery(event.target.value); setPage(1); setSearching(true); }} placeholder="Nom, référence ou numéro…" className={`${inputStyle} pl-11 pr-24`} /><span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">{/* Voice or photo of the article. */}<SearchMediaButtons tone="panel" onInterim={text => setQuery(text)} onQuery={text => { setQuery(text); setPage(1); setSearching(true); }} /></span></div><p className="mt-2 text-xs leading-5 text-muted-foreground">Sélectionnez le produit ou la variante que vous comptez.</p></div>
        {searching ? <p role="status" className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 size={17} className="animate-spin" /> Recherche des articles…</p> : searchError ? <div role="alert" className="p-5 text-sm"><p className="text-destructive">{searchError}</p><button type="button" onClick={() => setSearchAttempt(value => value + 1)} className="mt-3 font-semibold underline">Réessayer la recherche</button></div> : !items.length ? <div className="p-8 text-center"><Package size={28} className="mx-auto text-muted-foreground" /><p className="mt-3 font-semibold">Aucun article trouvé</p><p className="mt-2 text-sm text-muted-foreground">Essayez un autre nom ou une référence.</p></div> : <ul className="divide-y divide-border">{items.map(item => <li key={item.entity_key}><button type="button" disabled={saving} onClick={() => selectItem(item)} aria-pressed={selected?.entity_key === item.entity_key} className={`flex w-full items-center gap-3 p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground disabled:opacity-50 sm:px-5 ${selected?.entity_key === item.entity_key ? 'bg-primary/15 ring-1 ring-inset ring-primary' : 'hover:bg-muted/50'}`}><ProductImage item={item} /><span className="min-w-0 flex-1"><span className="mb-1 inline-flex rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">{item.kind === 'variant' ? 'Variante' : 'Produit'}</span><span className="block break-words text-sm font-semibold leading-5">{itemTitle(item)}</span>{item.variant_id && <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{item.designation}</span>}<span className="mt-1 block text-xs text-muted-foreground">Réf. {item.reference || item.product_id}</span></span>{selected?.entity_key === item.entity_key ? <Check size={19} className="shrink-0" aria-label="Article sélectionné" /> : <ArrowRight size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />}</button></li>)}</ul>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-4 py-3 text-xs"><span>{pagination.total} article{pagination.total > 1 ? 's' : ''} · Page {page} / {Math.max(1, Math.ceil(pagination.total / pagination.limit))}</span><div className="flex gap-2"><button type="button" aria-label="Page précédente des articles" disabled={page <= 1 || searching || saving} onClick={() => setPage(value => value - 1)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card disabled:opacity-35"><ChevronLeft size={17} /></button><button type="button" aria-label="Page suivante des articles" disabled={page * pagination.limit >= pagination.total || searching || saving} onClick={() => setPage(value => value + 1)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card disabled:opacity-35"><ChevronRight size={17} /></button></div></div></section>
        <aside className="space-y-5 lg:sticky lg:top-6"><form ref={countForm} onSubmit={saveCount} className="scroll-mt-5 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6" aria-labelledby="quantity-title"><div className="flex items-center justify-between gap-2"><h2 id="quantity-title" className="text-lg font-bold">Votre comptage</h2><span className="rounded-md bg-primary/25 px-2 py-1 text-[10px] font-bold uppercase tracking-wide">{selected?.kind === 'variant' ? 'Variante' : 'Produit'}</span></div>{selected ? <><div className="mt-4 rounded-xl border border-border bg-muted/25 p-4"><p className="text-base font-bold leading-6">{itemTitle(selected)}</p>{selected.variant_id && <p className="mt-1 text-sm text-muted-foreground">{selected.designation}</p>}<p className="mt-2 text-xs text-muted-foreground">Réf. {selected.reference || selected.product_id}</p></div>{unitsLoading ? <p role="status" className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 size={14} className="animate-spin" /> Unités du produit…</p> : units.length > 1 ? <fieldset className="mt-5"><legend className="text-sm font-semibold">Unité comptée</legend><div className="mt-2 flex flex-wrap gap-2">{units.map(unit => { const active = (chosenUnit?.id ?? null) === unit.id; return <button key={unit.id ?? 'base'} type="button" disabled={saving} aria-pressed={active} onClick={() => { setUnitId(unit.id); setSaveError(''); setSuccess(''); intent.current = null; quantityInput.current?.focus({ preventScroll: true }); }} className={`min-h-11 rounded-xl border px-3 py-2 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-50 ${active ? 'border-foreground bg-foreground text-background' : 'border-border bg-background hover:bg-muted/60'}`}><span className="block font-semibold">{unit.id === null ? `${unit.name} (à l’unité)` : unit.name}</span>{unit.id !== null && <span className={`block text-[11px] ${active ? 'text-background/80' : 'text-muted-foreground'}`}>= {quantityLabel(unit.factor)} {baseUnit}</span>}</button>; })}</div></fieldset> : null}<label htmlFor="count-quantity" className="mt-5 block text-sm font-semibold">Quantité comptée{chosenUnit ? ` (${chosenUnit.name})` : ''}</label><input ref={quantityInput} id="count-quantity" name="quantity" type="text" inputMode="decimal" autoComplete="off" maxLength={13} value={quantity} disabled={saving} onChange={event => { setQuantity(event.target.value); setSaveError(''); setSuccess(''); intent.current = null; }} placeholder="0" className={`${inputStyle} mt-2 py-4 text-3xl font-bold tabular-nums`} aria-describedby="count-quantity-help" />{convertedPreview && <p role="status" className="mt-2 rounded-lg bg-primary/15 px-3 py-2 text-sm font-semibold tabular-nums">{convertedPreview}</p>}<p id="count-quantity-help" className="mt-2 text-xs leading-5 text-muted-foreground">Zéro est accepté. Jusqu’à 3 décimales, par exemple 2,5.{chosenUnit?.id != null ? ` Le stock est calculé en ${baseUnit}.` : ''}</p><button type="submit" disabled={saving || !quantity.trim()} className={`${buttonStyle} mt-5 w-full`} aria-busy={saving}>{saving ? <><Loader2 size={18} className="animate-spin" /> Enregistrement…</> : <><Check size={18} /> Enregistrer la quantité</>}</button></> : <div className="mt-5 rounded-xl border border-dashed border-border px-4 py-7 text-center"><Package size={27} className="mx-auto text-muted-foreground" /><p className="mt-3 text-sm font-medium">Choisissez d’abord un article dans la liste.</p></div>}{saveError && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm leading-5 text-destructive">{saveError} Vous pouvez réessayer.</p>}{success && <p role="status" className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm leading-5 text-emerald-900"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{success}</p>}<p className="mt-5 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">Chaque enregistrement ajoute un comptage. Le même article peut être enregistré plusieurs fois.</p></form>
        {(() => { const needle = historySearch.trim().toLocaleLowerCase('fr'); const shown = needle ? history.filter(row => [itemTitle(row.item), row.item.designation, row.item.reference, String(row.item.product_id), row.name, row.unitName].filter(Boolean).join(' ').toLocaleLowerCase('fr').includes(needle)) : history; return         <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="recent-counts"><div className="flex items-start justify-between gap-3"><h2 id="recent-counts" className="text-sm font-bold">Votre historique complet</h2><span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">{history.length} saisie{history.length > 1 ? 's' : ''}</span></div>
        <p className="mt-2 text-xs text-muted-foreground">Vos saisies sont conservées. Retrouvez-les avec le même CIN lors de votre prochaine visite.</p>
        <label htmlFor="count-history-search" className="sr-only">Rechercher dans les articles déjà comptés</label><div className="relative mt-3"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input id="count-history-search" type="search" autoComplete="off" value={historySearch} onChange={event => setHistorySearch(event.target.value)} placeholder="Rechercher un article compté…" className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm text-foreground outline-none transition focus:border-foreground focus:ring-2 focus:ring-primary/40" /></div>{needle && <p role="status" className="mt-2 text-xs text-muted-foreground">{shown.length} résultat{shown.length > 1 ? 's' : ''}</p>}{historyError && <p role="alert" className="mt-3 text-sm text-destructive">{historyError}</p>}
        {!shown.length ? <p className="mt-4 text-sm text-muted-foreground">Aucune saisie pour le moment.</p> : <ul className="mt-3 max-h-[600px] divide-y divide-border overflow-y-auto">{shown.map(row => <li key={row.id} className="py-3"><div className="flex gap-3"><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{itemTitle(row.item)}</span>{row.item.variant_id != null && <span className="block text-xs text-muted-foreground">{row.item.designation}</span>}<span className="mt-1 block text-xs text-muted-foreground">Réf. {row.item.reference || row.item.product_id} · {row.name} · {timeLabel(row.at)}</span></span><span className="text-right"><span className={`block text-sm font-bold tabular-nums ${row.quantity < 0 ? 'text-destructive' : ''}`}>{row.unitName && row.unitQuantity != null ? `${quantityLabel(row.unitQuantity)} ${row.unitName}` : `${quantityLabel(row.quantity)}${row.baseUnit ? ` ${row.baseUnit}` : ''}`}</span>{row.unitName && row.unitQuantity != null && <span className="block text-[11px] text-muted-foreground tabular-nums">= {quantityLabel(row.quantity)} {row.baseUnit || ''}</span>}</span></div>
        {editingId === row.id ? <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void changeHistory(row, false); }}><label className="text-xs font-semibold" htmlFor={`edit-count-${row.id}`}>Nouvelle quantité {row.unitName}<input id={`edit-count-${row.id}`} autoFocus inputMode="decimal" maxLength={13} value={editQuantity} disabled={saving} onChange={event => setEditQuantity(event.target.value)} className={`${inputStyle} mt-1`} /></label><button disabled={saving} type="submit" className={buttonStyle}>Enregistrer</button><button disabled={saving} type="button" onClick={() => setEditingId(null)} className="min-h-10 text-xs underline">Annuler</button></form> : deleteId === row.id ? <div className="mt-3 text-sm"><p>Supprimer cette saisie de {quantityLabel(row.quantity)} ?</p><div className="mt-2 flex gap-4"><button disabled={saving} type="button" onClick={() => void changeHistory(row, true)} className="min-h-10 font-semibold text-destructive underline">Confirmer la suppression</button><button disabled={saving} type="button" onClick={() => setDeleteId(null)} className="min-h-10 underline">Annuler</button></div></div> : <div className="mt-2 flex gap-4"><button type="button" disabled={saving} onClick={() => { setEditingId(row.id); setEditQuantity(String(row.unitQuantity ?? row.quantity)); setDeleteId(null); setHistoryError(''); }} className="min-h-10 text-xs font-semibold underline">Modifier</button><button type="button" disabled={saving} onClick={() => { setDeleteId(row.id); setEditingId(null); setHistoryError(''); }} className="min-h-10 text-xs font-semibold text-destructive underline">Supprimer</button></div>}
        </li>)}</ul>}</section>; })()}</aside>
      </div></>}
    </div>
  </main>;
}
