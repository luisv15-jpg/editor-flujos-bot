import { collectVariables, describeExpressionError, isValidIdentifier, parseExpression, RESERVED_WORDS } from './expr';
import { findStart, outputPorts, waitsForUser } from './flow/graph';
import { findPlaceholders } from './flow/interpolate';
import type { Flow, FlowNode } from './flow/types';

export type ProblemSeverity = 'error' | 'warning';

export type ProblemKind =
  | 'missing-start'
  | 'unreachable'
  | 'unconnected-output'
  | 'undefined-variable'
  | 'invalid-expression'
  | 'invalid-variable'
  | 'loop-without-wait'
  | 'empty-content';

export interface Problem {
  readonly id: string;
  readonly kind: ProblemKind;
  readonly severity: ProblemSeverity;
  readonly nodeId: string | null;
  /** Campo del inspector al que apunta el problema: 'text', 'expression', 'port:yes'... */
  readonly field: string | null;
  readonly message: string;
  /** Otros nodos involucrados (por ejemplo, los de un bucle). */
  readonly relatedNodeIds: readonly string[];
}

interface ProblemInput {
  readonly kind: ProblemKind;
  readonly severity: ProblemSeverity;
  readonly node: FlowNode | null;
  readonly field?: string;
  readonly message: string;
  readonly relatedNodeIds?: readonly string[];
}

function problem(input: ProblemInput): Problem {
  const nodeId = input.node?.id ?? null;
  const field = input.field ?? null;
  return {
    id: [input.kind, nodeId ?? '-', field ?? '-', input.message].join('|'),
    kind: input.kind,
    severity: input.severity,
    nodeId,
    field,
    message: input.message,
    relatedNodeIds: input.relatedNodeIds ?? [],
  };
}

/** Revisa el flujo completo. Devuelve primero los errores y luego las advertencias. */
export function analyzeFlow(flow: Flow): Problem[] {
  const found = [
    ...checkStart(flow),
    ...flow.nodes.flatMap(checkContent),
    ...checkOutputs(flow),
    ...checkReachability(flow),
    ...checkVariables(flow),
    ...checkLoops(flow),
  ];
  const order = new Map(flow.nodes.map((node, index) => [node.id, index]));
  const rank = (item: Problem): number => (item.nodeId === null ? -1 : (order.get(item.nodeId) ?? 0));
  return found.sort((a, b) => severityRank(a) - severityRank(b) || rank(a) - rank(b));
}

function severityRank(item: Problem): number {
  return item.severity === 'error' ? 0 : 1;
}

function checkStart(flow: Flow): Problem[] {
  return findStart(flow) === undefined
    ? [problem({ kind: 'missing-start', severity: 'error', node: null, message: 'El flujo no tiene nodo de inicio.' })]
    : [];
}

function checkContent(node: FlowNode): Problem[] {
  switch (node.kind) {
    case 'message':
      return emptyText(node, node.text, 'text', 'El mensaje está vacío.');
    case 'buttons':
      return [
        ...emptyText(node, node.text, 'text', 'La pregunta está vacía.'),
        ...checkOptions(node),
        ...(node.variable === '' ? [] : checkVariableName(node, node.variable)),
      ];
    case 'capture':
      return [...emptyText(node, node.prompt, 'prompt', 'Falta la pregunta para el cliente.'), ...checkVariableName(node, node.variable)];
    case 'condition':
      return checkExpression(node, node.expression);
    case 'assign':
      return [...checkVariableName(node, node.variable), ...checkExpression(node, node.expression)];
    case 'handoff':
      return emptyText(node, node.text, 'text', 'Conviene avisar al cliente que lo atenderá una persona.');
    default:
      return [];
  }
}

function emptyText(node: FlowNode, text: string, field: string, message: string): Problem[] {
  return text.trim() === '' ? [problem({ kind: 'empty-content', severity: 'warning', node, field, message })] : [];
}

