import { parseExpression, type Edge, type Expr, type Flow, type FlowNode, type NodeOfKind } from '../src/engine';

/** Árbol en notación prefija, para comparar precedencia y asociatividad de un vistazo. */
export function show(expr: Expr): string {
  switch (expr.type) {
    case 'number':
    case 'boolean':
      return String(expr.value);
    case 'string':
      return `'${expr.value}'`;
    case 'variable':
      return expr.name;
    case 'unary':
      return `(${expr.op} ${show(expr.operand)})`;
    case 'binary':
    case 'logical':
      return `(${expr.op} ${show(expr.left)} ${show(expr.right)})`;
    case 'call':
      return `(${expr.name} ${expr.args.map(show).join(' ')})`;
  }
}

export function parsed(source: string): string {
  const result = parseExpression(source);
  if (!result.ok) throw new Error(`No parseó «${source}»: ${result.error.message}`);
  return show(result.value);
}

const origin = { x: 0, y: 0 };

export const node = {
  start: (id = 'inicio'): FlowNode => ({ id, kind: 'start', title: 'Inicio', position: origin }),
  message: (id: string, text = 'Hola'): FlowNode => ({ id, kind: 'message', title: id, position: origin, text }),
  buttons: (id: string, labels: readonly string[], variable = ''): NodeOfKind<'buttons'> => ({
    id,
    kind: 'buttons',
    title: id,
    position: origin,
    text: '¿Qué deseas?',
    variable,
    options: labels.map((label, index) => ({ id: `op-${index + 1}`, label })),
  }),
  capture: (id: string, variable: string, inputType: 'text' | 'number' | 'dni' | 'ruc' | 'email' | 'mobile' = 'text', maxRetries = 1): FlowNode => ({
    id,
    kind: 'capture',
    title: id,
    position: origin,
    prompt: `Escribe ${variable}`,
    variable,
    inputType,
    maxRetries,
    retryMessage: '',
  }),
  condition: (id: string, expression: string): FlowNode => ({ id, kind: 'condition', title: id, position: origin, expression }),
  assign: (id: string, variable: string, expression: string): FlowNode => ({
    id,
    kind: 'assign',
    title: id,
    position: origin,
    variable,
    expression,
  }),
  handoff: (id: string, text = 'Te paso con un asesor.'): FlowNode => ({ id, kind: 'handoff', title: id, position: origin, text }),
  end: (id: string, text = 'Gracias.'): FlowNode => ({ id, kind: 'end', title: id, position: origin, text }),
};

export function edge(source: string, sourcePort: string, target: string): Edge {
  return { source, sourcePort, target };
}

export function flowOf(nodes: readonly FlowNode[], edges: readonly Edge[]): Flow {
  return { version: 1, name: 'Prueba', nodes, edges };
}
