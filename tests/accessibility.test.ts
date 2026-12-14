// Grado de accesibilidad de la parada (src/lib/accessibility.ts): valor del API → grado, bus
// frente a estación, los textos de la app Android y la fecha del snapshot. Los fixtures son
// respuestas reales del API de producción (2026-12-14), tal cual: lo que cada ficha ya pide
// en SSR y de donde lee el grado.
import { describe, expect, it } from 'vitest';
import { accessibilityFromApi, accessibilityMonth, describeAccessibility, readStopAccessibility } from '../src/lib/accessibility';
import { t } from '../src/lib/i18n';
import es from '../src/i18n/es';
import en from '../src/i18n/en';
import type { StopAccessibility, StopDetail } from '../src/types/api';
import type { CrtmStopSearchResponse } from '../src/types/crtm';
// GET /stops/detail/4455 (ficha EMT: grado y fecha juntos en data, al lado de stopId)
import detail4455 from './fixtures/stops-detail-4455.json';
// GET /stops/detail/243: parada SIN dato (null) aunque la fecha del snapshot sí viaja
import detail243 from './fixtures/stops-detail-243.json';
// GET /crtm/stops/search?stopId=4_12 (ficha CRTM: grado en la parada, fecha UNA vez a nivel de data)
import search412 from './fixtures/crtm-stops-search-4_12.json';

const EMT_DETAIL_4455 = detail4455.data as StopDetail;
const EMT_DETAIL_243 = detail243.data as StopDetail;
const CRTM_SEARCH_4_12 = search412.data as CrtmStopSearchResponse;

const AS_OF = '2026-05-29';
const GRADES: StopAccessibility[] = ['total', 'partial', 'none'];

// Textos pactados con la app Android (strings accessibility_*): pinneados para que un cambio
// de diccionario por descuido no los altere sin que salte
const ES = {
  survey: 'Datos de mayo de 2026. Aquí no aparecen los ascensores ni las escaleras mecánicas averiados.',
  surveyNoDate: 'Aquí no aparecen los ascensores ni las escaleras mecánicas averiados.',
  busNote: 'Se refiere a la parada, no a los autobuses.',
  station: {
    total: ['Accesible', 'Según el Consorcio de Transportes, esta estación es accesible para personas con movilidad reducida.'],
    partial: ['Accesibilidad parcial', 'Según el Consorcio de Transportes, esta estación es accesible solo en parte: algunos accesos, andenes o líneas pueden tener escaleras.'],
    none: ['No accesible', 'Según el Consorcio de Transportes, esta estación no es accesible: cuenta con escaleras.'],
  },
  stop: {
    total: ['Accesible', 'Según el Consorcio de Transportes, esta parada está adaptada para personas con movilidad reducida.'],
    partial: ['Accesibilidad parcial', 'Según el Consorcio de Transportes, esta parada está adaptada solo en parte.'],
    none: ['Parada sin adaptar', 'Según el Consorcio de Transportes, esta parada no está adaptada (bordillo, andén).'],
  },
} as const;

const EN = {
  survey: 'Survey from May 2026. Lifts and escalators out of service are not shown here.',
  surveyNoDate: 'Lifts and escalators out of service are not shown here.',
  busNote: 'This is about the stop, not the buses.',
  station: {
    total: ['Accessible', 'The transport consortium rates this station as accessible for people with reduced mobility.'],
    partial: ['Partly accessible', 'The transport consortium rates this station as only partly accessible: some entrances, platforms or lines may have stairs.'],
    none: ['Not accessible', 'The transport consortium rates this station as not accessible: expect stairs.'],
  },
  stop: {
    total: ['Accessible', 'The transport consortium rates this stop as adapted for people with reduced mobility.'],
    partial: ['Partly accessible', 'The transport consortium rates this stop as only partly adapted.'],
    none: ['Stop not adapted', 'The transport consortium does not rate this stop as adapted (kerb, platform).'],
  },
} as const;

const info = (grade: StopAccessibility, station: boolean, locale: 'es' | 'en' = 'es', asOf: string | null = AS_OF) =>
  describeAccessibility({ grade, station, locale, asOf });

