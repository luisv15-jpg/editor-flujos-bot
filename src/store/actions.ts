import { advance, chooseOption, createSession, LIMITS, step, submitText, type Flow, type FlowNode, type Position } from '../engine';
import { GRID, MAX_ZOOM, MIN_ZOOM, nodeSize, screenToWorld, snap, zoomAt, type Point, type Size, type Viewport } from '../core/geometry';
import { canRedo, canUndo, commit, createHistory, redo, sealHistory, undo } from '../core/history';
import {
  addNode,
  connect,
  createNode,
  deleteNode,
  disconnect,
  findFreePosition,
  moveNode,
  nextNodeId,
  renameFlow,
  replaceNode,
  type AddableKind,
} from '../core/operations';
import {
  currentFlow,
  getEditor,
  setEditor,
  viewportCenteredOn,
  viewportForOpening,
  viewportToFit,
  type PanelTab,
  type Selection,
} from './editor-store';

let toastSeq = 0;
let focusSeq = 0;

export interface StartOptions {
  readonly panel: PanelTab;
  readonly nodeId: string | null;
}

export function initEditor(flow: Flow, notice: string | null, options: StartOptions): void {
  const nodeId = options.nodeId !== null && flow.nodes.some((node) => node.id === options.nodeId) ? options.nodeId : null;
  setEditor({
    history: createHistory(flow),
    selection: nodeId === null ? null : { kind: 'node', id: nodeId },
    pendingReveal: nodeId,
    panel: options.panel,
    toast: null,
  });
  restartSimulation();
  if (notice !== null) showToast(notice, 'error');
}

/* ---------- historial ---------- */

function keepSelection(selection: Selection, flow: Flow): Selection {
  if (selection === null) return null;
  if (selection.kind === 'node') return flow.nodes.some((node) => node.id === selection.id) ? selection : null;
  const exists = flow.edges.some((edge) => edge.source === selection.source && edge.sourcePort === selection.port);
  return exists ? selection : null;
}

export function commitFlow(next: Flow, key: string | null = null): void {
  setEditor((state) => {
    const history = commit(state.history, next, key);
    return { history, selection: keepSelection(state.selection, history.present) };
  });
}

export function undoFlow(): void {
  setEditor((state) => {
    if (!canUndo(state.history)) return state;
    const history = undo(state.history);
    return { history, selection: keepSelection(state.selection, history.present), dragPreview: null, linking: null };
  });
}

export function redoFlow(): void {
  setEditor((state) => {
    if (!canRedo(state.history)) return state;
    const history = redo(state.history);
    return { history, selection: keepSelection(state.selection, history.present), dragPreview: null, linking: null };
  });
}

/** Cierra la edición en curso: lo próximo que se escriba será otro paso de deshacer. */
export function sealEdits(): void {
  setEditor((state) => ({ history: sealHistory(state.history) }));
}

/* ---------- selección y foco ---------- */

// Cambiar la selección descarta un pedido de foco pendiente: no debe saltar después.
export function selectNode(id: string): void {
  setEditor((state) =>
    state.selection?.kind === 'node' && state.selection.id === id ? state : { selection: { kind: 'node', id }, focusRequest: null },
  );
}

export function selectEdge(source: string, port: string): void {
  setEditor({ selection: { kind: 'edge', source, port }, focusRequest: null });
}

export function clearSelection(): void {
  setEditor({ selection: null, focusRequest: null });
}

export function requestFocus(nodeId: string, field: string | null): void {
  focusSeq += 1;
  setEditor({ focusRequest: { nodeId, field, seq: focusSeq } });
}

/** Lleva la vista al nodo, lo selecciona y abre el inspector en el campo indicado. */
export function revealNode(nodeId: string, field: string | null = null): void {
  setEditor({
    selection: { kind: 'node', id: nodeId },
    viewport: viewportCenteredOn(nodeId),
    panel: 'inspector',
    panelCollapsed: false,
  });
  requestFocus(nodeId, field);
}

const FIRST_FIELD: Readonly<Record<AddableKind, string>> = {
  message: 'text',
  buttons: 'text',
  capture: 'prompt',
  condition: 'expression',
  assign: 'variable',
  handoff: 'text',
  end: 'text',
};

export function addNodeOfKind(kind: AddableKind): void {
  const { viewport, canvasSize } = getEditor();
  const flow = currentFlow();
  if (flow.nodes.length >= LIMITS.nodes) {
    showToast(`El flujo llegó al máximo de ${LIMITS.nodes} nodos.`, 'error');
    return;
  }
  const id = nextNodeId(flow, kind);
  const probe = createNode(kind, id, { x: 0, y: 0 });
  const size = nodeSize(probe);
  const center = screenToWorld(viewport, { x: canvasSize.width / 2, y: canvasSize.height / 2 });
  const position = findFreePosition(flow, { x: center.x - size.width / 2, y: center.y - size.height / 2 }, probe);
  commitFlow(addNode(flow, { ...probe, position }));
  setEditor({ selection: { kind: 'node', id }, panel: 'inspector', panelCollapsed: false });
  requestFocus(id, FIRST_FIELD[kind]);
}

/* ---------- edición de nodos y conexiones ---------- */

