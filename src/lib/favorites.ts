import { clientLocale, t } from './i18n';

export interface LocalFavorite {
  stopId: string;
  name: string;
  alias: string | null;
  lines: string[];
  savedAt: string;
}

export type FavoriteItem = LocalFavorite;

/** Lapida de borrado (ANDROID_PETICIONES.md #5): al quitar un favorito se deja rastro con
 *  timestamp para que el merge de sincronización sepa que fue BORRADO (y cuándo) y no lo
 *  resucite otro dispositivo que todavía lo tiene. */
export interface RemovedFavorite {
  stopId: string;
  removedAt: string;
}

/** Documento local versionado: la MISMA forma que el export, sin exportedAt */
interface FavoritesDoc {
  version: number;
  favorites: LocalFavorite[];
  removed?: RemovedFavorite[];
}

/** Formato de export/import por archivo, QR, enlace y vault cifrado (F2) */
export interface FavoritesExport {
  version: number;
  exportedAt: string;
  favorites: LocalFavorite[];
  removed?: RemovedFavorite[];
}

const LOCAL_KEY = 'madmovil:favorites';
export const FAVORITES_FORMAT_VERSION = 1;
export const MAX_LINES_PER_STOP = 20;
// Las lapidas se purgan a los 6 meses: el vault caduca a los 6 meses sin sincronizar, así
// que una lapida más vieja que eso ya no puede encontrarse con el favorito que mató
export const TOMBSTONE_MAX_AGE_MS = 183 * 24 * 60 * 60 * 1000;

// Favoritos mixtos EMT/CRTM: el stopId CRTM lleva prefijo "crtm:" (68 códigos cortos
// colisionan con stopIds EMT).
export function isCrtmStopId(stopId: string): boolean {
  return stopId.startsWith('crtm:');
}

export function crtmStopCode(stopId: string): string {
  return stopId.slice('crtm:'.length);
}

export function stopUrl(stopId: string): string {
  return isCrtmStopId(stopId) ? `/parada/crtm/${encodeURIComponent(crtmStopCode(stopId))}` : `/parada/${encodeURIComponent(stopId)}`;
}

// Imports sin savedAt (fichero/QR/enlace/vault editados a mano): centinela 1970 para que
// NUNCA ganen el merge por fecha contra un favorito local real; la lectura de
// localStorage conserva su default de "ahora"
const IMPORT_MISSING_SAVED_AT = new Date(0).toISOString();

function normalizeFavorite(raw: Partial<LocalFavorite>, missingSavedAt: string = new Date().toISOString()): LocalFavorite | null {
  if (typeof raw.stopId !== 'string' || !raw.stopId.trim()) return null;
  const lines = Array.isArray(raw.lines)
    ? [...new Set(raw.lines.filter((l): l is string => typeof l === 'string' && l.length > 0))].slice(0, MAX_LINES_PER_STOP)
    : [];
  return {
    stopId: raw.stopId,
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : raw.stopId,
    alias: typeof raw.alias === 'string' && raw.alias.length > 0 ? raw.alias : null,
    lines,
    savedAt: typeof raw.savedAt === 'string' && !Number.isNaN(Date.parse(raw.savedAt)) ? raw.savedAt : missingSavedAt,
  };
}

// Acepta el doc versionado { version, favorites, removed? } y el array pelado legado (< F1)
function favoritesFromDoc(parsed: unknown, missingSavedAt?: string): LocalFavorite[] {
  const list: unknown = Array.isArray(parsed) ? parsed : (parsed as Partial<FavoritesDoc> | null)?.favorites;
  if (!Array.isArray(list)) return [];
  return list
    .map((f) => normalizeFavorite(f as Partial<LocalFavorite>, missingSavedAt))
    .filter((f): f is LocalFavorite => f !== null);
}

/** Lapidas del doc: normalizadas (stopId + fecha válida), dedup por stopId quedándose la
 *  más reciente y PURGADAS por edad (más de 6 meses no pueden cruzarse con nada) */
