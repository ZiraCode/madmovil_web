// Billetes y tarifas (src/lib/fares.ts): formateo de precios, parse defensivo del
// contrato de GET /fares y resolución de qué títulos aplican a una parada o a una red.
// Los fixtures son respuestas reales del API de producción (2026-12-15), tal cual: la
// hoja de 80 títulos del BOCM y el search de una parada interurbana con singleFares.
import { describe, expect, it } from 'vitest';
import {
  citedFareSources,
  emtStopFareProducts,
  fareAgeLabel,
  fareDateLabel,
  farePriceLabel,
  faresFromApi,
  fareScopeLabel,
  groupFaresByKind,
  minFarePriceCents,
  networkFareProducts,
  stopFareProducts,
} from '../src/lib/fares';
import { t } from '../src/lib/i18n';
import es from '../src/i18n/es';
import en from '../src/i18n/en';
import type { CrtmStopSearchResponse } from '../src/types/crtm';
import type { FareProduct, FaresData } from '../src/types/fares';
// GET /fares (hoja de precios del BOCM en vigor, con el upcoming 2027 aún pendiente)
import faresFixture from './fixtures/fares.json';
// GET /crtm/stops/search?stopId=07301 (ficha CRTM: singleFares en la parada)
import search07301 from './fixtures/crtm-stops-search-07301.json';

const FARES = faresFromApi(faresFixture.data);
const CRTM_SEARCH_07301 = search07301.data as CrtmStopSearchResponse;

const product = (id: string): FareProduct => {
  const p = FARES!.products.find((x) => x.id === id);
  if (!p) throw new Error(`producto ${id} no está en el fixture`);
  return p;
};

describe('farePriceLabel', () => {
  it('precio fijo: coma decimal y € al final en es, símbolo delante en en', () => {
    expect(farePriceLabel({ priceCents: 150, priceMaxCents: null }, 'es')).toBe('1,50 €');
    expect(farePriceLabel({ priceCents: 150, priceMaxCents: null }, 'en')).toBe('€1.50');
  });

  it('rango (metro zona A por estaciones): "1,50–2,00 €" / "€1.50–2.00"', () => {
    expect(farePriceLabel({ priceCents: 150, priceMaxCents: 200 }, 'es')).toBe('1,50–2,00 €');
    expect(farePriceLabel({ priceCents: 150, priceMaxCents: 200 }, 'en')).toBe('€1.50–2.00');
  });

  it('precios de céntimos del fixture real', () => {
    expect(farePriceLabel(product('emt-single'), 'es')).toBe('1,50 €');
    expect(farePriceLabel(product('interurban-single'), 'es')).toBe('3,00 €');
    expect(farePriceLabel(product('cercanias-single-green'), 'en')).toBe('€8.70');
  });
});

describe('fareScopeLabel / fareAgeLabel', () => {
  it('coronas, nº de zonas y red completa', () => {
    expect(fareScopeLabel(product('metro-a-single'), 'es')).toBe('A');
    expect(fareScopeLabel(product('metro-sur-single'), 'es')).toBe('B1 / B2');
    expect(fareScopeLabel(product('cercanias-single-2z'), 'es')).toBe('2 zonas');
    expect(fareScopeLabel(product('cercanias-single-2z'), 'en')).toBe('2 zones');
    expect(fareScopeLabel(product('interurban-single'), 'es')).toBe('');
  });

  it('rangos de edad del fixture: joven, +65, 7-14 e infantil', () => {
    expect(fareAgeLabel(product('pass-young'))).toBe('15–25');
    expect(fareAgeLabel(product('pass-65'))).toBe('65+');
    expect(fareAgeLabel(product('pass-7-14'))).toBe('7–14');
    expect(fareAgeLabel(product('pass-infantil'))).toBe('0–6');
    expect(fareAgeLabel(product('emt-single'))).toBe('');
  });
});

describe('fareDateLabel', () => {
  it('fecha de calendario en es y en', () => {
    expect(fareDateLabel('2026-01-01', 'es')).toBe('1 de enero de 2026');
    expect(fareDateLabel('2026-01-01', 'en')).toBe('1 January 2026');
  });

  it('fecha no ISO se devuelve tal cual (no se inventa)', () => {
    expect(fareDateLabel('enero 2026', 'es')).toBe('enero 2026');
  });
});

describe('faresFromApi (contrato del fixture real)', () => {
  it('parsea la hoja completa: 80 títulos, sources, freshness y upcoming pendiente', () => {
    expect(FARES).not.toBeNull();
    expect(FARES!.products).toHaveLength(80);
    expect(FARES!.currency).toBe('EUR');
    expect(FARES!.sources.map((s) => s.id)).toContain('bocm-precios-2026');
    expect(FARES!.upcoming?.validFrom).toBe('2027-01-01');
    expect(FARES!.upcoming?.products[0]?.id).toBe('metro-a-single');
    expect(FARES!.upcoming?.products[0]?.priceMaxCents).toBeNull();
    expect(FARES!.freshness.unknownResolution).toBe(false);
    expect(FARES!.freshness.lastCheckedAt).toContain('2026-12-14');
  });

  it('null ante respuestas que no son la hoja (cero JS degradando la ficha)', () => {
    expect(faresFromApi(null)).toBeNull();
    expect(faresFromApi(undefined)).toBeNull();
    expect(faresFromApi('fares')).toBeNull();
    expect(faresFromApi({})).toBeNull();
    expect(faresFromApi({ currency: 'USD', products: [product('emt-single')] })).toBeNull();
    expect(faresFromApi({ currency: 'EUR', products: [] })).toBeNull();
  });

  it('un producto fuera de contrato se salta; la hoja sigue siendo utilizable', () => {
    const data = faresFromApi({
      ...faresFixture.data,
      products: [faresFixture.data.products[0], { id: 'broken', kind: 'weird', priceCents: 'x' }],
    });
    expect(data?.products).toHaveLength(1);
    expect(data?.products[0]?.id).toBe(faresFixture.data.products[0].id);
  });

  it('upcoming corrupto (fecha inválida o sin productos) se descarta, la hoja no', () => {
    const data = faresFromApi({ ...faresFixture.data, upcoming: { validFrom: 'pronto', products: [] } });
    expect(data?.upcoming).toBeNull();
    expect(data?.products).toHaveLength(80);
  });
});