export function moveNodeTo(id: string, position: Position, key: string | null = null): void {
  commitFlow(moveNode(currentFlow(), id, position), key);
}

/** Flechas del teclado: un paso de cuadrícula. Las pulsaciones seguidas son un solo deshacer. */
export function nudgeNode(id: string, dx: number, dy: number): void {
  const node = currentFlow().nodes.find((candidate) => candidate.id === id);
  if (node === undefined) return;
  const position = { x: snap(node.position.x) + dx * GRID, y: snap(node.position.y) + dy * GRID };
  moveNodeTo(id, position, `move:${id}`);
}

export function removeNode(id: string): boolean {
  const flow = currentFlow();
  const title = flow.nodes.find((node) => node.id === id)?.title ?? id;
  const result = deleteNode(flow, id);
  if (!result.ok) {
    showToast(result.error, 'error');
    return false;
  }
  commitFlow(result.value);
  setEditor({ selection: null });
  showToast(`Se eliminó «${title}».`, 'info', true);
  return true;
}

/** Elimina desde el inspector y deja el foco en el lienzo, no en un botón que ya no existe. */
export function removeNodeAndFocusCanvas(id: string): void {
  if (removeNode(id)) document.getElementById('lienzo')?.focus({ preventScroll: true });
}

export function removeSelection(): boolean {
  const { selection } = getEditor();
  if (selection === null) return false;
  if (selection.kind === 'node') return removeNode(selection.id);
  unlinkPort(selection.source, selection.port);
  setEditor({ selection: null });
  showToast('Se quitó la conexión.', 'info', true);
  return true;
}

export function linkPorts(source: string, port: string, target: string): boolean {
  const result = connect(currentFlow(), source, port, target);
  if (!result.ok) {
    showToast(result.error, 'error');
    return false;
  }
  commitFlow(result.value);
  return true;
}

export function unlinkPort(source: string, port: string): void {
  commitFlow(disconnect(currentFlow(), source, port));
}

export function updateNode(node: FlowNode, key: string | null): void {
  commitFlow(replaceNode(currentFlow(), node), key);
}

export function renameCurrentFlow(name: string): void {
  commitFlow(renameFlow(currentFlow(), name), 'flow-name');
}

export function replaceWholeFlow(flow: Flow, message: string): void {
  const before = getEditor().history;
  commitFlow(flow);
  setEditor((state) => ({ selection: null, viewport: viewportForOpening(flow, state.canvasSize) }));
  restartSimulation();
  showToast(message, 'info', getEditor().history !== before);
}

/* ---------- vista ---------- */

export function setViewport(viewport: Viewport): void {
  setEditor({ viewport });
}

export function setCanvasSize(size: Size): void {
  setEditor((state) => {
    if (state.viewportReady || size.width === 0) return { canvasSize: size };
    const viewport =
      state.pendingReveal === null ? viewportForOpening(state.history.present, size) : viewportCenteredOn(state.pendingReveal, size);
    return { canvasSize: size, viewport, viewportReady: true, pendingReveal: null };
  });
}

export function zoomBy(factor: number, anchor?: Point): void {
  setEditor((state) => {
    const point = anchor ?? { x: state.canvasSize.width / 2, y: state.canvasSize.height / 2 };
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, state.viewport.zoom * factor));
    return { viewport: zoomAt(state.viewport, zoom, point) };
  });
}

export function fitToView(): void {
  setEditor((state) => ({ viewport: viewportToFit(state.history.present, state.canvasSize) }));
}

/* ---------- paneles y avisos ---------- */

export function setPanel(panel: PanelTab): void {
  setEditor({ panel, panelCollapsed: false });
}

export function togglePanelCollapsed(): void {
  setEditor((state) => ({ panelCollapsed: !state.panelCollapsed }));
}

export function showToast(message: string, tone: 'info' | 'error' = 'info', undoable = false): void {
  toastSeq += 1;
  setEditor((state) => ({ toast: { id: toastSeq, message, tone, undoes: undoable ? state.history.present : null } }));
}

export function dismissToast(id: number): void {
  setEditor((state) => (state.toast?.id === id ? { toast: null } : state));
}

/* ---------- simulador ---------- */

export function restartSimulation(): void {
  const flow = currentFlow();
  const created = createSession(flow);
  setEditor((state) => ({ session: state.stepMode ? created : advance(flow, created), sessionFlow: flow }));
}

export function sendCustomerText(text: string): void {
  const flow = currentFlow();
  setEditor((state) => {
    const answered = submitText(flow, state.session, text);
    return { session: state.stepMode ? answered : advance(flow, answered) };
  });
}

export function chooseCustomerOption(optionId: string): void {
  const flow = currentFlow();
  setEditor((state) => {
    const answered = chooseOption(flow, state.session, optionId);
    return { session: state.stepMode ? answered : advance(flow, answered) };
  });
}

export function runNextStep(): void {
  setEditor((state) => ({ session: step(currentFlow(), state.session) }));
}

export function setStepMode(stepMode: boolean): void {
  setEditor((state) => ({ stepMode, session: stepMode ? state.session : advance(currentFlow(), state.session) }));
}

export function setShowTrace(showTrace: boolean): void {
  setEditor({ showTrace });
}
