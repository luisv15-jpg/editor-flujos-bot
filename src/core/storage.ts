import { err, ok, parseFlow, parseFlowJson, serializeFlow, type Flow, type Result } from '../engine';

/** Lo mínimo de localStorage que se usa; en pruebas se reemplaza por un Map. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEY = 'editor-flujos-bot:flujo:v1';
/** Copia de un guardado que no se pudo leer, para no pisarlo con el ejemplo. */
export const BACKUP_KEY = `${STORAGE_KEY}:respaldo`;

export type LoadResult =
  | { readonly status: 'empty' }
  | { readonly status: 'loaded'; readonly flow: Flow }
  | { readonly status: 'invalid'; readonly reason: string; readonly backedUp: boolean };

export function loadFlow(store: KeyValueStore): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return { status: 'invalid', reason: 'El navegador no deja leer el almacenamiento local.', backedUp: false };
  }
  if (raw === null) return { status: 'empty' };
  const parsed = parseFlowJson(raw);
  if (parsed.ok) return { status: 'loaded', flow: parsed.value };
  return { status: 'invalid', reason: parsed.error[0] ?? 'Formato desconocido.', backedUp: backup(store, raw) };
}

function backup(store: KeyValueStore, raw: string): boolean {
  try {
    store.setItem(BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

/** Valida antes de escribir: nunca se guarda algo que después no se pueda volver a abrir. */
export function saveFlow(store: KeyValueStore, flow: Flow): Result<void, string> {
  const valid = parseFlow(flow);
  if (!valid.ok) return err(`No se guardó: ${valid.error[0] ?? 'el flujo no es válido'}`);
  try {
    store.setItem(STORAGE_KEY, serializeFlow(flow));
    return ok(undefined);
  } catch (error) {
    const full = error instanceof DOMException && error.name === 'QuotaExceededError';
    return err(full ? 'El almacenamiento del navegador está lleno.' : 'El navegador no deja guardar en el almacenamiento local.');
  }
}
