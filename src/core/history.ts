export const HISTORY_LIMIT = 100;

export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** Clave del último cambio, para fusionar ediciones seguidas del mismo campo. */
  readonly lastKey: string | null;
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastKey: null };
}

/**
 * Registra un estado nuevo. Con la misma clave que el cambio anterior se reemplaza el
 * presente en vez de apilar: escribir "Hola" en un campo es un solo paso de deshacer.
 */
export function commit<T>(history: History<T>, next: T, key: string | null = null, limit = HISTORY_LIMIT): History<T> {
  if (Object.is(next, history.present)) return history;
  if (key !== null && key === history.lastKey) {
    return { past: history.past, present: next, future: [], lastKey: key };
  }
  const past = [...history.past, history.present];
  return { past: past.slice(Math.max(0, past.length - limit)), present: next, future: [], lastKey: key };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    lastKey: null,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: rest, lastKey: null };
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0;
}

/** Corta la fusión de ediciones: el próximo cambio abre un paso nuevo aunque repita la clave. */
export function sealHistory<T>(history: History<T>): History<T> {
  return history.lastKey === null ? history : { ...history, lastKey: null };
}