describe('accessibilityFromApi', () => {
  it('acepta los tres grados del API tal cual', () => {
    expect(accessibilityFromApi('total')).toBe('total');
    expect(accessibilityFromApi('partial')).toBe('partial');
    expect(accessibilityFromApi('none')).toBe('none');
  });

  it('null, ausente o desconocido = sin dato: nunca se supone un grado', () => {
    for (const value of [null, undefined, '', 'maybe', 'TOTAL', 'Total', 'yes', 'true', 'accessible', 1, 0, true, {}, ['total']]) {
      expect(accessibilityFromApi(value)).toBeNull();
    }
  });
});

describe('readStopAccessibility (contrato de cada ficha)', () => {
  it('EMT: grado y fecha juntos en el detail que ya pide la ficha', () => {
    expect(readStopAccessibility(EMT_DETAIL_4455)).toEqual({ grade: 'total', asOf: AS_OF });
  });

  it('CRTM: el grado de la parada y la fecha a nivel de data del search que ya pide la ficha', () => {
    const { stops, accessibilityAsOf } = CRTM_SEARCH_4_12;
    expect(readStopAccessibility({ accessibility: stops[0].accessibility, accessibilityAsOf })).toEqual({ grade: 'total', asOf: AS_OF });
  });

  it('sin dato no hay nada que pintar, aunque la fecha del snapshot sí viaje', () => {
    expect(readStopAccessibility(EMT_DETAIL_243)).toBeNull();
  });

  it('clave ausente (respuesta cacheada de antes del despliegue) o valor desconocido', () => {
    expect(readStopAccessibility({})).toBeNull();
    expect(readStopAccessibility({ accessibility: 'maybe', accessibilityAsOf: 'soon' })).toBeNull();
  });

  it('grado sin fecha: se muestra igual y la fecha queda a null', () => {
    expect(readStopAccessibility({ accessibility: 'partial' })).toEqual({ grade: 'partial', asOf: null });
    expect(readStopAccessibility({ accessibility: 'none', accessibilityAsOf: null })).toEqual({ grade: 'none', asOf: null });
  });
});

describe('describeAccessibility: etiqueta y símbolo', () => {
  it.each(GRADES)('estación %s: la etiqueta siempre en texto', (grade) => {
    expect(info(grade, true).label).toBe(ES.station[grade][0]);
    expect(info(grade, true, 'en').label).toBe(EN.station[grade][0]);
  });

  it.each(GRADES)('parada de bus %s: la etiqueta siempre en texto', (grade) => {
    expect(info(grade, false).label).toBe(ES.stop[grade][0]);
    expect(info(grade, false, 'en').label).toBe(EN.stop[grade][0]);
  });

  it("bus frente a estación: solo 'none' cambia la etiqueta (\"Parada sin adaptar\")", () => {
    expect(info('none', false).label).toBe('Parada sin adaptar');
    expect(info('none', false, 'en').label).toBe('Stop not adapted');
    expect(info('none', true).label).toBe('No accesible');
    expect(info('none', true, 'en').label).toBe('Not accessible');
    for (const grade of ['total', 'partial'] as const) {
      expect(info(grade, false).label).toBe(info(grade, true).label);
    }
  });

  it.each(GRADES)('el símbolo se tacha SOLO con none (%s)', (grade) => {
    for (const station of [true, false]) {
      expect(info(grade, station).struck).toBe(grade === 'none');
    }
  });
});

describe('describeAccessibility: explicación al desplegar', () => {
  it.each(GRADES)('estación %s: significado + nota del snapshot', (grade) => {
    const [label, meaning] = ES.station[grade];
    const result = info(grade, true);
    expect(result.notes).toEqual([meaning, ES.survey]);
    expect(result.label).toBe(label);
    expect(result.notes.join(' ')).not.toContain(ES.busNote);
  });

  it.each(GRADES)('parada de bus %s: significado + "se refiere a la parada" + nota del snapshot', (grade) => {
    const [label, meaning] = ES.stop[grade];
    const result = info(grade, false);
    expect(result.notes).toEqual([meaning, ES.busNote, ES.survey]);
    expect(result.label).toBe(label);
  });

  it.each(GRADES)('EN station %s', (grade) => {
    const [label, meaning] = EN.station[grade];
    const result = info(grade, true, 'en');
    expect(result.label).toBe(label);
    expect(result.notes).toEqual([meaning, EN.survey]);
  });

  it.each(GRADES)('EN bus stop %s', (grade) => {
    const [label, meaning] = EN.stop[grade];
    const result = info(grade, false, 'en');
    expect(result.label).toBe(label);
    expect(result.notes).toEqual([meaning, EN.busNote, EN.survey]);
  });

  it('la nota del snapshot va siempre la última', () => {
    for (const grade of GRADES) {
      for (const station of [true, false]) {
        expect(info(grade, station).notes.at(-1)).toBe(ES.survey);
        expect(info(grade, station, 'en').notes.at(-1)).toBe(EN.survey);
      }
    }
  });
});

