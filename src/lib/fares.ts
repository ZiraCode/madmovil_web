// Billetes y tarifas (GET /fares): presentación de la hoja de precios y resolución de qué
// títulos aplican a una parada o a una línea. Módulo puro (sin fetch — la llamada vive en
// api.ts): el formateo de precios, el parse defensivo de la respuesta y los filtros se
// testean contra fixtures reales del API en tests/fares.test.ts.
import { t, type Locale } from './i18n';
import type { FareFreshness, FareKind, FareNetwork, FareProduct, FareSource, FaresData } from '../types/fares';

const KIND_ORDER: readonly FareKind[] = ['single', 'tenTrips', 'pass30', 'passYoung', 'tourist', 'supplement', 'free'];
const KINDS: readonly FareKind[] = KIND_ORDER;
const NETWORKS: readonly FareNetwork[] = ['emt', 'interurban', 'urban', 'ml', 'metro', 'cercanias'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Id pactado con el server (estable por contrato): sencillo plano de toda la red EMT, el
// único que aplica a una parada EMT cualquiera (la Exprés Aeropuerto y el TransBus tienen
// título propio, pero de línea, no de parada)
const EMT_SINGLE_ID = 'emt-single';

/** "1,50 €" (es) / "€1.50" (en); con rango: "1,50–2,00 €" / "€1.50–2.00" */
export function farePriceLabel(product: Pick<FareProduct, 'priceCents' | 'priceMaxCents'>, locale: Locale): string {
  const num = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const min = num.format(product.priceCents / 100);
  const max = product.priceMaxCents !== null ? num.format(product.priceMaxCents / 100) : null;
  const range = max !== null ? `${min}–${max}` : min;
  return locale === 'en' ? `€${range}` : `${range} €`;
}

/** Ámbito del título: coronas ("B1 / B2"), nº de zonas ("2 zonas") o '' si es toda la red */
export function fareScopeLabel(product: FareProduct, locale: Locale): string {
  if (product.zones && product.zones.length > 0) return product.zones.join(' / ');
  if (product.zoneCount !== null) return t(locale, 'fares.zoneCount', { n: product.zoneCount });
  return '';
}

/** Rango de edad ("15–25", "65+", "0–6") o '' si no aplica */
export function fareAgeLabel(product: FareProduct): string {
  const { ageMin, ageMax } = product;
  if (ageMin === null && ageMax === null) return '';
  if (ageMax === null) return `${ageMin}+`;
  if (ageMin === null) return `0–${ageMax}`;
  return `${ageMin}–${ageMax}`;
}

/** '2026-01-01' → "1 de enero de 2026" / "1 January 2026" (fecha de calendario, no instant) */
export function fareDateLabel(dateISO: string, locale: Locale): string {
  if (!ISO_DATE_RE.test(dateISO)) return dateISO;
  // T12:00Z: la fecha es de calendario; a mediodía UTC ninguna zona horaria plausible la mueve
  return new Date(`${dateISO}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-GB' : 'es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function fareProductFromApi(raw: unknown): FareProduct | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || !KINDS.includes(p.kind as FareKind)) return null;
  if (typeof p.name !== 'string' || !p.name.trim()) return null;
  if (!Array.isArray(p.networks) || p.networks.length === 0 || !p.networks.every((n) => NETWORKS.includes(n as FareNetwork)))
    return null;
  if (!Number.isInteger(p.priceCents) || (p.priceCents as number) < 0) return null;
  if (p.priceMaxCents !== null && (!Number.isInteger(p.priceMaxCents) || (p.priceMaxCents as number) < (p.priceCents as number)))
    return null;
  if (p.zones !== null && !Array.isArray(p.zones)) return null;
  if (p.zones !== null && !(p.zones as unknown[]).every((z) => typeof z === 'string')) return null;
  if (p.zoneCount !== null && !Number.isInteger(p.zoneCount)) return null;
  for (const key of ['ageMin', 'ageMax'] as const) {
    if (p[key] !== null && !Number.isInteger(p[key])) return null;
  }
  for (const key of ['rule', 'notes', 'sourceId'] as const) {
    if (p[key] !== undefined && p[key] !== null && typeof p[key] !== 'string') return null;
  }
  return {
    id: p.id,
    kind: p.kind as FareKind,
    name: p.name,
    networks: p.networks as FareNetwork[],
    zones: (p.zones as string[] | null) ?? null,
    zoneCount: (p.zoneCount as number | null) ?? null,
    ageMin: (p.ageMin as number | null) ?? null,
    ageMax: (p.ageMax as number | null) ?? null,
    priceCents: p.priceCents as number,
    priceMaxCents: (p.priceMaxCents as number | null) ?? null,
    rule: (p.rule as string | null) ?? null,
    sourceId: typeof p.sourceId === 'string' ? p.sourceId : '',
    notes: (p.notes as string | null) ?? null,
  };
}

/**
 * Parse defensivo de la respuesta del API (mismo espíritu que accessibilityFromApi): la
 * hoja la edita a mano un humano contra el BOCM y la sirven tal cual, pero un cambio de
 * contrato o una corrupción NO puede romper la ficha — null = no se pinta nada, igual que
 * si /fares hubiera caído. Un producto fuera de contrato se salta; si no queda nada, null.
 */
export function faresFromApi(value: unknown): FaresData | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.currency !== 'string' || v.currency !== 'EUR') return null;
  if (!Array.isArray(v.products)) return null;

  const products = v.products.map(fareProductFromApi).filter((p): p is FareProduct => p !== null);
  if (products.length === 0) return null;
  if (!Array.isArray(v.sources)) return null;
  const sources = v.sources.filter(
    (s): s is FareSource =>
      typeof s === 'object' && s !== null && typeof (s as FareSource).id === 'string' && typeof (s as FareSource).name === 'string',
  );

  let upcoming: FaresData['upcoming'] = null;
  if (v.upcoming !== null && typeof v.upcoming === 'object') {
    const u = v.upcoming as Record<string, unknown>;
    const ups = Array.isArray(u.products)
      ? u.products.map(fareProductFromApi).filter((p): p is FareProduct => p !== null)
      : [];
    if (typeof u.validFrom === 'string' && ISO_DATE_RE.test(u.validFrom) && ups.length > 0) {
      upcoming = { validFrom: u.validFrom, sourceId: typeof u.sourceId === 'string' ? u.sourceId : '', products: ups };
    }
  }

  const rawFreshness = v.freshness;
  const freshness: FareFreshness =
    typeof rawFreshness === 'object' && rawFreshness !== null && typeof (rawFreshness as Record<string, unknown>).lastCheckedAt === 'string'
      ? {
          lastCheckedAt: (rawFreshness as Record<string, unknown>).lastCheckedAt as string,
          unknownResolution: (rawFreshness as Record<string, unknown>).unknownResolution === true,
          detail:
            typeof (rawFreshness as Record<string, unknown>).detail === 'string'
              ? ((rawFreshness as Record<string, unknown>).detail as string)
              : null,
        }
      : { lastCheckedAt: '', unknownResolution: false, detail: null };

  return {
    validFrom: typeof v.validFrom === 'string' ? v.validFrom : '',
    reviewedAt: typeof v.reviewedAt === 'string' ? v.reviewedAt : '',
    currency: 'EUR',
    sources,
    products,
    upcoming,
    freshness,
    knownResolutions: Array.isArray(v.knownResolutions)
      ? v.knownResolutions.filter((cve): cve is string => typeof cve === 'string')
      : [],
  };
}

export interface FareGroup {
  kind: FareKind;
  products: FareProduct[];
}

/** Agrupa por tipo de título en orden fijo de lectura (sencillos → gratuitos) */
export function groupFaresByKind(products: FareProduct[]): FareGroup[] {
  return KIND_ORDER.map((kind) => ({ kind, products: products.filter((p) => p.kind === kind) })).filter(
    (g) => g.products.length > 0,
  );
}

/**
 * Sencillos válidos en UNA parada CRTM: los ids los calcula la ingesta del server
 * (singleFares del search de paradas — un id por cada tipo de línea que pare; [] = sin
 * dato, las paradas r_* viajan vacías a propósito porque las zonas de Renfe no son las
 * coronas del CRTM). Ids desconocidos se ignoran; sin resueltos → [] y no se pinta nada.
 */
export function stopFareProducts(stop: { singleFares?: unknown }, fares: FaresData): FareProduct[] {
  if (!Array.isArray(stop.singleFares)) return [];
  const singles = new Map(fares.products.filter((p) => p.kind === 'single').map((p) => [p.id, p]));
  const out: FareProduct[] = [];
  for (const id of stop.singleFares) {
    if (typeof id !== 'string') continue;
    const product = singles.get(id);
    if (product) out.push(product);
  }
  return out;
}

/**
 * Sencillo de una parada EMT: el detail de la EMT no trae singleFares (red plana), su
 * billete es el emt-single constante de toda la red.
 */
export function emtStopFareProducts(fares: FaresData): FareProduct[] {
  return fares.products.filter((p) => p.id === EMT_SINGLE_ID);
}

/**
 * Títulos válidos en UNA red (ficha de línea): sencillos y 10 viajes — los abonos, el
 * Joven y los turísticos cubren toda la región y viven en /billetes (link desde la ficha).
 */
export function networkFareProducts(network: FareNetwork, fares: FaresData): FareProduct[] {
  return fares.products.filter(
    (p) => (p.kind === 'single' || p.kind === 'tenTrips') && p.networks.includes(network),
  );
}

/** Precio mínimo de una lista (para el "desde X €"); Infinity si la lista está vacía */
export function minFarePriceCents(products: FareProduct[]): number {
  return Math.min(...products.map((p) => p.priceCents));
}

/** Fuentes citadas por los productos mostrados (+ el upcoming): dedup por id, orden de cita */
export function citedFareSources(fares: FaresData, extra: FareProduct[] = []): FareSource[] {
  const ids = [...fares.products, ...extra, ...(fares.upcoming?.products ?? [])]
    .map((p) => p.sourceId)
    .filter((id) => id !== '');
  if (fares.upcoming?.sourceId) ids.push(fares.upcoming.sourceId);
  const byId = new Map(fares.sources.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const out: FareSource[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const source = byId.get(id);
    if (source) out.push(source);
  }
  return out;
}
