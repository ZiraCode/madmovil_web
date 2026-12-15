import type { CrtmNetwork } from './crtm';

// Contrato de GET /fares (ANDROID_PETICIONES.md §7 del server): hoja de precios transcrita
// del BOCM, sin campos polimórficos (céntimos enteros, cada campo un solo tipo). El server
// aplica `upcoming` cuando llega su fecha, así que el bloque solo viaja si AÚN no está en
// vigor (el 1 de enero no depende de un despliegue). Los ids son estables por contrato:
// nunca se renombran, se pueden cachear.
export type FareKind = 'single' | 'tenTrips' | 'pass30' | 'passYoung' | 'tourist' | 'supplement' | 'free';

// Redes donde vale cada título: las 5 del CRTM + la EMT
export type FareNetwork = CrtmNetwork | 'emt';

export interface FareSource {
  id: string;
  name: string;
  url: string;
}

export interface FareProduct {
  id: string;
  kind: FareKind;
  /** Nombre oficial en español (dato del API, no se internacionaliza) */
  name: string;
  networks: FareNetwork[];
  /** Coronas donde vale; null = toda la red de sus networks */
  zones: string[] | null;
  /** Nº de zonas (10 viajes interurbanos y sencillos de Cercanías) */
  zoneCount: number | null;
  ageMin: number | null;
  ageMax: number | null;
  priceCents: number;
  /** Rango (sencillo de Metro zona A por estaciones hasta 31/12/2026) */
  priceMaxCents: number | null;
  /** Texto corto de la regla de precio variable */
  rule: string | null;
  sourceId: string;
  notes: string | null;
}

// Cambio aprobado pero aún no en vigor: el server lo aplica solo al llegar validFrom
export interface FareUpcoming {
  validFrom: string; // YYYY-MM-DD
  sourceId: string;
  products: FareProduct[]; // mismos ids que sustituye (o ids nuevos)
}

// Estado del chequeo diario del BOCM: unknownResolution = hay una resolución que la hoja no conoce
export interface FareFreshness {
  lastCheckedAt: string; // ISO
  unknownResolution: boolean;
  detail: string | null;
}

export interface FaresData {
  validFrom: string; // YYYY-MM-DD
  reviewedAt: string; // YYYY-MM-DD
  currency: string;
  sources: FareSource[];
  products: FareProduct[];
  upcoming: FareUpcoming | null;
  freshness: FareFreshness;
  knownResolutions: string[];
}