describe('fecha del snapshot', () => {
  it('mes largo + año desde accessibilityAsOf, por locale', () => {
    expect(accessibilityMonth('es', '2026-05-29')).toBe('mayo de 2026');
    expect(accessibilityMonth('en', '2026-05-29')).toBe('May 2026');
    expect(accessibilityMonth('es', '2026-01-15')).toBe('enero de 2026');
    expect(accessibilityMonth('en', '2026-01-15')).toBe('January 2026');
    expect(accessibilityMonth('es', '2025-12-31')).toBe('diciembre de 2025');
    expect(accessibilityMonth('en', '2025-12-31')).toBe('December 2025');
  });

  it('ausente o inválida → null', () => {
    for (const value of [null, undefined, '', 'soon', '2026-13-01', '2026-02-30', '2026-00-10', '2026-5-9', '20260529', '2026-05-29T00:00:00Z', ' 2026-05-29']) {
      expect(accessibilityMonth('es', value)).toBeNull();
    }
  });

  it('es el mes del string, no el de la zona horaria del runtime', () => {
    const previous = process.env.TZ;
    try {
      // UTC-7: el 1 de junio a las 00:00 UTC sigue siendo 31 de mayo en local
      process.env.TZ = 'America/Los_Angeles';
      // Control de la premisa: el runtime SÍ ha cambiado de zona (si no, este test no probaría nada)
      expect(new Date(Date.UTC(2026, 5, 1)).getDate()).toBe(31);
      expect(accessibilityMonth('es', '2026-06-01')).toBe('junio de 2026');
      expect(accessibilityMonth('en', '2026-06-01')).toBe('June 2026');
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });

  it('la nota final lleva el mes: "Datos de {mes}. …"', () => {
    expect(info('total', true, 'es', '2026-01-15').notes.at(-1)).toBe('Datos de enero de 2026. Aquí no aparecen los ascensores ni las escaleras mecánicas averiados.');
    expect(info('total', true, 'en', '2026-01-15').notes.at(-1)).toBe('Survey from January 2026. Lifts and escalators out of service are not shown here.');
  });

  it('sin fecha solo va la segunda frase', () => {
    for (const asOf of [null, undefined, 'soon']) {
      // Sin el helper: su `asOf` por defecto se aplicaría al undefined, que aquí es el caso a probar
      const noDate = (grade: StopAccessibility, station: boolean, locale: 'es' | 'en') =>
        describeAccessibility({ grade, station, locale, asOf }).notes;
      expect(noDate('total', true, 'es')).toEqual([ES.station.total[1], ES.surveyNoDate]);
      expect(noDate('none', false, 'es')).toEqual([ES.stop.none[1], ES.busNote, ES.surveyNoDate]);
      expect(noDate('partial', false, 'en')).toEqual([EN.stop.partial[1], EN.busNote, EN.surveyNoDate]);
    }
  });
});

describe('diccionarios', () => {
  const keysOf = (dict: Record<string, string>): string[] => Object.keys(dict).filter((key) => key.startsWith('access.'));

  it('paridad es/en en las claves access.*', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(es).sort());
    expect(keysOf(es).length).toBeGreaterThan(0);
  });

  it('nada queda sin traducir al inglés', () => {
    for (const key of keysOf(es)) {
      expect(en[key as keyof typeof en], key).not.toBe(es[key as keyof typeof es]);
    }
  });

  it('toda etiqueta y explicación resuelve a texto real en ambos idiomas (t() nunca devuelve la clave)', () => {
    for (const grade of GRADES) {
      for (const station of [true, false]) {
        for (const locale of ['es', 'en'] as const) {
          const result = info(grade, station, locale);
          expect(result.label).not.toContain('access.');
          expect(result.label.length).toBeGreaterThan(0);
          for (const note of result.notes) {
            expect(note).not.toContain('access.');
            expect(note.length).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(t('es', 'access.noneStation')).not.toBe(t('es', 'access.noneStationInfo'));
    expect(t('en', 'access.noneStation')).not.toBe(t('en', 'access.noneStopInfo'));
  });
});
