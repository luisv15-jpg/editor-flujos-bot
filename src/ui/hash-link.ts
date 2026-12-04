import { useEffect } from 'react';
import type { StartOptions } from '../store/actions';
import { useEditor, type PanelTab } from '../store/editor-store';

// Map y no objeto: "#toString" no debe encontrar nada heredado.
const TAB_BY_HASH: ReadonlyMap<string, PanelTab> = new Map([
  ['simulador', 'simulator'],
  ['problemas', 'problems'],
]);

const HASH_BY_TAB: Readonly<Record<PanelTab, string>> = {
  inspector: '',
  simulator: 'simulador',
  problems: 'problemas',
};

/**
 * Enlaces directos por hash (GitHub Pages no reescribe rutas): #simulador,
 * #problemas o #nodo=id para abrir el editor con ese nodo elegido y centrado.
 */
export function readStartLink(hash: string): StartOptions {
  let value: string;
  try {
    value = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return { panel: 'inspector', nodeId: null };
  }
  if (value.startsWith('nodo=')) return { panel: 'inspector', nodeId: value.slice('nodo='.length) };
  return { panel: TAB_BY_HASH.get(value) ?? 'inspector', nodeId: null };
}

/** Refleja la pestaña activa en la URL sin agregar entradas al historial del navegador. */
export function useHashSync(): void {
  const panel = useEditor((state) => state.panel);
  useEffect(() => {
    const target = HASH_BY_TAB[panel];
    const current = window.location.hash.replace(/^#/, '');
    if (current === target || (target === '' && current.startsWith('nodo='))) return;
    const url = `${window.location.pathname}${window.location.search}${target === '' ? '' : `#${target}`}`;
    window.history.replaceState(null, '', url);
  }, [panel]);
}