function removedFromDoc(parsed: unknown): RemovedFavorite[] {
  const list: unknown = Array.isArray(parsed) ? [] : (parsed as Partial<FavoritesDoc> | null)?.removed;
  if (!Array.isArray(list)) return [];
  const byStop = new Map<string, RemovedFavorite>();
  const cutoff = Date.now() - TOMBSTONE_MAX_AGE_MS;
  for (const raw of list) {
    const r = raw as Partial<RemovedFavorite>;
    if (typeof r.stopId !== 'string' || !r.stopId.trim()) continue;
    const at = typeof r.removedAt === 'string' ? Date.parse(r.removedAt) : Number.NaN;
    if (Number.isNaN(at)) continue;
    if (at < cutoff) continue;
    const prev = byStop.get(r.stopId);
    if (!prev || at > Date.parse(prev.removedAt)) byStop.set(r.stopId, { stopId: r.stopId, removedAt: r.removedAt as string });
  }
  return [...byStop.values()];
}

interface LocalState {
  favorites: LocalFavorite[];
  removed: RemovedFavorite[];
}

function readLocalState(): LocalState {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null');
    return { favorites: favoritesFromDoc(parsed), removed: removedFromDoc(parsed) };
  } catch {
    return { favorites: [], removed: [] };
  }
}

function writeLocalState({ favorites, removed }: LocalState): void {
  const doc: FavoritesDoc = { version: FAVORITES_FORMAT_VERSION, favorites };
  if (removed.length > 0) doc.removed = removed;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(doc));
  } catch {
    throw new Error(t(clientLocale(), 'fav.saveError'));
  }
  window.dispatchEvent(new CustomEvent('favorites:changed', { detail: { count: favorites.length } }));
}

export function getLocalFavorites(): LocalFavorite[] {
  return readLocalState().favorites;
}

/** Estado local completo (favoritos + lapidas) para el motor de sincronización */
export function getLocalVaultState(): { favorites: LocalFavorite[]; removed: RemovedFavorite[] } {
  return readLocalState();
}

/** Escritura completa del estado local (favorites + lapidas): el merge del vault */
export function setLocalVaultState(favorites: LocalFavorite[], removed: RemovedFavorite[]): void {
  writeLocalState({ favorites, removed });
}

function setLocalFavorites(favorites: LocalFavorite[]): void {
  writeLocalState({ favorites, removed: readLocalState().removed });
}

export async function getFavorites(): Promise<LocalFavorite[]> {
  return getLocalFavorites();
}

export async function getFavorite(stopId: string): Promise<LocalFavorite | null> {
  return getLocalFavorites().find((f) => f.stopId === stopId) ?? null;
}

// Los arrivals pueden traer la línea con sufijo de sentido ("150/1"); el favorito guarda el label canónico ("150")
export function matchesFavoriteLine(arrivalLine: string, label: string): boolean {
  return arrivalLine === label || arrivalLine.startsWith(`${label}/`);
}

export async function addFavorite(stop: { stopId: string; name: string; alias?: string | null; lines?: string[] }): Promise<void> {
  const state = readLocalState();
  if (!state.favorites.some((f) => f.stopId === stop.stopId)) {
    state.favorites.unshift({ stopId: stop.stopId, name: stop.name, alias: stop.alias ?? null, lines: stop.lines ?? [], savedAt: new Date().toISOString() });
    // re-añadir gana al borrado: se retira la lapida local (la savedAt nueva ya vencería a
    // cualquier removedAt remoto en el merge, pero así el doc no arrastra lapidas muertas)
    state.removed = state.removed.filter((r) => r.stopId !== stop.stopId);
    writeLocalState(state);
  }
}

// PATCH: reemplaza alias y/o el CONJUNTO COMPLETO de lines (no incremental)
export async function updateFavorite(stopId: string, patch: { alias?: string | null; lines?: string[] }): Promise<void> {
  const locals = getLocalFavorites();
  const fav = locals.find((f) => f.stopId === stopId);
  if (!fav) {
    throw new Error(t(clientLocale(), 'fav.notFoundError'));
  }
  if (patch.alias !== undefined) fav.alias = patch.alias;
  if (patch.lines !== undefined) fav.lines = [...new Set(patch.lines)].slice(0, MAX_LINES_PER_STOP);
  setLocalFavorites(locals);
}

