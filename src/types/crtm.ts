import type { StopAccessibility, StopAccessibilityFields } from './api';

export type CrtmNetwork = 'interurban' | 'urban' | 'ml' | 'metro' | 'cercanias';

// "Modo catálogo" (feed de Metro caducado en el CRTM): la línea, sus estaciones y su
// geometría se sirven, pero SIN horarios. Campos opcionales: si no vienen, todo funciona
// como siempre (cuando el CRTM republique el feed desaparecen solos del API).
export interface CrtmNoSchedule {
  calendarEnd: string; // 'YYYYMMDD'
  feedVersions: string[];
}

// Color de línea OPCIONAL (RRGGBB sin '#'): solo metro ligero lo publica; bus usa la paleta de red
export interface CrtmLineColors {
  color?: string;
  textColor?: string;
}

export interface CrtmLineSummary extends CrtmLineColors {
  label: string;
  routeId: string;
  name: string;
  network: CrtmNetwork;
  municipality: string;
  url: string;
  noSchedule?: boolean;
}

export interface CrtmStop {
  code: string;
  name: string;
  address: string;
  lat: number;
  lon: number;
  zone: string;
  // El pipeline del server no resuelve el municipio en todas las paradas (muniCoverage
  // ~0.98: la mitad de las estaciones de metro llegan a null) — SIEMPRE tolerar null
  municipality: string | null;
  lines: string[];
  // Grado de accesibilidad del Consorcio por parada (listados search/nearby): la fecha del
  // snapshot viaja UNA vez a nivel de data (accessibilityAsOf de la respuesta)
  accessibility?: StopAccessibility | null;
  // Ids de billete sencillo válidos en la parada (ANDROID_PETICIONES §7 del server): uno
  // por cada tipo de línea que pare. [] = sin dato (r_* a propósito: las zonas de Renfe no
  // son las coronas del CRTM); ausente en artefactos previos al 2026-12-14
  singleFares?: string[];
}

export interface CrtmNearbyStop extends CrtmStop {
  distanceM: number;
}

export interface CrtmDeparture {
  line: string;
  routeId: string;
  network: CrtmNetwork;
  headsign: string;
  dir: number;
  departureISO: string;
  dayOffset: 0 | 1;
  time: string;
}

export interface CrtmStopSchedule {
  stopCode: string;
  stop: {
    code: string;
    name: string;
    municipality: string | null;
    zone: string;
  };
  date: string;
  windowMin: number;
  count: number;
  departures: CrtmDeparture[];
  // Solo en estaciones de metro sin horarios (distinto de "sin salidas en la ventana")
  noScheduleData?: {
    networks: string[];
    calendarEnd: string;
    feedVersions: string[];
  };
}

// Modo fecha del schedule (/crtm/stops/schedule/:stopCode?date=YYYY-MM-DD): tablón teórico
// del día COMPLETO ordenado por hora efectiva. Horizonte [hoy, hoy+14] en hora de Madrid
// (festivos resueltos por el calendario GTFS). dayOffset es SIEMPRE 0 (la madrugada
// 00:00–06:00 llega del servicio del día anterior como hora de reloj real: no se calcula
// nada). NO trae windowMin (eso es el modo ventana). Techo: 1000 salidas por consulta →
// si count llega a 1000 avisar y filtrar por línea (&line=).
export interface CrtmDaySchedule {
  stopCode: string;
  stop: CrtmStopSchedule['stop'];
  date: string;
  count: number;
  departures: CrtmDeparture[];
  // Alguna salida usa la última generación conocida de un feed caducado/truncado →
  // avisar "horario teórico posiblemente obsoleto"
  calendarFallback?: boolean;
  noScheduleData?: CrtmStopSchedule['noScheduleData'];
}

