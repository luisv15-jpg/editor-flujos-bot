import { useEffect, useRef } from 'react';

interface ImportErrorsDialogProps {
  readonly errors: readonly string[];
  readonly onClose: () => void;
}

/** Diálogo modal nativo: trae el foco atrapado y Escape sin código extra. */
export function ImportErrorsDialog({ errors, onClose }: ImportErrorsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby="import-errors-title" onClose={onClose}>
      <h2 id="import-errors-title" className="dialog__title">
        No se importó el archivo
      </h2>
      <p className="dialog__text">El flujo actual no cambió. Esto es lo que hay que corregir en el JSON:</p>
      <ul className="dialog__list">
        {errors.map((error, index) => (
          <li key={`${index}:${error}`}>{error}</li>
        ))}
      </ul>
      <form method="dialog" className="dialog__actions">
        <button type="submit" className="btn btn--primary" autoFocus>
          Entendido
        </button>
      </form>
    </dialog>
  );
}