export async function removeFavorite(stopId: string): Promise<void> {
  const state = readLocalState();
  const favorites = state.favorites.filter((f) => f.stopId !== stopId);
  // Lapida: si solo se filtrara la lista, el borrado no deja rastro y el merge con otro
  // dispositivo que aún lo tiene lo resucitaría (ANDROID_PETICIONES.md #5)
  const removedAt = new Date().toISOString();
  const tomb = state.removed.find((r) => r.stopId === stopId);
  if (tomb) tomb.removedAt = removedAt;
  else state.removed.push({ stopId, removedAt });
  writeLocalState({ favorites, removed: state.removed });
}

// —— Export / import (F1) ————————————————————————————————————————————————————

export function exportFavorites(): FavoritesExport {
  const state = readLocalState();
  const doc: FavoritesExport = { version: FAVORITES_FORMAT_VERSION, exportedAt: new Date().toISOString(), favorites: state.favorites };
  // Las lapidas viajan en el vault (propagan los borrados); los importadores de ARCHIVO
  // las ignoran (importar nunca borra nada)
  if (state.removed.length > 0) doc.removed = state.removed;
  return doc;
}

export function exportFavoritesJson(): string {
  return JSON.stringify(exportFavorites());
}

/** Valida un doc versionado (fichero, QR, enlace o vault) y devuelve el parsed JSON */
function parseDocChecked(raw: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error(t(clientLocale(), 'backup.invalid'));
  }
  const version = Array.isArray(parsed) ? 1 : (parsed as Partial<FavoritesExport> | null)?.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > FAVORITES_FORMAT_VERSION) {
    throw new Error(t(clientLocale(), 'backup.unsupportedVersion', { version: String(version) }));
  }
  return parsed;
}

/** Valida una copia (archivo, QR, enlace o vault) y devuelve los favoritos que contiene.
 *  allowEmpty: el vault remoto puede contener legítimamente una lista vacía.
 *  Las lapidas del doc se IGNORAN aquí: importar (archivo/QR/enlace) nunca borra nada. */
export function parseFavoritesDoc(raw: string, opts: { allowEmpty?: boolean } = {}): LocalFavorite[] {
  const parsed = parseDocChecked(raw);
  const favorites = favoritesFromDoc(parsed, IMPORT_MISSING_SAVED_AT);
  if (favorites.length === 0 && !opts.allowEmpty) {
    throw new Error(t(clientLocale(), 'backup.invalid'));
  }
  return favorites;
}

export interface VaultDoc {
  favorites: LocalFavorite[];
  removed: RemovedFavorite[];
}

/** Doc del vault remoto descifrado: favoritos + lapidas (normalizadas y purgadas por edad).
 *  Sin check de vacío: el vault puede estar legítimamente vacío. */
export function parseVaultDoc(raw: string): VaultDoc {
  const parsed = parseDocChecked(raw);
  return { favorites: favoritesFromDoc(parsed, IMPORT_MISSING_SAVED_AT), removed: removedFromDoc(parsed) };
}

export function parseImportedFavorites(raw: string): LocalFavorite[] {
  return parseFavoritesDoc(raw);
}

export interface ImportPlan {
  added: LocalFavorite[];
  replaced: LocalFavorite[];
  unchanged: LocalFavorite[];
}

/** Merge por stopId: gana el savedAt más reciente (la copia existente gana los empates) */
export function planImport(incoming: LocalFavorite[]): ImportPlan {
  const deduped = new Map<string, LocalFavorite>();
  for (const f of incoming) {
    const prev = deduped.get(f.stopId);
    if (!prev || Date.parse(f.savedAt) > Date.parse(prev.savedAt)) deduped.set(f.stopId, f);
  }
  const plan: ImportPlan = { added: [], replaced: [], unchanged: [] };
  const existing = new Map(getLocalFavorites().map((f) => [f.stopId, f]));
  for (const f of deduped.values()) {
    const current = existing.get(f.stopId);
    if (!current) plan.added.push(f);
    else if (Date.parse(f.savedAt) > Date.parse(current.savedAt)) plan.replaced.push(f);
    else plan.unchanged.push(current);
  }
  return plan;
}

/** Aplica un plan ya confirmado: sustituye en su sitio y antepone las nuevas.
 *  Importar = decisión explícita de TENER esos favoritos: se retiran las lapidas de lo
 *  añadido/reemplazado (importar nunca borra y no debe dejar un borrado pendiente que el
 *  próximo merge ejecute sobre lo que el usuario acaba de traer). */
