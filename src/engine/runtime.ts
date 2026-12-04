import { describeExpressionError, evaluateSource, isValidIdentifier, literalOf, typeName } from './expr';
import type { Value, Variables } from './expr';
import { findEdge, findNode, findStart, portLabel } from './flow/graph';
import { validateCapture } from './flow/inputs';
import { interpolate } from './flow/interpolate';
import type { ButtonOption, ButtonsNode, CaptureNode, Flow, FlowNode, NodeOfKind } from './flow/types';

export type ChatEntry =
  | {
      readonly id: number;
      readonly from: 'bot';
      readonly nodeId: string;
      readonly text: string;
      readonly options: readonly ButtonOption[];
    }
  | { readonly id: number; readonly from: 'user'; readonly text: string }
  /** Paso interno del motor (condiciones, asignaciones); el simulador decide si mostrarlo. */
  | {
      readonly id: number;
      readonly from: 'trace';
      readonly nodeId: string;
      readonly text: string;
      /** Variable que cambió en este paso, si fue una asignación. */
      readonly variable: string | null;
    }
  | { readonly id: number; readonly from: 'system'; readonly tone: 'info' | 'error'; readonly text: string };

type NewEntry = ChatEntry extends infer E ? (E extends ChatEntry ? Omit<E, 'id'> : never) : never;

/**
 * running: hay un nodo por ejecutar · waiting: espera respuesta del cliente ·
 * ended / handoff: terminó · error: se detuvo por un problema del flujo.
 */
export type SessionStatus = 'running' | 'waiting' | 'ended' | 'handoff' | 'error';

export interface Session {
  readonly status: SessionStatus;
  readonly currentNodeId: string | null;
  readonly variables: Variables;
  readonly transcript: readonly ChatEntry[];
  /** Reintentos ya usados en la captura en curso. */
  readonly retriesUsed: number;
  /** Nodos por los que pasó la conversación, en orden. */
  readonly trail: readonly string[];
  /** Pasos automáticos desde la última respuesta del cliente. */
  readonly autoSteps: number;
}

/**
 * Freno de seguridad en ejecución, además del validador estático de bucles. Va por
 * encima del tope de nodos para que una cadena larga sin bucles nunca lo toque.
 */
export const MAX_AUTO_STEPS = 1000;

export function createSession(flow: Flow): Session {
  const start = findStart(flow);
  const session: Session = {
    status: 'running',
    currentNodeId: start?.id ?? null,
    variables: {},
    transcript: [],
    retriesUsed: 0,
    trail: start === undefined ? [] : [start.id],
    autoSteps: 0,
  };
  return start === undefined ? fail(session, 'El flujo no tiene nodo de inicio.') : session;
}

/** Crea la sesión y la ejecuta hasta la primera pausa. */
export function startSession(flow: Flow): Session {
  return advance(flow, createSession(flow));
}

/** Ejecuta un solo nodo. Sirve para el modo paso a paso del simulador. */
export function step(flow: Flow, session: Session): Session {
  if (session.status !== 'running') return session;
  if (session.autoSteps >= MAX_AUTO_STEPS) {
    return fail(session, `Van ${MAX_AUTO_STEPS} pasos seguidos sin esperar al cliente: el flujo está en un bucle.`);
  }
  const node = findNode(flow, session.currentNodeId);
  if (node === undefined) return fail(session, 'El nodo en curso ya no existe en el flujo. Reinicia la prueba.');
  return executeNode(flow, session, node);
}

/** Ejecuta nodos hasta que el motor espere al cliente o la conversación termine. */
export function advance(flow: Flow, session: Session): Session {
  let current = session;
  while (current.status === 'running') current = step(flow, current);
  return current;
}

/** Respuesta escrita del cliente. Deja la sesión lista para advance() o step(). */
export function submitText(flow: Flow, session: Session, raw: string): Session {
  if (session.status !== 'waiting') return session;
  const node = findNode(flow, session.currentNodeId);
  const answered = append(session, { from: 'user', text: raw.trim() });
  if (node?.kind === 'buttons') return answerButtons(flow, answered, node, raw);
  if (node?.kind === 'capture') return answerCapture(flow, answered, node, raw);
  return fail(answered, 'El paso en espera ya no existe en el flujo. Reinicia la prueba.');
}

/** Toque de un botón. Un toque en un botón viejo (de un paso anterior) se ignora. */
export function chooseOption(flow: Flow, session: Session, optionId: string): Session {
  if (session.status !== 'waiting') return session;
  const node = findNode(flow, session.currentNodeId);
  if (node?.kind !== 'buttons') return session;
  const option = node.options.find((candidate) => candidate.id === optionId);
  if (option === undefined) return session;
  return selectOption(flow, append(session, { from: 'user', text: option.label }), node, option);
}

function executeNode(flow: Flow, session: Session, node: FlowNode): Session {
  switch (node.kind) {
    case 'start':
      return goTo(flow, session, node, 'next');
    case 'message':
      return goTo(flow, say(session, node, node.text), node, 'next');
    case 'buttons':
      return { ...say(session, node, node.text, node.options), status: 'waiting', autoSteps: 0 };
    case 'capture':
      return { ...say(session, node, node.prompt), status: 'waiting', retriesUsed: 0, autoSteps: 0 };
    case 'condition':
      return runCondition(flow, session, node);
    case 'assign':
      return runAssign(flow, session, node);
    case 'handoff':
      return finish(say(session, node, node.text), 'handoff', 'Conversación derivada a un asesor.');
    case 'end':
      return finish(say(session, node, node.text), 'ended', 'Fin de la conversación.');
  }
}

