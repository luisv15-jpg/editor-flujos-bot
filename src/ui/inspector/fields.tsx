import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { Problem } from '../../engine';
import { sealEdits } from '../../store/actions';

export interface ControlProps {
  readonly id: string;
  readonly 'aria-describedby': string | undefined;
  readonly 'aria-invalid': true | undefined;
  readonly 'data-field': string;
  readonly onBlur: () => void;
}

interface FieldProps {
  readonly label: string;
  readonly fieldKey: string;
  readonly problems?: readonly Problem[];
  readonly hint?: ReactNode;
  readonly optional?: boolean;
  readonly children: (control: ControlProps) => ReactNode;
}

/**
 * Etiqueta visible, control, problemas del validador justo debajo y ayuda. El control
 * recibe aria-describedby apuntando a ambos, y aria-invalid si hay un error.
 */
export function Field({ label, fieldKey, problems = [], hint, optional = false, children }: FieldProps) {
  const id = useId();
  const problemId = `${id}-problema`;
  const hintId = `${id}-ayuda`;
  const hasError = problems.some((problem) => problem.severity === 'error');
  const describedBy = [problems.length > 0 ? problemId : '', hint !== undefined ? hintId : ''].filter(Boolean).join(' ');
  return (
    <div className={`field${hasError ? ' field--error' : problems.length > 0 ? ' field--warning' : ''}`}>
      <label htmlFor={id} className="field__label">
        {label}
        {optional && <span className="field__optional"> (opcional)</span>}
      </label>
      {children({
        id,
        'aria-describedby': describedBy === '' ? undefined : describedBy,
        'aria-invalid': hasError ? true : undefined,
        'data-field': fieldKey,
        onBlur: sealEdits,
      })}
      {problems.length > 0 && <ProblemLines id={problemId} problems={problems} />}
      {hint !== undefined && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}

export function ProblemLines({ id, problems }: { readonly id?: string; readonly problems: readonly Problem[] }) {
  return (
    <ul id={id} className="field__problems">
      {problems.map((problem) => (
        <li key={problem.id} className={`field__problem field__problem--${problem.severity}`}>
          {problem.severity === 'error' ? <CircleAlert size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
          <span>
            <span className="sr-only">{problem.severity === 'error' ? 'Error: ' : 'Advertencia: '}</span>
            {problem.message}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Problemas de un campo concreto del nodo. */
export function problemsFor(problems: readonly Problem[], field: string): Problem[] {
  return problems.filter((problem) => problem.field === field);
}
