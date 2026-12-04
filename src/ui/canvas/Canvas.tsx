import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react';
import { findEdge, outputPorts, type Flow, type Problem, type SessionStatus } from '../../engine';
import { GRID, nodeRect, type Viewport } from '../../core/geometry';
import { removeSelection, setCanvasSize, setViewport } from '../../store/actions';
import { currentFlow, getEditor, useEditor, useFlow, useProblems, viewportCenteredOn } from '../../store/editor-store';
import { ToastView } from '../ToastView';
import { CanvasControls } from './CanvasControls';
import { EdgeLayer, useEdgeViews, type EdgeView } from './EdgeLayer';
import { NodeCard } from './NodeCard';
import { useCanvasGestures } from './useCanvasGestures';

type CssVars = CSSProperties & Record<`--${string}`, string>;

const MIN_DOT_SPACING = 12;
const NO_PAIRS: ReadonlySet<string> = new Set();

const SIMULATOR_LABELS: Readonly<Record<SessionStatus, string>> = {
  running: 'Paso actual',
  waiting: 'Esperando al cliente',
  ended: 'Terminó aquí',
  handoff: 'Derivó aquí',
  error: 'Se detuvo aquí',
};

export function Canvas() {
  const ref = useRef<HTMLDivElement>(null);
  const flow = useFlow();
  const problems = useProblems();
  const viewport = useEditor((state) => state.viewport);
  const ready = useEditor((state) => state.viewportReady);
  const selection = useEditor((state) => state.selection);
  const dragPreview = useEditor((state) => state.dragPreview);
  const linking = useEditor((state) => state.linking);
  const simulating = useEditor((state) => state.panel === 'simulator');
  const session = useEditor((state) => state.session);
  const handlers = useCanvasGestures(ref);
  useCanvasSize(ref);
  useFollowCurrentNode(simulating ? session.currentNodeId : null);

  const displayFlow = useMemo(() => withPreview(flow, dragPreview), [flow, dragPreview]);
  const edges = useEdgeViews(displayFlow);
  const counts = useMemo(() => countByNode(problems), [problems]);
  const descriptions = useMemo(() => describeNodes(flow), [flow]);
  const connected = useMemo(() => connectedPorts(flow), [flow]);
  const traversed = useMemo(() => (simulating ? trailPairs(session.trail) : NO_PAIRS), [simulating, session.trail]);
  const currentId = simulating ? session.currentNodeId : null;
  const selectedEdge = selection?.kind === 'edge' ? edges.find((edge) => edge.source === selection.source && edge.port === selection.port) : undefined;

  return (
    <div
      id="lienzo"
      ref={ref}
      className={`canvas${linking !== null ? ' is-linking' : ''}`}
      style={gridStyle(viewport)}
      tabIndex={-1}
      role="region"
      aria-label="Lienzo del flujo"
      {...handlers}
    >
      <div
        className="canvas__world"
        style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`, visibility: ready ? 'visible' : 'hidden' }}
      >
        <EdgeLayer edges={edges} flow={displayFlow} selection={selection} traversed={traversed} linking={linking} />
        {displayFlow.nodes.map((node) => (
          <NodeCard
            key={node.id}
            node={node}
            selected={selection?.kind === 'node' && selection.id === node.id}
            dragging={dragPreview?.nodeId === node.id}
            dropTarget={linking?.hoverId === node.id}
            simulatorLabel={node.id === currentId ? SIMULATOR_LABELS[session.status] : null}
            errors={counts.get(node.id)?.errors ?? 0}
            warnings={counts.get(node.id)?.warnings ?? 0}
            description={descriptions.get(node.id) ?? ''}
            connected={connected.get(node.id) ?? ''}
          />
        ))}
      </div>
      {selectedEdge !== undefined && <EdgeChip edge={selectedEdge} viewport={viewport} />}
      <p className="canvas__hint">
        <span className="canvas__hint--mouse">Arrastra el fondo para moverte · Ctrl + rueda: zoom</span>
        <span className="canvas__hint--touch">Desliza para moverte · Mantén presionado un nodo para llevarlo</span>
      </p>
      <CanvasControls />
      <ToastView />
    </div>
  );
}

function EdgeChip({ edge, viewport }: { readonly edge: EdgeView; readonly viewport: Viewport }) {
  const left = edge.mid.x * viewport.zoom + viewport.x;
  const top = edge.mid.y * viewport.zoom + viewport.y;
  return (
    <button type="button" className="edge-chip" style={{ left, top }} onClick={removeSelection} title="Quitar conexión (Supr)">
      <X size={14} aria-hidden="true" />
      Quitar conexión
    </button>
  );
}

const FOLLOW_MARGIN = 24;

/** Mientras se prueba, si el paso actual queda fuera de la vista, el lienzo lo trae al centro. */
function useFollowCurrentNode(nodeId: string | null): void {
  useEffect(() => {
    if (nodeId === null) return;
    const node = currentFlow().nodes.find((candidate) => candidate.id === nodeId);
    const { viewport, canvasSize } = getEditor();
    if (node === undefined || canvasSize.width === 0) return;
    const rect = nodeRect(node);
    const left = rect.x * viewport.zoom + viewport.x;
    const top = rect.y * viewport.zoom + viewport.y;
    const visible =
      left >= FOLLOW_MARGIN &&
      top >= FOLLOW_MARGIN &&
      left + rect.width * viewport.zoom <= canvasSize.width - FOLLOW_MARGIN &&
      top + rect.height * viewport.zoom <= canvasSize.height - FOLLOW_MARGIN;
    if (!visible) setViewport(viewportCenteredOn(nodeId));
  }, [nodeId]);
}

function useCanvasSize(ref: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setCanvasSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
}

/** Los puntos se espacian de a 16 px del mundo, duplicando la distancia si con poco zoom quedan apretados. */
function gridStyle(viewport: Viewport): CssVars {
  let spacing = GRID * viewport.zoom;
  while (spacing < MIN_DOT_SPACING) spacing *= 2;
  return { '--grid': `${spacing}px`, '--grid-x': `${viewport.x}px`, '--grid-y': `${viewport.y}px` };
}

function withPreview(flow: Flow, preview: { nodeId: string; position: { x: number; y: number } } | null): Flow {
  if (preview === null) return flow;
  return { ...flow, nodes: flow.nodes.map((node) => (node.id === preview.nodeId ? { ...node, position: preview.position } : node)) };
}

function countByNode(problems: readonly Problem[]): Map<string, { errors: number; warnings: number }> {
  const counts = new Map<string, { errors: number; warnings: number }>();
  for (const problem of problems) {
    if (problem.nodeId === null) continue;
    const current = counts.get(problem.nodeId) ?? { errors: 0, warnings: 0 };
    counts.set(
      problem.nodeId,
      problem.severity === 'error' ? { ...current, errors: current.errors + 1 } : { ...current, warnings: current.warnings + 1 },
    );
  }
  return counts;
}

/** Texto para lectores de pantalla: a dónde lleva cada salida y cómo operar el nodo. */
function describeNodes(flow: Flow): Map<string, string> {
  const titles = new Map(flow.nodes.map((node) => [node.id, node.title]));
  return new Map(
    flow.nodes.map((node) => {
      const outputs = outputPorts(node).map((port) => {
        const target = findEdge(flow, node.id, port.id)?.target;
        return target === undefined ? `${port.label}: sin conectar` : `${port.label} lleva a ${titles.get(target) ?? target}`;
      });
      const summary = outputs.length === 0 ? 'Sin salidas.' : `${outputs.join('; ')}.`;
      return [node.id, `${summary} Flechas para mover, Supr para eliminar, Enter para editar.`];
    }),
  );
}

function connectedPorts(flow: Flow): Map<string, string> {
  const ports = new Map<string, string[]>();
  flow.edges.forEach((edge) => ports.set(edge.source, [...(ports.get(edge.source) ?? []), edge.sourcePort]));
  return new Map(Array.from(ports, ([id, list]) => [id, list.join(',')]));
}

function trailPairs(trail: readonly string[]): ReadonlySet<string> {
  return new Set(trail.slice(1).map((id, index) => `${trail[index] ?? ''}>${id}`));
}
