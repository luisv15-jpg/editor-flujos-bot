import { memo, useMemo } from 'react';
import { findNode, outputPorts, type Flow } from '../../engine';
import { boundsOf, edgeMidpoint, edgePath, forwardPath, inputAnchor, nodeRect, outputAnchor, type Point } from '../../core/geometry';
import type { Linking, Selection } from '../../store/editor-store';

export interface EdgeView {
  readonly source: string;
  readonly port: string;
  readonly target: string;
  readonly path: string;
  readonly mid: Point;
}

/**
 * Clave con todo lo que afecta el dibujo de las conexiones: posiciones, salidas y
 * conexiones. Escribir un texto en el inspector no la cambia, y el ruteo no se repite.
 */
function geometryKey(flow: Flow): string {
  const nodes = flow.nodes.map((node) => `${node.id}@${node.position.x},${node.position.y}:${outputPorts(node).map((port) => port.id).join('+')}`);
  const edges = flow.edges.map((edge) => `${edge.source}.${edge.sourcePort}>${edge.target}`);
  return `${nodes.join('|')}#${edges.join('|')}`;
}

let lastRouting: { readonly key: string; readonly views: EdgeView[] } | null = null;

function routeEdges(flow: Flow): EdgeView[] {
  const key = geometryKey(flow);
  if (lastRouting?.key === key) return lastRouting.views;
  const rects = flow.nodes.map(nodeRect);
  const byId = new Map(flow.nodes.map((node) => [node.id, node]));
  const views = flow.edges.flatMap((edge) => {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    const from = source === undefined ? null : outputAnchor(source, edge.sourcePort);
    if (source === undefined || target === undefined || from === null) return [];
    const route = { from, to: inputAnchor(target), source: nodeRect(source), target: nodeRect(target), obstacles: rects };
    return [{ source: edge.source, port: edge.sourcePort, target: edge.target, path: edgePath(route), mid: edgeMidpoint(route) }];
  });
  lastRouting = { key, views };
  return views;
}

/** Recorridos de todas las conexiones del flujo, en coordenadas del mundo. */
export function useEdgeViews(flow: Flow): EdgeView[] {
  return useMemo(() => routeEdges(flow), [flow]);
}

interface EdgeLayerProps {
  readonly edges: readonly EdgeView[];
  readonly flow: Flow;
  readonly selection: Selection;
  /** Pares "origen>destino" por los que pasó la conversación del simulador. */
  readonly traversed: ReadonlySet<string>;
  readonly linking: Linking | null;
}

const SVG_MARGIN = 400;

function EdgeLayerView({ edges, flow, selection, traversed, linking }: EdgeLayerProps) {
  const box = useMemo(() => {
    const bounds = boundsOf(flow.nodes.map(nodeRect)) ?? { x: 0, y: 0, width: 0, height: 0 };
    return {
      x: bounds.x - SVG_MARGIN,
      y: bounds.y - SVG_MARGIN,
      width: bounds.width + SVG_MARGIN * 2,
      height: bounds.height + SVG_MARGIN * 2,
    };
  }, [flow.nodes]);
  return (
    <svg
      className="edges"
      style={{ left: box.x, top: box.y }}
      width={box.width}
      height={box.height}
      viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
      aria-hidden="true"
    >
      {edges.map((edge) => {
        const selected = selection?.kind === 'edge' && selection.source === edge.source && selection.port === edge.port;
        const classes = ['edge', selected ? 'is-selected' : '', traversed.has(`${edge.source}>${edge.target}`) ? 'is-traversed' : '']
          .filter(Boolean)
          .join(' ');
        return (
          <g key={`${edge.source}:${edge.port}`} className={classes} data-edge-source={edge.source} data-edge-port={edge.port}>
            <path className="edge__hit" d={edge.path} />
            <path className="edge__line" d={edge.path} />
          </g>
        );
      })}
      {linking !== null && <DraftEdge flow={flow} linking={linking} />}
    </svg>
  );
}

export const EdgeLayer = memo(EdgeLayerView);

function DraftEdge({ flow, linking }: { readonly flow: Flow; readonly linking: Linking }) {
  const source = findNode(flow, linking.source);
  const from = source === undefined ? null : outputAnchor(source, linking.port);
  if (from === null) return null;
  const hovered = findNode(flow, linking.hoverId);
  const to = hovered === undefined ? linking.pointer : inputAnchor(hovered);
  return <path className="edge__draft" d={forwardPath(from, to)} />;
}
