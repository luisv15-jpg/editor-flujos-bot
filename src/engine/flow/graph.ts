import type { Edge, Flow, FlowNode } from './types';

export interface OutputPort {
  readonly id: string;
  readonly label: string;
}

const NEXT: readonly OutputPort[] = [{ id: 'next', label: 'Siguiente' }];
const CAPTURE_PORTS: readonly OutputPort[] = [
  { id: 'valid', label: 'Válido' },
  { id: 'invalid', label: 'Sin respuesta válida' },
];
const CONDITION_PORTS: readonly OutputPort[] = [
  { id: 'yes', label: 'Sí' },
  { id: 'no', label: 'No' },
];
const NONE: readonly OutputPort[] = [];

export function outputPorts(node: FlowNode): readonly OutputPort[] {
  switch (node.kind) {
    case 'start':
    case 'message':
    case 'assign':
      return NEXT;
    case 'buttons':
      return node.options.map((option) => ({ id: option.id, label: option.label.trim() || 'Opción sin texto' }));
    case 'capture':
      return CAPTURE_PORTS;
    case 'condition':
      return CONDITION_PORTS;
    case 'handoff':
    case 'end':
      return NONE;
  }
}

export function hasInput(node: FlowNode): boolean {
  return node.kind !== 'start';
}

/** Nodos donde el motor se detiene a esperar al cliente. */
export function waitsForUser(node: FlowNode): boolean {
  return node.kind === 'buttons' || node.kind === 'capture';
}

export function edgeKey(source: string, sourcePort: string): string {
  return `${source}:${sourcePort}`;
}

export function findNode(flow: Flow, id: string | null): FlowNode | undefined {
  return id === null ? undefined : flow.nodes.find((node) => node.id === id);
}

export function findEdge(flow: Flow, source: string, sourcePort: string): Edge | undefined {
  return flow.edges.find((edge) => edge.source === source && edge.sourcePort === sourcePort);
}

export function findStart(flow: Flow): FlowNode | undefined {
  return flow.nodes.find((node) => node.kind === 'start');
}

export function portLabel(node: FlowNode, portId: string): string {
  return outputPorts(node).find((port) => port.id === portId)?.label ?? portId;
}