export interface CrtmStopRef {
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export interface CrtmDirectionDetail {
  id: number;
  headsign: string;
  stops: CrtmStopRef[];
}

export interface CrtmServiceSummary {
  id: string;
  days: number[] | string;
  from: string;
  to: string;
  exceptions: Record<string, number> | string;
}

export interface CrtmLineDetailDoc extends CrtmLineColors {
  label: string;
  routeId: string;
  name: string;
  network: CrtmNetwork;
  municipality: string;
  url: string;
  tripCount: number;
  directions: CrtmDirectionDetail[];
  services: CrtmServiceSummary[];
  noSchedule?: CrtmNoSchedule;
}

export interface CrtmTimetableService extends CrtmServiceSummary {
  serviceIndex: number;
  first: string;
  last: string;
  trips: number;
}

export interface CrtmDirectionTimetable {
  id: number;
  headsign: string;
  first: string;
  last: string;
  trips: number;
  services: CrtmTimetableService[];
}

// Frecuencias aproximadas del último feed publicado (/crtm/lines/timetable, líneas de red
// en catálogo con frequencies.txt: hoy las de metro). "Cada cuánto pasa aprox." por
// dirección — NUNCA un horario (first/last siguen null): es un estimado, no vigencia.
// days = [lunes..domingo] con 1 = circula, MISMO formato que los days de los services
// (daysLabel lo pinta); from/to en convención GTFS HH:MM y pueden ser ≥24:00 (madrugada
// del día siguiente → gtfsTimeLabel). Keyar la sección por presencia del bloque, no por
// el message de la respuesta.
export interface CrtmIndicativeFreqBand {
  from: string;
  to: string;
  headwayMin: number;
}

export interface CrtmIndicativeFreqPattern {
  days: number[];
  bands: CrtmIndicativeFreqBand[];
}

export interface CrtmIndicativeFreqDirection {
  id: number;
  headsign: string;
  patterns: CrtmIndicativeFreqPattern[];
}

export interface CrtmIndicativeFreq {
  feedVersions: string[];
  directions: CrtmIndicativeFreqDirection[];
}

export interface CrtmTimetableDoc {
  label: string;
  routeId: string;
  name: string;
  network: CrtmNetwork;
  municipality: string;
  directions: CrtmDirectionTimetable[];
  noSchedule?: CrtmNoSchedule;
  indicativeFreq?: CrtmIndicativeFreq;
}

export interface CrtmLinesResponse {
  count: number;
  lines: CrtmLineSummary[];
}

export interface CrtmStopSearchResponse {
  count: number;
  returned: number;
  stops: CrtmStop[];
  /** Fecha del snapshot de accesibilidad ('YYYY-MM-DD'), una vez por listado */
  accessibilityAsOf?: string | null;
}

export interface CrtmNearbyResponse {
  count: number;
  stops: CrtmNearbyStop[];
  accessibilityAsOf?: string | null;
}

export interface CrtmLineDocsResponse<TDoc extends CrtmLineDetailDoc | CrtmTimetableDoc> {
  query: string;
  count: number;
  lines: TDoc[];
}

// Recorrido geométrico (/crtm/lines/route/:routeId): SIN paradas (detail ya las da).
// geometry es un MultiLineString con un tramo por hueco real del shape (>500 m);
// bounds es [W, S, E, N] para L.latLngBounds([[S, W], [N, E]]).
export interface CrtmDirectionRoute {
  id: number;
  headsign: string;
  shapeId: string;
  distanceM: number;
  pointCount: number;
  geometry: {
    type: 'MultiLineString';
    coordinates: [number, number][][];
  };
}

export interface CrtmLineRouteDoc extends CrtmLineColors {
  routeId: string;
  label: string;
  name: string;
  network: CrtmNetwork;
  municipality: string;
  toleranceM: number;
  bounds: [number, number, number, number];
  directions: CrtmDirectionRoute[];
}

// Incidencias de Cercanías (/crtm/lines/incidents/:routeId): el feed del widget oficial
// del CRTM SOLO publica la red cercanías (el resto de redes no se consultan). routeId del
// incidente null si la línea no está en los artefactos; stopCode null si la estación no
// resuelve a nuestro código r_* (se muestra solo el nombre, sin enlace). type: único
// valor conocido hoy 'AFF' (afectación).
export interface CrtmLineIncident {
  label: string;
  routeId: string | null;
  type: string;
  description: string;
  affectedStops: { name: string; stopCode: string | null }[];
}

export interface CrtmLineIncidents {
  query: string;
  label: string;
  routeId: string;
  network: CrtmNetwork;
  count: number;
  incidents: CrtmLineIncident[];
  attribution: string;
}

// Tablón RT de Cercanías y del widget del CRTM (/crtm/stops/arrivals/:stopCode, TODAS las
// paradas CRTM). En r_*: tablón teórico + overlay del GTFS-RT oficial de Renfe unido por
// tripId exacto — retrasos, cancelaciones, andén (vía), posición y número de tren,
// accesibilidad; los refuerzos (added) se inyectan desde el RT sin horario: dest/
// scheduledISO/time/dayOffset/dir llegan a null y solo estimatedISO/arrivesInMin van
// rellenos. En estaciones de metro (4_*): teleindicadores oficiales de Metro de Madrid
// (realtime.source 'metro-teleindicadores') con platform (andén) por item; si la fuente
// cae, degradación al widget con source 'crtm-widget' y SIN platform. Una línea sin doc
// en el feed (p. ej. L3) llega con routeId y dir a null: el chip se pinta por line y nada
// debe asumir dir. En bus/ML: estimaciones del SAE vía el widget oficial del CRTM —
// network/lineName/vehicle por item, sin delay/plataforma (realtime POR ITEM = SAE de su
// línea: false = hora teórica). Los intercambiadores modo 10 MEZCLAN redes (Pinar 10_1
// sirve ML1 + L1 + L4): distinguir SIEMPRE por item.network, los labels están duplicados
// entre redes. Sin feed RT el server degrada a tablón teórico con realtime.available:
// false (no es error; scheduledISO = estimatedISO, dayOffset puede ser 1).
export interface CrtmArrivalItem {
  line: string | null;
  routeId: string | null;
  // Solo flujo widget (no r_*): red del item (en degradado siempre presente)
  network?: CrtmNetwork;
  lineName?: string | null;
  dest: string | null;
  dir: number | null;
  scheduledISO: string | null;
  estimatedISO: string;
  arrivesInMin: number | null;
  dayOffset: 0 | 1 | null;
  time: string | null;
  realtime: boolean;
  // Código de vehículo del SAE (flujos no r_*; puede no llegar)
  vehicle?: string;
  tripId?: string;
  canceled?: boolean;
  delaySec?: number;
  // Andén/vía: r_* GTFS-RT de Renfe ("Vía N") y metro teleindicadores ("Andén N");
  // SOLO en el flujo sano — en degradación al widget no llega y no se pinta
  platform?: string;
  accessible?: boolean;
  trainId?: string;
  trainStatus?: string;
  trainPosition?: { latitude: number; longitude: number };
  stale?: boolean;
  added?: boolean;
}

export interface CrtmStopArrivals {
  stopCode: string;
  // El bloque stop lleva el grado de accesibilidad JUNTO a su fecha (no confundir con el
  // `accessible` de cada tren del array departures)
  stop: {
    code: string;
    name: string;
    municipality: string | null;
    zone: string | null;
  } & StopAccessibilityFields;
  date: string;
  windowMin: number;
  count: number;
  departures: CrtmArrivalItem[];
  realtime: {
    available: boolean;
    // 'crtm-widget' en el flujo SAE del widget (bus/ML, y metro en degradación);
    // 'metro-teleindicadores' en estaciones de metro (4_*) con los teleindicadores
    // oficiales de Metro de Madrid; ausente en Cercanías (GTFS-RT de Renfe)
    source?: 'crtm-widget' | 'metro-teleindicadores';
    feedTimestamp?: string;
  };
  attribution: string;
  noScheduleData?: CrtmStopSchedule['noScheduleData'];
}

export interface CrtmStatus {
  generatedAt: string;
  versions: Partial<Record<CrtmNetwork, {
    itemModified: number;
    zipBytes: number;
    feedVersions: string | string[];
    catalogOnly?: string;
  }>>;
  counts: {
    stopsKept: number;
    routes: Partial<Record<CrtmNetwork, number>>;
    lineDocs: Partial<Record<CrtmNetwork, number>>;
    trips: number;
    [key: string]: unknown;
  };
  shapes?: {
    bucket: string;
    count: number;
    totalBytes: number;
    maxBytes: number;
    maxRouteId: string;
  };
  attribution: string;
}