export function applyImport(plan: ImportPlan): void {
  const state = readLocalState();
  const merged = state.favorites.map((f) => plan.replaced.find((r) => r.stopId === f.stopId) ?? f);
  const revived = new Set([...plan.added, ...plan.replaced].map((f) => f.stopId));
  const removed = state.removed.filter((r) => !revived.has(r.stopId));
  writeLocalState({ favorites: [...plan.added, ...merged], removed });
}

/** Igualdad de contenido entre dos listas de favoritos (local vs vault remoto descifrado),
 *  independiente del orden de la lista y de exportedAt. Estricta ante la duda devuelve
 *  false — subir de más es seguro, no subir de menos no lo es. */
export function sameFavorites(a: LocalFavorite[], b: LocalFavorite[]): boolean {
  if (a.length !== b.length) return false;
  // JSON.stringify de la tupla evita colisiones de separadores que un join sufriría
  const keyOf = (f: LocalFavorite): string => JSON.stringify([f.stopId, f.name, f.alias, f.lines, f.savedAt]);
  const ka = a.map(keyOf).sort();
  const kb = b.map(keyOf).sort();
  return ka.every((k, i) => k === kb[i]);
}

/** Igualdad del estado completo de sincronización (favoritos + lapidas): decide si el pull
 *  tiene que hacer PUT del resultado. Mismo criterio estricto que sameFavorites. */
export function sameVaultState(
  a: { favorites: LocalFavorite[]; removed: RemovedFavorite[] },
  b: { favorites: LocalFavorite[]; removed: RemovedFavorite[] },
): boolean {
  const ra = Array.isArray(a?.removed) ? a.removed : [];
  const rb = Array.isArray(b?.removed) ? b.removed : [];
  if (!sameFavorites(a.favorites, b.favorites)) return false;
  if (ra.length !== rb.length) return false;
  const byStop = new Map(rb.map((r) => [r.stopId, r.removedAt]));
  return ra.every((r) => byStop.get(r.stopId) === r.removedAt);
}

// —— Merge de sincronización (ANDROID_PETICIONES.md #5) ——————————————————————————

export interface VaultMerge {
  favorites: LocalFavorite[];
  removed: RemovedFavorite[];
}

/** Merge local↔remoto del vault: unión de favoritos por stopId (gana el savedAt más
 *  reciente; el empate se queda con el LOCAL, que se evalúa primero), unión de lapidas por
 *  stopId (gana el removedAt más reciente) y el borrado se aplica cuando la lapida es
 *  POSTERIOR al savedAt del favorito — re-añadir después del borrado lo revive. El orden
 *  de la lista resultante preserva el local y añade los remotos nuevos al final.
 *  Normaliza entradas incompletas (sin removed → vacío): la app Android porta esta lógica
 *  y un doc viejo/manual puede venir sin el campo. */
export function mergeVaultState(
  local: { favorites: LocalFavorite[]; removed: RemovedFavorite[] },
  remote: { favorites: LocalFavorite[]; removed: RemovedFavorite[] },
): VaultMerge {
  const localFavorites = Array.isArray(local?.favorites) ? local.favorites : [];
  const localRemoved = Array.isArray(local?.removed) ? local.removed : [];
  const remoteFavorites = Array.isArray(remote?.favorites) ? remote.favorites : [];
  const remoteRemoved = Array.isArray(remote?.removed) ? remote.removed : [];
  const byStop = new Map<string, LocalFavorite>();
  for (const f of [...localFavorites, ...remoteFavorites]) {
    const prev = byStop.get(f.stopId);
    if (!prev || Date.parse(f.savedAt) > Date.parse(prev.savedAt)) byStop.set(f.stopId, f);
  }
  const removedByStop = new Map<string, RemovedFavorite>();
  for (const r of [...localRemoved, ...remoteRemoved]) {
    const prev = removedByStop.get(r.stopId);
    if (!prev || Date.parse(r.removedAt) > Date.parse(prev.removedAt)) removedByStop.set(r.stopId, r);
  }
  const favorites = [...byStop.values()].filter((f) => {
    const tomb = removedByStop.get(f.stopId);
    return !tomb || Date.parse(f.savedAt) > Date.parse(tomb.removedAt);
  });
  return { favorites, removed: [...removedByStop.values()] };
}
