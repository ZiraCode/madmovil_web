// Accesibilidad de la parada según el Consorcio de Transportes de Madrid (PR #18 de
// madmovil_server, ANDROID_PETICIONES.md #6): el grado de las capas *_Estaciones del CRTM,
// leído de la respuesta que cada ficha YA pide en SSR — /stops/detail en EMT y
// /crtm/stops/search en CRTM (el mismo artefacto que el bloque stop de /crtm/stops/arrivals,
// que la web no pide en servidor desde W3) — sin peticiones nuevas. Es OTRO dato que el
// `accessible` de cada tren de Cercanías (vehículo).
// Port de Accessibility / StopActivity de la app Android: mismas etiquetas y textos, la misma
// regla bus/estación y el símbolo tachado con 'none'. El grado NUNCA se supone: null, ausente
// o desconocido = sin dato y la ficha no pinta nada.
import { t, type Locale, type MessageKey } from './i18n';
import type { StopAccessibility } from '../types/api';

/** Valor del API → grado; null para sin dato o desconocido (nunca se interpreta) */
export function accessibilityFromApi(value: unknown): StopAccessibility | null {
  return value === 'total' || value === 'partial' || value === 'none' ? value : null;
}

/** Fecha del snapshot ('YYYY-MM-DD') → "mayo de 2026" / "May 2026"; null si falta o no es válida */
export function accessibilityMonth(locale: Locale, asOf: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asOf ?? '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // UTC a propósito: el mes es el del string, sin depender de la zona horaria del runtime
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export interface StopAccessibilityData {
  grade: StopAccessibility;
  /** Fecha del snapshot del Consorcio ('YYYY-MM-DD'); null si no viaja */
  asOf: string | null;
}

/**
 * Grado + fecha tal cual llegan en la respuesta del API. Sin dato (null, clave ausente o valor
 * desconocido) → null y la ficha no pinta nada. A EMT le llega el detail entero (los dos campos
 * juntos); la ficha CRTM compone el grado de la parada con la fecha del listado. La entrada es
 * JSON del API sin validar: por eso admite unknown y nunca se fia de sus tipos.
 */
export function readStopAccessibility(source: { accessibility?: unknown; accessibilityAsOf?: unknown }): StopAccessibilityData | null {
  const grade = accessibilityFromApi(source.accessibility);
  if (!grade) return null;
  return { grade, asOf: typeof source.accessibilityAsOf === 'string' ? source.accessibilityAsOf : null };
}

export interface StopAccessibilityInfo {
  grade: StopAccessibility;
  /** Etiqueta corta del grado: viaja SIEMPRE con el símbolo, que va solo decorativo */
  label: string;
  /** 'none': el símbolo va TACHADO (silla con una barra) para no decir lo contrario que el texto */
  struck: boolean;
  /** Párrafos de la explicación: significado, (solo bus) "se refiere a la parada" y nota del snapshot */
  notes: string[];
}

// 'station' = estación (metro, metro ligero, cercanías); 'stop' = parada de autobús (EMT,
// urbanos, interurbanos), donde el grado describe el poste (bordillo, andén), no los vehículos
const LABEL: Record<StopAccessibility, { station: MessageKey; stop: MessageKey }> = {
  total: { station: 'access.total', stop: 'access.total' },
  partial: { station: 'access.partial', stop: 'access.partial' },
  none: { station: 'access.noneStation', stop: 'access.noneStop' },
};

const MEANING: Record<StopAccessibility, { station: MessageKey; stop: MessageKey }> = {
  total: { station: 'access.totalStation', stop: 'access.totalStop' },
  partial: { station: 'access.partialStation', stop: 'access.partialStop' },
  none: { station: 'access.noneStationInfo', stop: 'access.noneStopInfo' },
};

export function describeAccessibility(opts: { grade: StopAccessibility; asOf?: string | null; station: boolean; locale: Locale }): StopAccessibilityInfo {
  const { grade, asOf, station, locale } = opts;
  const kind = station ? 'station' : 'stop';
  const notes = [t(locale, MEANING[grade][kind])];
  if (!station) notes.push(t(locale, 'access.stopNotBuses'));
  // Sin fecha del snapshot solo va la segunda frase
  const month = accessibilityMonth(locale, asOf);
  notes.push(month ? t(locale, 'access.asOf', { month }) : t(locale, 'access.noDate'));
  return { grade, label: t(locale, LABEL[grade][kind]), struck: grade === 'none', notes };
}