function runCondition(flow: Flow, session: Session, node: NodeOfKind<'condition'>): Session {
  const result = evaluateSource(node.expression, session.variables);
  if (!result.ok) return fail(session, `Error en «${node.title}». ${describeExpressionError(result.error)}`);
  if (typeof result.value !== 'boolean') {
    return fail(
      session,
      `La condición de «${node.title}» dio ${typeName(result.value)} (${literalOf(result.value)}); debe dar verdadero o falso.`,
    );
  }
  const port = result.value ? 'yes' : 'no';
  const traced = trace(session, node, `${node.expression} → ${result.value ? 'sí' : 'no'}`);
  return goTo(flow, traced, node, port);
}

function runAssign(flow: Flow, session: Session, node: NodeOfKind<'assign'>): Session {
  if (!isValidIdentifier(node.variable)) {
    return fail(session, `«${node.title}» no tiene un nombre de variable válido.`);
  }
  const result = evaluateSource(node.expression, session.variables);
  if (!result.ok) return fail(session, `Error en «${node.title}». ${describeExpressionError(result.error)}`);
  const assigned = setVariable(session, node, node.variable, result.value);
  return goTo(flow, assigned, node, 'next');
}

function answerButtons(flow: Flow, session: Session, node: ButtonsNode, raw: string): Session {
  const option = matchOption(node.options, raw);
  if (option !== undefined) return selectOption(flow, session, node, option);
  const labels = node.options.map((candidate) => candidate.label).join(', ');
  return say(session, node, `Elige una de las opciones: ${labels}.`, node.options);
}

function selectOption(flow: Flow, session: Session, node: ButtonsNode, option: ButtonOption): Session {
  const reset = { ...session, autoSteps: 0 };
  const saved = isValidIdentifier(node.variable) ? setVariable(reset, node, node.variable, option.label) : reset;
  return goTo(flow, saved, node, option.id);
}

function answerCapture(flow: Flow, session: Session, node: CaptureNode, raw: string): Session {
  const result = validateCapture(node.inputType, raw);
  if (result.ok && isValidIdentifier(node.variable)) {
    const saved = setVariable({ ...session, retriesUsed: 0, autoSteps: 0 }, node, node.variable, result.value);
    return goTo(flow, saved, node, 'valid');
  }
  if (result.ok) return fail(session, `«${node.title}» no tiene un nombre de variable válido.`);
  if (session.retriesUsed < node.maxRetries) {
    const retry = node.retryMessage.trim() || result.error;
    return { ...say(session, node, retry), retriesUsed: session.retriesUsed + 1 };
  }
  const exhausted = trace(session, node, 'Se agotaron los reintentos');
  return goTo(flow, { ...exhausted, retriesUsed: 0, autoSteps: 0 }, node, 'invalid');
}

/** Acepta el texto del botón (sin importar mayúsculas ni tildes) o su número: "1", "2"... */
function matchOption(options: readonly ButtonOption[], raw: string): ButtonOption | undefined {
  const wanted = normalizeForMatch(raw);
  const byIndex = /^\d$/.test(wanted) ? options[Number(wanted) - 1] : undefined;
  return byIndex ?? options.find((option) => normalizeForMatch(option.label) === wanted);
}

function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
}

function goTo(flow: Flow, session: Session, node: FlowNode, portId: string): Session {
  const edge = findEdge(flow, node.id, portId);
  if (edge === undefined) {
    return fail(session, `La salida «${portLabel(node, portId)}» de «${node.title}» no está conectada.`);
  }
  return {
    ...session,
    status: 'running',
    currentNodeId: edge.target,
    trail: [...session.trail, edge.target],
    autoSteps: session.autoSteps + 1,
  };
}

function setVariable(session: Session, node: FlowNode, name: string, value: Value): Session {
  const withValue = { ...session, variables: { ...session.variables, [name]: value } };
  return append(withValue, { from: 'trace', nodeId: node.id, text: `${name} = ${literalOf(value)}`, variable: name });
}

function say(session: Session, node: FlowNode, text: string, options: readonly ButtonOption[] = []): Session {
  const message = interpolate(text, session.variables).trim();
  if (message.length === 0 && options.length === 0) return session;
  return append(session, { from: 'bot', nodeId: node.id, text: message, options });
}

function trace(session: Session, node: FlowNode, text: string): Session {
  return append(session, { from: 'trace', nodeId: node.id, text, variable: null });
}

function finish(session: Session, status: 'ended' | 'handoff', note: string): Session {
  return { ...append(session, { from: 'system', tone: 'info', text: note }), status };
}

function fail(session: Session, message: string): Session {
  return { ...append(session, { from: 'system', tone: 'error', text: message }), status: 'error' };
}

function append(session: Session, entry: NewEntry): Session {
  const withId: ChatEntry = { ...entry, id: session.transcript.length };
  return { ...session, transcript: [...session.transcript, withId] };
}
