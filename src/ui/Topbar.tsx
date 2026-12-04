import { Download, FileJson, Plus, Redo2, RotateCcw, Undo2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { parseFlowJson, serializeFlow, type Flow } from '../engine';
import { canRedo, canUndo } from '../core/history';
import { ADDABLE_KINDS } from '../core/operations';
import { SAMPLE_FLOW } from '../core/sample-flow';
import { addNodeOfKind, redoFlow, replaceWholeFlow, showToast, undoFlow } from '../store/actions';
import { currentFlow, problemsOf, useEditor } from '../store/editor-store';
import { ImportErrorsDialog } from './ImportErrorsDialog';
import { Menu, type MenuItem } from './Menu';
import { KIND_META } from './node-kinds';

const MAX_IMPORT_BYTES = 1_000_000;

export function Topbar() {
  const name = useEditor((state) => state.history.present.name);
  const undoable = useEditor((state) => canUndo(state.history));
  const redoable = useEditor((state) => canRedo(state.history));
  const saveState = useEditor((state) => state.saveState);
  const fileInput = useRef<HTMLInputElement>(null);
  const [importErrors, setImportErrors] = useState<readonly string[] | null>(null);

  const addItems: MenuItem[] = ADDABLE_KINDS.map((kind) => {
    const meta = KIND_META[kind];
    const Icon = meta.icon;
    return {
      id: kind,
      label: meta.label,
      hint: meta.hint,
      icon: <Icon className={`kind-icon kind-icon--${kind}`} size={16} aria-hidden="true" />,
      onSelect: () => addNodeOfKind(kind),
    };
  });

  const fileItems: MenuItem[] = [
    { id: 'export', label: 'Exportar JSON', icon: <Download size={16} aria-hidden="true" />, onSelect: exportCurrentFlow },
    { id: 'import', label: 'Importar JSON', icon: <Upload size={16} aria-hidden="true" />, onSelect: () => fileInput.current?.click() },
    {
      id: 'reset',
      label: 'Restablecer ejemplo',
      hint: 'Se puede deshacer con Ctrl+Z',
      icon: <RotateCcw size={16} aria-hidden="true" />,
      onSelect: () => replaceWholeFlow(SAMPLE_FLOW, 'Se cargó el ejemplo de la pollería.'),
    },
  ];

  const onFileChosen = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    try {
      const errors = await importFile(file);
      if (errors !== null) setImportErrors(errors);
    } catch (error) {
      setImportErrors([`No se pudo importar: ${error instanceof Error ? error.message : String(error)}`]);
    }
  };

  const closeImportErrors = (): void => {
    setImportErrors(null);
    document.getElementById('menu-archivo')?.focus();
  };

  return (
    <header className="topbar">
      <div className="brand">
        <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="6" />
          <rect x="5" y="7" width="9" height="7" rx="1.5" className="brand__a" />
          <rect x="18" y="18" width="9" height="7" rx="1.5" className="brand__b" />
          <path d="M14 10.5c5 0 0 11 4 11" className="brand__link" />
        </svg>
        <div className="brand__text">
          <h1 className="brand__app">Editor de flujos</h1>
          <span className="brand__flow" title={name}>
            {name}
          </span>
        </div>
      </div>
      <div className="topbar__actions">
        <Menu label="Agregar nodo" icon={<Plus size={16} aria-hidden="true" />} items={addItems} variant="primary" />
        <div className="btn-group" role="group" aria-label="Historial">
          <button type="button" className="btn btn--icon" onClick={undoFlow} disabled={!undoable} aria-label="Deshacer" title="Deshacer (Ctrl+Z)">
            <Undo2 size={18} aria-hidden="true" />
          </button>
          <button type="button" className="btn btn--icon" onClick={redoFlow} disabled={!redoable} aria-label="Rehacer" title="Rehacer (Ctrl+Shift+Z)">
            <Redo2 size={18} aria-hidden="true" />
          </button>
        </div>
        <Menu
          label="Archivo"
          icon={<FileJson size={16} aria-hidden="true" />}
          items={fileItems}
          align="end"
          compactLabel
          triggerId="menu-archivo"
        />
        <p className={`save-state${saveState.status === 'error' ? ' save-state--error' : ''}`} role="status">
          {saveState.status === 'saved' ? 'Guardado en este navegador' : saveState.message}
        </p>
      </div>
      <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} onChange={onFileChosen} />
      {importErrors !== null && <ImportErrorsDialog errors={importErrors} onClose={closeImportErrors} />}
    </header>
  );
}

function exportCurrentFlow(): void {
  const flow = currentFlow();
  const blob = new Blob([serializeFlow(flow)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slugify(flow.name) || 'flujo'}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const errors = problemsOf(flow).filter((problem) => problem.severity === 'error').length;
  showToast(
    errors === 0
      ? `Se descargó ${link.download}.`
      : `Se descargó ${link.download}, pero tiene ${errors} ${errors === 1 ? 'error' : 'errores'}: revisa la pestaña Problemas.`,
  );
}

/** Devuelve la lista de errores, o null si el flujo se importó. */
async function importFile(file: File): Promise<readonly string[] | null> {
  if (file.size > MAX_IMPORT_BYTES) return ['El archivo pesa más de 1 MB; un flujo exportado pesa mucho menos.'];
  let text: string;
  try {
    text = await file.text();
  } catch {
    return ['No se pudo leer el archivo.'];
  }
  const parsed = parseFlowJson(text);
  if (!parsed.ok) return parsed.error;
  loadImported(parsed.value, file.name);
  return null;
}

function loadImported(flow: Flow, fileName: string): void {
  replaceWholeFlow(flow, `Se importó ${fileName}. Ctrl+Z vuelve al flujo anterior.`);
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
