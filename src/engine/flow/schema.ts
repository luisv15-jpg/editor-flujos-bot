// zod/mini: la misma validación con una API funcional y bastante menos peso en el bundle.
import * as z from 'zod/mini';
// Solo el idioma que se usa, no el paquete de idiomas completo.
import spanish from 'zod/v4/locales/es.js';
import { err, ok, type Result } from '../result';
import { edgeKey, hasInput, outputPorts } from './graph';
import { CAPTURE_TYPES, FLOW_VERSION, MAX_BUTTON_OPTIONS, MAX_RETRIES, type Flow } from './types';

export const LIMITS = {
  nodes: 300,
  edges: 1200,
  text: 2000,
  title: 60,
  label: 40,
  name: 80,
  variable: 40,
} as const;

const MAX_REPORTED_ISSUES = 8;
const SPANISH_ERRORS = spanish().localeError;

const id = z.string().check(z.minLength(1), z.maxLength(64), z.regex(/^[\w-]+$/, 'Usa solo letras sin tildes, números, - y _'));
const text = z.string().check(z.maxLength(LIMITS.text));
const variable = z.string().check(z.maxLength(LIMITS.variable));
const base = {
  id,
  title: z.string().check(z.maxLength(LIMITS.title)),
  position: z.object({ x: z.number(), y: z.number() }),
};

const nodeSchema = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('start') }),
  z.object({ ...base, kind: z.literal('message'), text }),
  z.object({
    ...base,
    kind: z.literal('buttons'),
    text,
    options: z.array(z.object({ id, label: z.string().check(z.maxLength(LIMITS.label)) })).check(z.maxLength(MAX_BUTTON_OPTIONS)),
    variable,
  }),
  z.object({
    ...base,
    kind: z.literal('capture'),
    prompt: text,
    variable,
    inputType: z.enum(CAPTURE_TYPES),
    maxRetries: z.int().check(z.gte(0), z.lte(MAX_RETRIES)),
    retryMessage: text,
  }),
  z.object({ ...base, kind: z.literal('condition'), expression: text }),
  z.object({ ...base, kind: z.literal('assign'), variable, expression: text }),
  z.object({ ...base, kind: z.literal('handoff'), text }),
  z.object({ ...base, kind: z.literal('end'), text }),
]);

const flowSchema = z.object({
  version: z.literal(FLOW_VERSION),
  name: z.string().check(z.maxLength(LIMITS.name)),
  nodes: z.array(nodeSchema).check(z.minLength(1), z.maxLength(LIMITS.nodes)),
  edges: z.array(z.object({ source: id, sourcePort: id, target: id })).check(z.maxLength(LIMITS.edges)),
});

/**
 * Valida datos de fuera (archivo importado, localStorage) en dos pasos: forma con Zod
 * y luego reglas que Zod no ve, como que cada conexión apunte a nodos y salidas reales.
 */
export function parseFlow(data: unknown): Result<Flow, string[]> {
  // jitless: Zod no genera código con new Function, así la página funciona con CSP estricta.
  const parsed = flowSchema.safeParse(data, { error: SPANISH_ERRORS, jitless: true });
  if (!parsed.success) {
    return err(parsed.error.issues.slice(0, MAX_REPORTED_ISSUES).map((issue) => `${formatPath(issue.path)}: ${issue.message}`));
  }
  const flow: Flow = parsed.data;
  const problems = checkIntegrity(flow);
  return problems.length === 0 ? ok(flow) : err(problems.slice(0, MAX_REPORTED_ISSUES));
}

export function parseFlowJson(source: string): Result<Flow, string[]> {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return err([`El archivo no es JSON válido (${detail}).`]);
  }
  return parseFlow(data);
}

export function serializeFlow(flow: Flow): string {
  return `${JSON.stringify(flow, null, 2)}\n`;
}

function formatPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return 'Archivo';
  return path.reduce<string>((acc, key) => (typeof key === 'number' ? `${acc}[${key}]` : acc === '' ? String(key) : `${acc}.${String(key)}`), '');
}

function checkIntegrity(flow: Flow): string[] {
  const problems: string[] = [];
  const starts = flow.nodes.filter((node) => node.kind === 'start').length;
  if (starts !== 1) problems.push(`Debe haber exactamente un nodo de inicio y hay ${starts}.`);

  const nodes = new Map<string, Flow['nodes'][number]>();
  flow.nodes.forEach((node) => {
    if (nodes.has(node.id)) problems.push(`El id «${node.id}» está repetido.`);
    nodes.set(node.id, node);
    if (node.kind === 'buttons' && new Set(node.options.map((option) => option.id)).size !== node.options.length) {
      problems.push(`«${node.id}» tiene opciones con el mismo id.`);
    }
  });

  const usedPorts = new Set<string>();
  flow.edges.forEach((edge, index) => {
    const label = `Conexión ${index + 1} (${edge.source} → ${edge.target})`;
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (source === undefined) problems.push(`${label}: no existe el nodo «${edge.source}».`);
    if (target === undefined) problems.push(`${label}: no existe el nodo «${edge.target}».`);
    if (source === undefined || target === undefined) return;
    if (!outputPorts(source).some((port) => port.id === edge.sourcePort)) {
      problems.push(`${label}: «${edge.source}» no tiene la salida «${edge.sourcePort}».`);
    }
    if (!hasInput(target)) problems.push(`${label}: el nodo de inicio no recibe conexiones.`);
    if (edge.source === edge.target) problems.push(`${label}: un nodo no puede conectarse a sí mismo.`);
    const key = edgeKey(edge.source, edge.sourcePort);
    if (usedPorts.has(key)) problems.push(`${label}: la salida «${edge.sourcePort}» ya tiene otra conexión.`);
    usedPorts.add(key);
  });
  return problems;
}
