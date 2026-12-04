import { CircleAlert, TriangleAlert } from 'lucide-react';
import { memo, type KeyboardEvent } from 'react';
import { CAPTURE_TYPE_LABELS, hasInput, outputPorts, type FlowNode } from '../../engine';
import { labeledPortCount, nodeSize } from '../../core/geometry';
import { nudgeNode, removeNode, requestFocus, selectNode, setPanel } from '../../store/actions';
import { KIND_META } from '../node-kinds';

export interface NodeCardProps {
  readonly node: FlowNode;
  readonly selected: boolean;
  readonly dragging: boolean;
  readonly dropTarget: boolean;
  /** Texto del marcador del simulador ("Esperando al cliente"...), o null si no está en curso. */
  readonly simulatorLabel: string | null;
  readonly errors: number;
  readonly warnings: number;
  readonly description: string;
  /** Ids de las salidas con conexión, separados por coma (texto para que memo compare barato). */
  readonly connected: string;
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
const BIG_STEP = 4;

function NodeCardView({ node, selected, dragging, dropTarget, simulatorLabel, errors, warnings, description, connected }: NodeCardProps) {
  const meta = KIND_META[node.kind];
  const Icon = meta.icon;
  const size = nodeSize(node);
  const rows = labeledPortCount(node) > 0 ? outputPorts(node) : [];
  const hasNext = labeledPortCount(node) === 0 && outputPorts(node).length === 1;
  const descriptionId = `nodo-${node.id}-desc`;
  const connectedPorts = new Set(connected.split(','));
  const portClass = (portId: string): string => `port port--out${connectedPorts.has(portId) ? ' is-connected' : ''}`;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return;
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? BIG_STEP : 1;
      nudgeNode(node.id, arrow[0] * step, arrow[1] * step);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      if (removeNode(node.id)) document.getElementById('lienzo')?.focus({ preventScroll: true });
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setPanel('inspector');
      requestFocus(node.id, 'title');
    }
  };

  const classes = [
    'node',
    `node--${node.kind}`,
    selected ? 'is-selected' : '',
    dragging ? 'is-dragging' : '',
    dropTarget ? 'is-drop-target' : '',
    simulatorLabel !== null ? 'is-current' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      data-node-id={node.id}
      style={{ transform: `translate(${node.position.x}px, ${node.position.y}px)`, width: size.width, height: size.height }}
      tabIndex={0}
      role="button"
      aria-pressed={selected}
      aria-label={`${meta.label}: ${node.title}`}
      aria-describedby={descriptionId}
      onFocus={() => {
        if (!selected) selectNode(node.id);
      }}
      onKeyDown={onKeyDown}
    >
      {simulatorLabel !== null && <span className="node__status">{simulatorLabel}</span>}
      {hasInput(node) && <span className="port port--in" aria-hidden="true" />}
      <div className="node__head">
        <Icon className="node__icon" size={14} strokeWidth={2} aria-hidden="true" />
        <span className="node__kind">{meta.label}</span>
        <ProblemBadge errors={errors} warnings={warnings} />
        {hasNext && <span className={portClass('next')} data-port="next" aria-hidden="true" title="Arrastra para conectar" />}
      </div>
      <div className="node__body">
        <span className="node__title">{node.title}</span>
        <NodePreview node={node} />
      </div>
      {rows.length > 0 && (
        <ul className="node__ports" aria-hidden="true">
          {rows.map((port) => (
            <li key={port.id} className="node__port-row">
              <span className="node__port-label">{port.label}</span>
              <span className={portClass(port.id)} data-port={port.id} title="Arrastra para conectar" />
            </li>
          ))}
        </ul>
      )}
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
    </div>
  );
}

export const NodeCard = memo(NodeCardView);

function ProblemBadge({ errors, warnings }: { readonly errors: number; readonly warnings: number }) {
  if (errors > 0) {
    return (
      <span className="node__flag node__flag--error" title={`${errors} ${errors === 1 ? 'error' : 'errores'}`}>
        <CircleAlert size={13} aria-hidden="true" />
        {errors}
      </span>
    );
  }
  if (warnings > 0) {
    return (
      <span className="node__flag node__flag--warning" title={`${warnings} ${warnings === 1 ? 'advertencia' : 'advertencias'}`}>
        <TriangleAlert size={13} aria-hidden="true" />
        {warnings}
      </span>
    );
  }
  return null;
}

function NodePreview({ node }: { readonly node: FlowNode }) {
  switch (node.kind) {
    case 'start':
      return <span className="node__text">Cuando el cliente escribe por primera vez.</span>;
    case 'message':
    case 'buttons':
    case 'handoff':
      return <TextPreview text={node.text} empty="Sin texto todavía" />;
    case 'end':
      return <TextPreview text={node.text} empty="Termina sin despedida" />;
    case 'capture':
      return (
        <>
          <span className="node__text node__text--one">{node.prompt.trim() || 'Sin pregunta todavía'}</span>
          <span className="node__code">
            {node.variable || '(sin variable)'} · {CAPTURE_TYPE_LABELS[node.inputType]}
          </span>
        </>
      );
    case 'condition':
      return <span className="node__code node__code--two">{node.expression.trim() || 'Sin expresión'}</span>;
    case 'assign':
      return (
        <span className="node__code node__code--two">
          {node.variable || '?'} = {node.expression.trim() || '?'}
        </span>
      );
  }
}

function TextPreview({ text, empty }: { readonly text: string; readonly empty: string }) {
  const trimmed = text.trim();
  return <span className={`node__text${trimmed === '' ? ' is-empty' : ''}`}>{trimmed === '' ? empty : trimmed}</span>;
}
