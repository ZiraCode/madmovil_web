export interface ApiResponse<T> {
  status: 'success' | 'error';
  message: string;
  data?: T;
  timestamp: string;
}

// Grado de accesibilidad de la PARADA según el Consorcio de Transportes (grado de las capas
// *_Estaciones del CRTM; PR #18 de madmovil_server, ANDROID_PETICIONES.md #6). Es OTRO dato
// que el `accessible` de cada tren de Cercanías (vehículo, GTFS-RT de Renfe): no tienen por
// qué coincidir. null, clave ausente o valor desconocido = sin dato: nunca se supone.
export type StopAccessibility = 'total' | 'partial' | 'none';

// Campos aditivos del grado. En las fichas viajan JUNTOS: en data de /stops/detail y de
// /stops/arrivals (EMT, al lado de stopId) y en el bloque stop de /crtm/stops/arrivals; en los
// listados el grado va en cada fila y accessibilityAsOf ('YYYY-MM-DD', la fecha del snapshot
// del CRTM) UNA vez a nivel de data. Opcionales: un artefacto ausente en el server o una
// respuesta cacheada de antes del despliegue no trae las claves
export interface StopAccessibilityFields {
  accessibility?: StopAccessibility | null;
  accessibilityAsOf?: string | null;
}

export interface Stop {
  stopId: string;
  name: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  lines: string[];
  // Listados (/stops/search, /stops/nearby): la fecha del snapshot va a nivel de data
  accessibility?: StopAccessibility | null;
}

export interface NearbyStop extends Stop {
  distanceM: number;
}

export interface BusArrival {
  line: string;
  destination: string;
  estimateArriveSec: number;
  arrivesInMin: number | null;
  distanceM: number;
  busId: number | null;
  busPosition: { latitude: number; longitude: number } | null;
}

export interface Line {
  lineId: string;
  label: string;
  nameA: string;
  nameB: string;
  group?: string;
  color?: string;
}

export interface StopLineInfo {
  line: string;
  label: string;
  direction: string;
  maxFreq: string;
  minFreq: string;
  headerA: string;
  headerB: string;
  startTime: string;
  stopTime: string;
  dayType: string;
}

export interface StopDetail extends StopAccessibilityFields {
  stopId: string;
  name: string;
  postalAddress: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  // null en muchas paradas (4455, 4135…), "61129" en otras (62)
  pmv: string | null;
  lines: StopLineInfo[];
}

// /stops/arrivals/:stopId: el grado y su fecha van en data, al lado de stopId (la cabecera de
// la ficha se pinta con lo que trae el tablón, sin más peticiones)
export interface StopArrivals extends StopAccessibilityFields {
  stopId: string;
  line: string | null;
  count: number;
  arrivals: BusArrival[];
}

export interface DirectionInfo {
  StartTime: string;
  StopTime: string;
  MinimunFrequency: string;
  MaximumFrequency: string;
  FrequencyText: string;
}

export interface LineTimetable {
  lineId: string;
  dayTypes: string[];
  schedules: {
    laboral?: DirectionInfo[];
    sabado?: DirectionInfo[];
    festivo?: DirectionInfo[];
  };
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: {
      type: string;
      coordinates: unknown;
    };
  }>;
}

export interface LineRoute {
  label: string;
  lineId: string;
  nameA: string;
  nameB: string;
  itinerary: {
    toA: GeoJSONFeatureCollection;
    toB: GeoJSONFeatureCollection;
  };
  stops: {
    toA: GeoJSONFeatureCollection;
    toB: GeoJSONFeatureCollection;
  };
}

export interface LineIncident {
  id: string;
  title: string;
  description: string;
  lines: string[];
  cause: string | null;
  effect: string | null;
  startsAt: string | null;
  endsAt: string | null;
  publishedAt: string | null;
  documentUrl: string | null;
}

export interface LineIncidents {
  label: string;
  count: number;
  lastBuildDate: string;
  incidents: LineIncident[];
}

export interface Favorite {
  id: string;
  stopId: string;
  alias: string | null;
  lines: string[];
  createdAt: string;
}

export interface CatalogCrtmLineRef {
  label: string;
  routeId: string;
}

// Contrato de GET /catalog: identificadores de las fichas indexables (los sitemaps
// dinámicos se generan a partir de aquí). crtm.generatedAt = fecha del pipeline; la web
// NO la consume desde W4 (auditoría CPU 2026-11-27: como lastmod diario era un falso
// signal de "cambiado" que disparaba el recrawl del catálogo entero), pero viaja en la
// respuesta y el campo queda como espejo del contrato del server
export interface CatalogData {
  emt: { lines: string[]; stops: string[] };
  crtm: { lines: CatalogCrtmLineRef[]; stops: string[]; generatedAt: string | null };
  degraded?: Array<'emt' | 'crtm'>;
}