function checkOptions(node: Extract<FlowNode, { kind: 'buttons' }>): Problem[] {
  if (node.options.length === 0) {
    return [problem({ kind: 'empty-content', severity: 'error', node, field: 'options', message: 'Agrega al menos una opción.' })];
  }
  const seen = new Set<string>();
  return node.options.flatMap((option, index) => {
    const label = option.label.trim().toLowerCase();
    const field = `option:${option.id}`;
    if (label === '') {
      return [problem({ kind: 'empty-content', severity: 'error', node, field, message: `La opción ${index + 1} no tiene texto.` })];
    }
    if (seen.has(label)) {
      return [problem({ kind: 'empty-content', severity: 'warning', node, field, message: `La opción «${option.label}» está repetida.` })];
    }
    seen.add(label);
    return [];
  });
}

function checkVariableName(node: FlowNode, name: string): Problem[] {
  if (isValidIdentifier(name)) return [];
  const message =
    name.trim() === ''
      ? 'Falta el nombre de la variable.'
      : RESERVED_WORDS.has(name)
        ? `«${name}» es una palabra reservada; elige otro nombre.`
        : `«${name}» no sirve como nombre: usa letras, números y _, sin espacios ni empezar con número.`;
  return [problem({ kind: 'invalid-variable', severity: 'error', node, field: 'variable', message })];
}

function checkExpression(node: FlowNode, source: string): Problem[] {
  const parsed = parseExpression(source);
  if (parsed.ok) return [];
  return [
    problem({
      kind: 'invalid-expression',
      severity: 'error',
      node,
      field: 'expression',
      message: `Expresión con error. ${describeExpressionError(parsed.error)}`,
    }),
  ];
}

function checkOutputs(flow: Flow): Problem[] {
  const connected = new Set(flow.edges.map((edge) => `${edge.source}:${edge.sourcePort}`));
  return flow.nodes.flatMap((node) =>
    outputPorts(node)
      .filter((port) => !connected.has(`${node.id}:${port.id}`))
      .map((port) =>
        problem({
          kind: 'unconnected-output',
          severity: 'error',
          node,
          field: `port:${port.id}`,
          message: `La salida «${port.label}» no está conectada.`,
        }),
      ),
  );
}

function checkReachability(flow: Flow): Problem[] {
  const start = findStart(flow);
  if (start === undefined) return [];
  const reached = new Set([start.id]);
  const queue = [start.id];
  for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
    for (const edge of flow.edges) {
      if (edge.source === current && !reached.has(edge.target)) {
        reached.add(edge.target);
        queue.push(edge.target);
      }
    }
  }
  return flow.nodes
    .filter((node) => !reached.has(node.id))
    .map((node) =>
      problem({ kind: 'unreachable', severity: 'warning', node, message: 'No se llega a este nodo desde Inicio.' }),
    );
}

/** Variables que define cada nodo. Es un análisis por nombre, no por camino. */
export function definedVariables(flow: Flow): Set<string> {
  const names = flow.nodes.flatMap((node) => {
    if (node.kind === 'capture' || node.kind === 'assign') return [node.variable];
    if (node.kind === 'buttons' && node.variable !== '') return [node.variable];
    return [];
  });
  return new Set(names.filter(isValidIdentifier));
}

interface VariableUse {
  readonly name: string;
  readonly field: string;
}

function variableUses(node: FlowNode): VariableUse[] {
  const fromText = (text: string, field: string): VariableUse[] =>
    findPlaceholders(text).map((placeholder) => ({ name: placeholder.name, field }));
  const fromExpression = (source: string): VariableUse[] => {
    const parsed = parseExpression(source);
    return parsed.ok ? collectVariables(parsed.value).map((name) => ({ name, field: 'expression' })) : [];
  };
  switch (node.kind) {
    case 'message':
    case 'buttons':
    case 'handoff':
    case 'end':
      return fromText(node.text, 'text');
    case 'capture':
      return [...fromText(node.prompt, 'prompt'), ...fromText(node.retryMessage, 'retryMessage')];
    case 'condition':
    case 'assign':
      return fromExpression(node.expression);
    default:
      return [];
  }
}

