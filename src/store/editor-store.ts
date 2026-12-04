import { create } from 'zustand';
import { analyzeFlow, type Flow, type Position, type Problem, type Session } from '../engine';
import { boundsOf, centerOn, clamp, fitView, initialViewport, nodeRect, type Point, type Size, type Viewport } from '../core/geometry';
import { createHistory, type History } from '../core/history';

export type PanelTab = 'inspector' | 'simulator' | 'problems';

export type Selection =
  | { readonly kind: 'node'; readonly id: string }
  | { readonly kind: 'edge'; readonly source: string; readonly port: string }
  | null;

/** Conexión que se está arrastrando desde una salida (coordenadas del mundo). */
export interface Linking {
  readonly source: string;
  readonly port: string;
  readonly pointer: Point;
  readonly hoverId: string | null;
}

export interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: 'info' | 'error';
  /**
   * Versión del flujo justo después del cambio que anuncia. "Deshacer" solo se ofrece
   * mientras siga siendo la actual; si no, deshacería otra cosa.
   */
  readonly undoes: Flow | null;
}

export interface FocusRequest {
  readonly nodeId: string;
  readonly field: string | null;
  readonly seq: number;
}

export type SaveState = { readonly status: 'saved' } | { readonly status: 'error'; readonly message: string };

export interface EditorState {
  readonly history: History<Flow>;
  readonly selection: Selection;
  readonly viewport: Viewport;
  readonly canvasSize: Size;
  readonly viewportReady: boolean;
  /** Nodo pedido en la URL (#nodo=id): se centra cuando el lienzo ya tiene tamaño. */
  readonly pendingReveal: string | null;
  /** Posición provisional del nodo que se arrastra; se confirma al soltar. */
  readonly dragPreview: { readonly nodeId: string; readonly position: Position } | null;
  readonly linking: Linking | null;
  readonly panel: PanelTab;
  readonly panelCollapsed: boolean;
  readonly focusRequest: FocusRequest | null;
  readonly session: Session;
  /** Flujo con el que empezó la prueba, para avisar si se editó a la mitad. */
  readonly sessionFlow: Flow;
  readonly stepMode: boolean;
  readonly showTrace: boolean;
  readonly toast: Toast | null;
  readonly saveState: SaveState;
}

const CANVAS_PADDING = 48;
const READABLE_ZOOM = 0.8;

export const useEditor = create<EditorState>()(() => ({
  history: createHistory<Flow>({ version: 1, name: '', nodes: [], edges: [] }),
  selection: null,
  viewport: { x: 0, y: 0, zoom: 1 },
  canvasSize: { width: 0, height: 0 },
  viewportReady: false,
  pendingReveal: null,
  dragPreview: null,
  linking: null,
  panel: 'inspector',
  panelCollapsed: false,
  focusRequest: null,
  session: { status: 'ended', currentNodeId: null, variables: {}, transcript: [], retriesUsed: 0, trail: [], autoSteps: 0 },
  sessionFlow: { version: 1, name: '', nodes: [], edges: [] },
  stepMode: false,
  showTrace: true,
  toast: null,
  saveState: { status: 'saved' },
}));

export const setEditor = useEditor.setState;
export const getEditor = useEditor.getState;

export function currentFlow(): Flow {
  return getEditor().history.present;
}

export function useFlow(): Flow {
  return useEditor((state) => state.history.present);
}

const problemCache = new WeakMap<Flow, Problem[]>();

/** El análisis se hace una vez por versión del flujo, aunque lo pidan varios paneles. */
export function problemsOf(flow: Flow): Problem[] {
  const cached = problemCache.get(flow);
  if (cached !== undefined) return cached;
  const problems = analyzeFlow(flow);
  problemCache.set(flow, problems);
  return problems;
}

export function useProblems(): Problem[] {
  return problemsOf(useFlow());
}

export function flowBounds(flow: Flow): ReturnType<typeof boundsOf> {
  return boundsOf(flow.nodes.map(nodeRect));
}

export function viewportForOpening(flow: Flow, size: Size): Viewport {
  const bounds = flowBounds(flow);
  if (bounds === null) return { x: CANVAS_PADDING, y: CANVAS_PADDING, zoom: 1 };
  return initialViewport(bounds, size, CANVAS_PADDING, Math.min(READABLE_ZOOM, size.width < 600 ? 0.7 : READABLE_ZOOM));
}

export function viewportToFit(flow: Flow, size: Size): Viewport {
  const bounds = flowBounds(flow);
  return bounds === null ? getEditor().viewport : fitView(bounds, size, CANVAS_PADDING);
}

export function viewportCenteredOn(nodeId: string, size: Size = getEditor().canvasSize): Viewport {
  const { viewport } = getEditor();
  const node = currentFlow().nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return viewport;
  const rect = nodeRect(node);
  const zoom = clamp(viewport.zoom, READABLE_ZOOM, 1.25);
  return centerOn({ ...viewport, zoom }, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }, size);
}
