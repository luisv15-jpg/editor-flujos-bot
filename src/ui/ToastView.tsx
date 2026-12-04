import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dismissToast, undoFlow } from '../store/actions';
import { useEditor } from '../store/editor-store';

const TOAST_MS = 5000;
const UNDOABLE_TOAST_MS = 8000;

export function ToastView() {
  const toast = useEditor((state) => state.toast);
  const present = useEditor((state) => state.history.present);
  const [paused, setPaused] = useState(false);
  const canUndo = toast?.undoes !== null && toast?.undoes === present;

  // El aviso no se va mientras el puntero o el foco están encima (WCAG 2.2.1).
  useEffect(() => {
    if (toast === null || paused) return undefined;
    const timer = window.setTimeout(() => dismissToast(toast.id), toast.undoes !== null ? UNDOABLE_TOAST_MS : TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast, paused]);

  return (
    <>
      <div className="toast-region" role="status" aria-live="polite">
        {toast !== null && toast.tone === 'info' && <ToastBody id={toast.id} message={toast.message} tone="info" canUndo={canUndo} onPause={setPaused} />}
      </div>
      <div className="toast-region" role="alert">
        {toast !== null && toast.tone === 'error' && <ToastBody id={toast.id} message={toast.message} tone="error" canUndo={false} onPause={setPaused} />}
      </div>
    </>
  );
}

interface ToastBodyProps {
  readonly id: number;
  readonly message: string;
  readonly tone: 'info' | 'error';
  readonly canUndo: boolean;
  readonly onPause: (paused: boolean) => void;
}

function ToastBody({ id, message, tone, canUndo, onPause }: ToastBodyProps) {
  return (
    <div
      key={id}
      className={`toast toast--${tone}`}
      onPointerEnter={() => onPause(true)}
      onPointerLeave={() => onPause(false)}
      onFocus={() => onPause(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onPause(false);
      }}
    >
      <span className="toast__text">{message}</span>
      {canUndo && (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            undoFlow();
            dismissToast(id);
          }}
        >
          Deshacer
        </button>
      )}
      <button type="button" className="btn btn--icon btn--quiet toast__close" aria-label="Cerrar aviso" onClick={() => dismissToast(id)}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
