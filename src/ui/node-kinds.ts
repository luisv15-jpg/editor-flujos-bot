import { Flag, Headset, ListChecks, MessageSquare, Play, Split, TextCursorInput, Variable, type LucideIcon } from 'lucide-react';
import type { NodeKind } from '../engine';
import { KIND_LABELS } from '../core/operations';

export interface KindMeta {
  readonly label: string;
  readonly icon: LucideIcon;
  /** Para qué sirve, en una línea: se muestra en el menú "Agregar nodo". */
  readonly hint: string;
}

export const KIND_META: Readonly<Record<NodeKind, KindMeta>> = {
  start: { label: KIND_LABELS.start, icon: Play, hint: 'Primer paso cuando el cliente escribe.' },
  message: { label: KIND_LABELS.message, icon: MessageSquare, hint: 'Texto del bot; acepta {variables}.' },
  buttons: { label: KIND_LABELS.buttons, icon: ListChecks, hint: 'Hasta 3 botones, cada uno con su salida.' },
  capture: { label: KIND_LABELS.capture, icon: TextCursorInput, hint: 'Pide y valida un dato: DNI, RUC, celular…' },
  condition: { label: KIND_LABELS.condition, icon: Split, hint: 'Elige el camino según una expresión.' },
  assign: { label: KIND_LABELS.assign, icon: Variable, hint: 'Calcula y guarda un valor.' },
  handoff: { label: KIND_LABELS.handoff, icon: Headset, hint: 'Termina y pasa la conversación a una persona.' },
  end: { label: KIND_LABELS.end, icon: Flag, hint: 'Cierra la conversación.' },
};