describe('groupFaresByKind', () => {
  it('grupos en orden de lectura con los recuentos del fixture', () => {
    const groups = groupFaresByKind(FARES!.products);
    expect(groups.map((g) => g.kind)).toEqual(['single', 'tenTrips', 'pass30', 'passYoung', 'tourist', 'supplement', 'free']);
    const byKind = Object.fromEntries(groups.map((g) => [g.kind, g.products.length]));
    expect(byKind).toEqual({ single: 20, tenTrips: 14, pass30: 29, passYoung: 1, tourist: 12, supplement: 1, free: 3 });
  });

  it('kinds vacíos no generan grupo', () => {
    expect(groupFaresByKind([product('emt-single')])).toEqual([{ kind: 'single', products: [product('emt-single')] }]);
  });
});

describe('stopFareProducts (singleFares de la parada)', () => {
  it('07301 (interurbano del fixture real) resuelve su sencillo', () => {
    const stop = CRTM_SEARCH_07301.stops[0]!;
    const products = stopFareProducts(stop, FARES!);
    expect(products.map((p) => p.id)).toEqual(['interurban-single']);
    expect(products[0]!.priceCents).toBe(300);
  });

  it('ids desconocidos o campo ausente: nada que pintar, nunca se supone un precio', () => {
    expect(stopFareProducts({ singleFares: ['no-existe'] }, FARES!)).toEqual([]);
    expect(stopFareProducts({ singleFares: [42, null] }, FARES!)).toEqual([]);
    expect(stopFareProducts({}, FARES!)).toEqual([]);
    expect(stopFareProducts({ singleFares: [] }, FARES!)).toEqual([]);
  });

  it('EMT: red plana, el sencillo es el emt-single constante', () => {
    expect(emtStopFareProducts(FARES!).map((p) => p.id)).toEqual(['emt-single']);
  });
});

describe('networkFareProducts (ficha de línea)', () => {
  it('sencillos y 10 viajes por red, según el fixture', () => {
    expect(networkFareProducts('emt', FARES!).map((p) => p.id)).toEqual([
      'emt-single',
      'emt-airport-express-single',
      'emt-transbus-single',
      'metrobus-10',
    ]);
    expect(networkFareProducts('metro', FARES!)).toHaveLength(12);
    expect(networkFareProducts('ml', FARES!)).toHaveLength(8);
    expect(networkFareProducts('interurban', FARES!)).toHaveLength(6);
    expect(networkFareProducts('urban', FARES!)).toHaveLength(2);
  });

  it('Cercanías solo trae sencillos por zonas (los abonos de Renfe no viajan como 10 viajes)', () => {
    const products = networkFareProducts('cercanias', FARES!);
    expect(products).toHaveLength(7);
    expect(products.every((p) => p.kind === 'single')).toBe(true);
  });
});

describe('minFarePriceCents / citedFareSources', () => {
  it('mínimo para el "desde" del summary', () => {
    expect(minFarePriceCents(networkFareProducts('cercanias', FARES!))).toBe(170);
    expect(minFarePriceCents([])).toBe(Infinity);
  });

  it('fuentes dedup por cita (products + upcoming), no TODAS las del JSON', () => {
    const sources = citedFareSources(FARES!);
    expect(sources.map((s) => s.id)).toEqual(['bocm-precios-2026', 'crtm-sencillos', 'renfe-cercanias', 'crtm-tarifas-2027']);
    expect(sources.every((s) => s.url.startsWith('https://'))).toBe(true);
  });
});

describe('i18n: claves fares.*', () => {
  it('es y en declaran exactamente las mismas claves, con texto no vacío', () => {
    const esKeys = Object.keys(es).filter((k) => k.startsWith('fares.') || k === 'nav.fares').sort();
    const enKeys = Object.keys(en).filter((k) => k.startsWith('fares.') || k === 'nav.fares').sort();
    expect(enKeys).toEqual(esKeys);
    for (const key of esKeys) expect(t('es', key as keyof typeof es)).not.toBe('');
    for (const key of enKeys) expect(t('en', key as keyof typeof en)).not.toBe('');
  });

  it('nav y resumen del billete interpolan el precio', () => {
    expect(t('es', 'nav.fares')).toBe('Tarifas');
    expect(t('en', 'nav.fares')).toBe('Fares');
    expect(t('es', 'fares.stopSingle', { price: '1,50 €' })).toBe('Billete sencillo: 1,50 €');
    expect(t('en', 'fares.stopSingle', { price: '€1.50' })).toBe('Single ticket: €1.50');
  });
});
