import {
  err,
  hasInput,
  MAX_BUTTON_OPTIONS,
  ok,
  outputPorts,
  type ButtonsNode,
  type Flow,
  type FlowNode,
  type NodeKind,
  type Position,
  type Result,
} from '../engine';
import { nodeRect, rectsOverlap, snapPosition, GRID } from './geometry';

export type AddableKind = Exclude<NodeKind, 'start'>;

export const ADDABLE_KINDS: readonly AddableKind[] = [
  'message',
  'buttons',
  'capture',
  'condition',
  'assign',
  'handoff',
  'end',
];

export const KIND_LABELS: Readonly<Record<NodeKind, string>> = {
  start: 'Inicio',
  message: 'Mensaje',
  buttons: 'Pregunta con botones',
  capture: 'Capturar dato',
  condition: 'Condición',
  assign: 'Asignar variable',
  handoff: 'Derivar a asesor',
  end: 'Fin',
};

// Ids legibles en el JSON exportado ("dato-3" dice más que un UUID).
const ID_PREFIX: Readonly<Record<NodeKind, string>> = {
  start: 'inicio',
  message: 'mensaje',
  buttons: 'botones',
  capture: 'dato',
  condition: 'condicion',
  assign: 'asignar',
  handoff: 'asesor',
  end: 'fin',
};

export function nextNodeId(flow: Flow, kind: NodeKind): string {
  const used = new Set(flow.nodes.map((node) => node.id));
  let counter = 1;
  while (used.has(`${ID_PREFIX[kind]}-${counter}`)) counter += 1;
  return `${ID_PREFIX[kind]}-${counter}`;
}

export function createNode(kind: AddableKind, id: string, position: Position): FlowNode {
  const base = { id, title: KIND_LABELS[kind], position };
  switch (kind) {
    case 'message':
      return { ...base, kind, text: '' };
    case 'buttons':
      return {
        ...base,
        kind,
        text: '',
        variable: '',
        options: [
          { id: 'op-1', label: 'Opción 1' },
          { id: 'op-2', label: 'Opción 2' },
        ],
      };
    case 'capture':
      return { ...base, kind, prompt: '', variable: '', inputType: 'text', maxRetries: 2, retryMessage: '' };
    case 'condition':
      return { ...base, kind, expression: '' };
    case 'assign':
      return { ...base, kind, variable: '', expression: '' };
    case 'handoff':
      return { ...base, kind, text: 'Te paso con un asesor. Te escribe en unos minutos.' };
    case 'end':
      return { ...base, kind, text: '' };
  }
}

export function addNode(flow: Flow, node: FlowNode): Flow {
  return { ...flow, nodes: [...flow.nodes, node] };
}

/**
 * Reemplaza un nodo por su versión editada (mismo id). Si una salida desaparece,
 * por ejemplo al quitar una opción, su conexión se borra con ella.
 */
export function replaceNode(flow: Flow, next: FlowNode): Flow {
  const current = flow.nodes.find((node) => node.id === next.id);
  if (current === undefined || current.kind !== next.kind) return flow;
  const ports = new Set(outputPorts(next).map((port) => port.id));
  return {
    ...flow,
    nodes: flow.nodes.map((node) => (node.id === next.id ? next : node)),
    edges: flow.edges.filter((edge) => edge.source !== next.id || ports.has(edge.sourcePort)),
  };
}

export function moveNode(flow: Flow, id: string, position: Position): Flow {
  const node = flow.nodes.find((candidate) => candidate.id === id);
  if (node === undefined || (node.position.x === position.x && node.position.y === position.y)) return flow;
  return { ...flow, nodes: flow.nodes.map((candidate) => (candidate.id === id ? { ...candidate, position } : candidate)) };
}

export function deleteNode(flow: Flow, id: string): Result<Flow, string> {
  const node = flow.nodes.find((candidate) => candidate.id === id);
  if (node === undefined) return err('Ese nodo ya no existe.');
  if (node.kind === 'start') return err('El nodo de inicio no se puede eliminar.');
  return ok({
    ...flow,
    nodes: flow.nodes.filter((candidate) => candidate.id !== id),
    edges: flow.edges.filter((edge) => edge.source !== id && edge.target !== id),
  });
}

/** Conecta una salida a un nodo. Cada salida admite una sola conexión: la anterior se reemplaza. */
export function connect(flow: Flow, source: string, sourcePort: string, target: string): Result<Flow, string> {
  const from = flow.nodes.find((node) => node.id === source);
  const to = flow.nodes.find((node) => node.id === target);
  if (from === undefined || to === undefined) return err('Uno de los nodos ya no existe.');
  if (!outputPorts(from).some((port) => port.id === sourcePort)) return err('Esa salida ya no existe.');
  if (!hasInput(to)) return err('El nodo de inicio no recibe conexiones.');
  if (source === target) return err('Un nodo no puede conectarse a sí mismo.');
  const others = flow.edges.filter((edge) => !(edge.source === source && edge.sourcePort === sourcePort));
  return ok({ ...flow, edges: [...others, { source, sourcePort, target }] });
}

export function disconnect(flow: Flow, source: string, sourcePort: string): Flow {
  const edges = flow.edges.filter((edge) => !(edge.source === source && edge.sourcePort === sourcePort));
  return edges.length === flow.edges.length ? flow : { ...flow, edges };
}

export function renameFlow(flow: Flow, name: string): Flow {
  return { ...flow, name };
}

export function addOption(node: ButtonsNode): ButtonsNode {
  if (node.options.length >= MAX_BUTTON_OPTIONS) return node;
  const ids = new Set(node.options.map((option) => option.id));
  const labels = new Set(node.options.map((option) => option.label));
  const id = firstFree((n) => `op-${n}`, ids);
  const label = firstFree((n) => `Opción ${n}`, labels);
  return { ...node, options: [...node.options, { id, label }] };
}

function firstFree(make: (n: number) => string, used: ReadonlySet<string>): string {
  let counter = 1;
  while (used.has(make(counter))) counter += 1;
  return make(counter);
}

export function removeOption(node: ButtonsNode, optionId: string): ButtonsNode {
  return { ...node, options: node.options.filter((option) => option.id !== optionId) };
}

export function updateOption(node: ButtonsNode, optionId: string, label: string): ButtonsNode {
  return { ...node, options: node.options.map((option) => (option.id === optionId ? { ...option, label } : option)) };
}

const MAX_PLACEMENT_TRIES = 40;

/** Primera posición libre cerca de la pedida, bajando de a dos pasos de cuadrícula. */
export function findFreePosition(flow: Flow, desired: Position, probe: FlowNode): Position {
  for (let attempt = 0; attempt < MAX_PLACEMENT_TRIES; attempt += 1) {
    const position = snapPosition({ x: desired.x + attempt * GRID, y: desired.y + attempt * GRID * 2 });
    const rect = nodeRect({ ...probe, position });
    if (!flow.nodes.some((node) => rectsOverlap(rect, nodeRect(node), GRID))) return position;
  }
  return snapPosition(desired);
}
