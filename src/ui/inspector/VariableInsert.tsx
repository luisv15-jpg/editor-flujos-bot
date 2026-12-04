import { Braces } from 'lucide-react';
import { LIMITS } from '../../engine';
import { showToast } from '../../store/actions';
import { Menu } from '../Menu';

interface VariableInsertProps {
  readonly names: readonly string[];
  readonly targetId: string;
  readonly value: string;
  readonly onInsert: (value: string) => void;
}

/** Menú para insertar {variable} donde quedó el cursor del campo de texto asociado. */
export function VariableInsert({ names, targetId, value, onInsert }: VariableInsertProps) {
  if (names.length === 0) return null;
  const insert = (name: string): void => {
    const field = document.getElementById(targetId);
    const token = `{${name}}`;
    const isText = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement;
    const start = isText ? (field.selectionStart ?? value.length) : value.length;
    const end = isText ? (field.selectionEnd ?? start) : start;
    const next = value.slice(0, start) + token + value.slice(end);
    if (next.length > LIMITS.text) {
      showToast(`El texto no puede pasar de ${LIMITS.text} caracteres.`, 'error');
      return;
    }
    onInsert(next);
    if (!isText) return;
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  };
  return (
    <div className="insert-var">
      <Menu
        label="Insertar variable"
        icon={<Braces size={14} aria-hidden="true" />}
        variant="ghost"
        items={names.map((name) => ({ id: name, label: `{${name}}`, onSelect: () => insert(name) }))}
      />
    </div>
  );
}
