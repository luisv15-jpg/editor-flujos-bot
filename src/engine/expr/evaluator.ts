import { ExpressionFailure, type ExpressionError } from './errors';
import { FUNCTIONS } from './functions';
import { parseExpression, type BinaryOperator, type Expr } from './parser';
import { formatValue, normalizeNumber, typeName, type Value, type Variables } from './values';
import { err, ok, type Result } from '../result';

export function evaluate(expr: Expr, variables: Variables): Result<Value, ExpressionError> {
  try {
    const value = evaluateNode(expr, variables);
    return ok(typeof value === 'number' ? normalizeNumber(value) : value);
  } catch (error) {
    if (error instanceof ExpressionFailure) return err(error.detail);
    throw error;
  }
}

/** Atajo para quien tiene el texto y no el árbol: parsea y evalúa. */
export function evaluateSource(source: string, variables: Variables): Result<Value, ExpressionError> {
  const parsed = parseExpression(source);
  return parsed.ok ? evaluate(parsed.value, variables) : parsed;
}

function evaluateNode(node: Expr, variables: Variables): Value {
  switch (node.type) {
    case 'number':
    case 'string':
    case 'boolean':
      return node.value;
    case 'variable': {
      const value = Object.hasOwn(variables, node.name) ? variables[node.name] : undefined;
      if (value === undefined) {
        throw new ExpressionFailure(`La variable «${node.name}» todavía no tiene valor`, node.start, node.end);
      }
      return value;
    }
    case 'unary':
      return evaluateUnary(node, variables);
    case 'logical':
      return evaluateLogical(node, variables);
    case 'binary':
      return evaluateBinary(node, evaluateNode(node.left, variables), evaluateNode(node.right, variables));
    case 'call':
      return evaluateCall(node, variables);
  }
}

function evaluateUnary(node: Extract<Expr, { type: 'unary' }>, variables: Variables): Value {
  const value = evaluateNode(node.operand, variables);
  if (node.op === '-') {
    if (typeof value !== 'number') {
      throw new ExpressionFailure(`El signo «-» necesita un número, no ${typeName(value)}`, node.operand.start, node.operand.end);
    }
    return -value;
  }
  return !expectBoolean(value, node.operand, 'no');
}

function evaluateLogical(node: Extract<Expr, { type: 'logical' }>, variables: Variables): Value {
  const left = expectBoolean(evaluateNode(node.left, variables), node.left, node.op);
  // Cortocircuito: con "falso y ..." no se evalúa la derecha, que puede usar variables sin valor.
  if (node.op === 'y' && !left) return false;
  if (node.op === 'o' && left) return true;
  return expectBoolean(evaluateNode(node.right, variables), node.right, node.op);
}

function expectBoolean(value: Value, at: Expr, op: string): boolean {
  if (typeof value === 'boolean') return value;
  throw new ExpressionFailure(`«${op}» trabaja con verdadero o falso, pero aquí hay ${typeName(value)}`, at.start, at.end);
}

type BinaryNode = Extract<Expr, { type: 'binary' }>;

function evaluateBinary(node: BinaryNode, left: Value, right: Value): Value {
  switch (node.op) {
    case '+':
      return add(node, left, right);
    case '-':
    case '*':
    case '/':
      return arithmetic(node, expectNumber(left, node.left, node.op), expectNumber(right, node.right, node.op));
    case '==':
    case '!=':
      return equality(node, left, right);
    default:
      return ordering(node, left, right);
  }
}

function add(node: BinaryNode, left: Value, right: Value): Value {
  if (typeof left === 'number' && typeof right === 'number') return checkedNumber(left + right, node);
  const hasText = typeof left === 'string' || typeof right === 'string';
  const hasBoolean = typeof left === 'boolean' || typeof right === 'boolean';
  if (hasText && !hasBoolean) return formatValue(left) + formatValue(right);
  throw new ExpressionFailure(`No se puede sumar ${typeName(left)} con ${typeName(right)}`, node.opStart, node.opEnd);
}

function arithmetic(node: BinaryNode, left: number, right: number): number {
  if (node.op === '-') return checkedNumber(left - right, node);
  if (node.op === '*') return checkedNumber(left * right, node);
  if (right === 0) throw new ExpressionFailure('No se puede dividir entre cero', node.right.start, node.right.end);
  return checkedNumber(left / right, node);
}

function expectNumber(value: Value, at: Expr, op: BinaryOperator): number {
  if (typeof value === 'number') return value;
  throw new ExpressionFailure(`«${op}» necesita números, pero aquí hay ${typeName(value)}`, at.start, at.end);
}

function checkedNumber(value: number, node: BinaryNode): number {
  if (!Number.isFinite(value)) {
    throw new ExpressionFailure('El resultado es demasiado grande', node.start, node.end);
  }
  return value;
}

function equality(node: BinaryNode, left: Value, right: Value): boolean {
  // Comparar tipos distintos casi siempre es un error de diseño (cantidad == '2'), no un "falso".
  if (typeof left !== typeof right) {
    throw new ExpressionFailure(`No se puede comparar ${typeName(left)} con ${typeName(right)}`, node.opStart, node.opEnd);
  }
  const same = typeof left === 'number' && typeof right === 'number' ? normalizeNumber(left) === normalizeNumber(right) : left === right;
  return node.op === '==' ? same : !same;
}

function ordering(node: BinaryNode, left: Value, right: Value): boolean {
  const diff = compareOrdered(node, left, right);
  switch (node.op) {
    case '<':
      return diff < 0;
    case '<=':
      return diff <= 0;
    case '>':
      return diff > 0;
    default:
      return diff >= 0;
  }
}

function compareOrdered(node: BinaryNode, left: Value, right: Value): number {
  if (typeof left === 'number' && typeof right === 'number') return normalizeNumber(left) - normalizeNumber(right);
  if (typeof left === 'string' && typeof right === 'string') return left.localeCompare(right, 'es');
  throw new ExpressionFailure(
    `«${node.op}» compara dos números o dos textos, no ${typeName(left)} con ${typeName(right)}`,
    node.opStart,
    node.opEnd,
  );
}

function evaluateCall(node: Extract<Expr, { type: 'call' }>, variables: Variables): Value {
  const spec = FUNCTIONS.get(node.name);
  if (spec === undefined) {
    throw new ExpressionFailure(`No existe la función «${node.name}»`, node.start, node.nameEnd);
  }
  const args = node.args.map((arg) => evaluateNode(arg, variables));
  const result = spec.apply(args);
  if (result.ok) return result.value;
  const culprit = result.error.argIndex === undefined ? undefined : node.args[result.error.argIndex];
  throw new ExpressionFailure(result.error.message, culprit?.start ?? node.start, culprit?.end ?? node.end);
}
