// Línea de una parada CRTM a partir de su label. Los labels se repiten entre redes ('1' es
// metro, interurbana y una docena de urbanas), así que la red de la parada manda sobre el
// municipio. Casos reales de producción (2026-12-29): Sol enlazaba su L1 a un urbano de
// Colmenar Viejo porque ni la estación ni esa línea traen municipio.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crtmStopNetworks, resolveCrtmStopLine } from '../src/lib/crtm';
import type { CrtmLineSummary, CrtmNetwork } from '../src/types/crtm';

const line = (label: string, routeId: string, network: CrtmNetwork, municipality: string | null, color: string) =>
  ({ label, routeId, network, municipality, color, name: routeId, url: '' }) as CrtmLineSummary;

const LINES = [
  line('1', '4__1___', 'metro', 'Madrid', '2DBEF0'),
  line('1', '9__1__045_', 'urban', null, 'E60003'),
  line('1', '9__1__065_', 'urban', 'Getafe', 'E60003'),
  line('2', '4__2___', 'metro', 'Madrid', 'ED1C24'),
  line('2', '9__2__045_', 'urban', null, 'E60003'),
  line('2', '9__2__013_', 'urban', 'Aranjuez', 'E60003'),
  line('12', '4__12___', 'metro', 'Getafe', 'A49A00'),
  line('ML1', '10__ML1___', 'ml', 'Madrid', '3A7DDA'),
  line('C5', '10T_C5', 'cercanias', 'Madrid', 'FECB00'),
  line('428', '8__428___', 'interurban', 'Getafe', '8EBF42'),
];

const resolve = (code: string, municipality: string | null, label: string) =>
  resolveCrtmStopLine({ code, municipality }, label, LINES)?.routeId ?? null;

describe('resolveCrtmStopLine', () => {
  it.each([
    ['metro sin municipio (Sol)', '4_12', null, '1', '4__1___'],
    ['metro en un municipio con urbano del mismo número', '4_226', 'Getafe', '1', '4__1___'],
    ['metro con label único', '4_226', 'Getafe', '12', '4__12___'],
    ['metro ligero', '10_1', 'Madrid', 'ML1', '10__ML1___'],
    ['cercanías', 'r_18000', null, 'C5', '10T_C5'],
    ['interurbano con label único', '06002', 'Madrid', '428', '8__428___'],
    ['urbano por municipio', '08001', ' Getafe ', '1', '9__1__065_'],
  ])('%s', (_name, code, municipality, label, expected) => {
    expect(resolve(code, municipality, label)).toBe(expected);
  });

  it('un bus nunca resuelve a metro: sin urbano de su municipio queda sin enlace (09478)', () => {
    expect(resolve('09478', 'Madrid', '2')).toBeNull();
  });

  it('municipio desconocido en la parada y en la línea no es una coincidencia', () => {
    expect(resolve('08001', null, '1')).toBeNull();
  });
});

describe('crtmStopNetworks', () => {
  it.each([
    ['4_12', ['metro']],
    ['10_5', ['ml']],
    ['r_18000', ['cercanias']],
    ['06002', ['interurban', 'urban']],
    ['40012', ['interurban', 'urban']],
  ])('%s → %j', (code, expected) => {
    expect(crtmStopNetworks(code)).toEqual(expected);
  });
});

describe('crtmLineColorInStop', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('../src/lib/api', () => ({ getCrtmLines: () => Promise.resolve({ count: LINES.length, lines: LINES }) }));
  });
  afterEach(() => vi.doUnmock('../src/lib/api'));

  it('metro en un municipio con urbano del mismo número: el color de metro, no el del bus', async () => {
    const { ensureCrtmLineColors, crtmLineColorInStop } = await import('../src/lib/crtmlinecolors');
    const { accessibleChipColors } = await import('../src/lib/contrast');
    await ensureCrtmLineColors();
    const metro = accessibleChipColors('#2DBEF0').background;
    const urban = accessibleChipColors('#E60003').background;
    expect(crtmLineColorInStop('1', { stopCode: '4_226', municipality: 'Getafe' })?.color).toBe(metro);
    expect(crtmLineColorInStop('1', { stopCode: '4_12', municipality: null })?.color).toBe(metro);
    expect(crtmLineColorInStop('1', { stopCode: '08001', municipality: 'Getafe' })?.color).toBe(urban);
  });
});
