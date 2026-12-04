import { useEffect } from 'react';
import { saveFlow, type KeyValueStore } from '../core/storage';
import { clearSelection, redoFlow, removeSelection, undoFlow } from '../store/actions';
import { getEditor, setEditor, useEditor } from '../store/editor-store';

const AUTOSAVE_DELAY_MS = 400;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Supr y Retroceso borran solo con el foco en el lienzo (o en ninguna parte): desde un
 * botón, una pestaña o un menú no deben borrar lo que está elegido detrás.
 */
function isDeleteKey(event: KeyboardEvent): boolean {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
  return event.target === document.body || (event.target instanceof Element && event.target.closest('#lienzo') !== null);
}

/**
 * Atajos globales. Dentro de los campos del inspector, Ctrl+Z usa el historial del
 * flujo (el valor del campo vive ahí); en el chat del simulador queda el deshacer nativo.
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const typing = isTyping(event.target);
      const inInspector = event.target instanceof HTMLElement && event.target.closest('.inspector') !== null;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
        if (typing && !inInspector) return;
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redoFlow();
        else undoFlow();
        return;
      }
      if (typing || (event.target instanceof Element && event.target.closest('dialog, [role="menu"]') !== null)) return;
      if (event.key === 'Escape') {
        if (getEditor().linking !== null) setEditor({ linking: null });
        else clearSelection();
        return;
      }
      if (isDeleteKey(event) && getEditor().selection !== null) {
        event.preventDefault();
        removeSelection();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** Guarda el flujo en localStorage poco después de cada cambio y al cerrar la pestaña. */
export function useAutosave(store: KeyValueStore | null): void {
  useEffect(() => {
    if (store === null) {
      setEditor({ saveState: { status: 'error', message: 'Sin guardado automático: exporta el JSON' } });
      return undefined;
    }
    let timer: number | undefined;
    let saved = getEditor().history.present;
    const save = (): void => {
      const flow = getEditor().history.present;
      if (flow === saved) return;
      const result = saveFlow(store, flow);
      saved = flow;
      setEditor({ saveState: result.ok ? { status: 'saved' } : { status: 'error', message: result.error } });
    };
    const unsubscribe = useEditor.subscribe((state, previous) => {
      if (state.history.present === previous.history.present) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(save, AUTOSAVE_DELAY_MS);
    });
    // En el celular, cambiar de app no siempre dispara pagehide; visibilitychange sí.
    const saveWhenHidden = (): void => {
      if (document.visibilityState === 'hidden') save();
    };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', saveWhenHidden);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', saveWhenHidden);
    };
  }, [store]);
}