function checkVariables(flow: Flow): Problem[] {
  const defined = definedVariables(flow);
  return flow.nodes.flatMap((node) =>
    uniqueByName(variableUses(node))
      .filter((use) => !defined.has(use.name))
      .map((use) => {
        const hint = closestName(use.name, defined);
        return problem({
          kind: 'undefined-variable',
          severity: 'error',
          node,
          field: use.field,
          message: `La variable «${use.name}» no la define ningún nodo.${hint === null ? '' : ` ¿Quisiste decir «${hint}»?`}`,
        });
      }),
  );
}

function uniqueByName(uses: readonly VariableUse[]): VariableUse[] {
  const seen = new Set<string>();
  return uses.filter((use) => {
    if (seen.has(use.name)) return false;
    seen.add(use.name);
    return true;
  });
}

const MAX_SUGGESTION_DISTANCE = 2;

function closestName(name: string, candidates: ReadonlySet<string>): string | null {
  let best: string | null = null;
  let bestDistance = MAX_SUGGESTION_DISTANCE + 1;
  for (const candidate of candidates) {
    const distance = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * Un ciclo es peligroso si ninguno de sus nodos espera al cliente. Si pasa por una
 * condición puede terminar (un contador, por ejemplo), así que queda como advertencia.
 */
function checkLoops(flow: Flow): Problem[] {
  const automatic = flow.nodes.filter((node) => !waitsForUser(node));
  const ids = new Set(automatic.map((node) => node.id));
  const edges = flow.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  const byId = new Map(automatic.map((node) => [node.id, node]));
  return stronglyConnected(automatic.map((node) => node.id), edges)
    .filter((component) => component.length > 1 || edges.some((edge) => edge.source === component[0] && edge.target === component[0]))
    .map((component) => {
      const nodes = flow.nodes.filter((node) => component.includes(node.id));
      const names = nodes.map((node) => `«${node.title}»`).join(' → ');
      const mayEnd = nodes.some((node) => byId.get(node.id)?.kind === 'condition');
      return problem({
        kind: 'loop-without-wait',
        severity: mayEnd ? 'warning' : 'error',
        node: nodes[0] ?? null,
        message: mayEnd
          ? `Estos nodos pueden repetirse sin esperar al cliente: ${names}. Si la condición nunca cambia, el bot queda en bucle.`
          : `Bucle infinito: ${names} se repiten sin esperar al cliente. Agrega una pregunta o captura en el camino.`,
        relatedNodeIds: nodes.map((node) => node.id),
      });
    });
}

interface Edgeish {
  readonly source: string;
  readonly target: string;
}

/** Componentes fuertemente conexos (Tarjan). */
export function stronglyConnected(ids: readonly string[], edges: readonly Edgeish[]): string[][] {
  const adjacency = new Map<string, string[]>(ids.map((id) => [id, []]));
  edges.forEach((edge) => adjacency.get(edge.source)?.push(edge.target));
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let counter = 0;

  const visit = (id: string): void => {
    index.set(id, counter);
    low.set(id, counter);
    counter += 1;
    stack.push(id);
    onStack.add(id);
    for (const next of adjacency.get(id) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(id, Math.min(low.get(id) ?? 0, low.get(next) ?? 0));
      } else if (onStack.has(next)) {
        low.set(id, Math.min(low.get(id) ?? 0, index.get(next) ?? 0));
      }
    }
    if (low.get(id) === index.get(id)) components.push(popComponent(id));
  };

  const popComponent = (root: string): string[] => {
    const component: string[] = [];
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      component.push(member);
      if (member === root) break;
    }
    return component;
  };

  ids.forEach((id) => {
    if (!index.has(id)) visit(id);
  });
  return components;
}
