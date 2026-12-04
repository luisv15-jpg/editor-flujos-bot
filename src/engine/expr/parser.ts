import { ExpressionFailure, type ExpressionError } from './errors';
import { FUNCTIONS, FUNCTION_NAMES } from './functions';
import { tokenize, type Operator, type Token } from './tokenizer';
import { err, ok, type Result } from '../result';

export type BinaryOperator = '+' | '-' | '*' | '/' | '==' | '!=' | '<' | '<=' | '>' | '>=';

interface Span {
  readonly start: number;
  readonly end: number;
}

export type Expr =
  | (Span & { readonly type: 'number'; readonly value: number })
  | (Span & { readonly type: 'string'; readonly value: string })
  | (Span & { readonly type: 'boolean'; readonly value: boolean })
  | (Span & { readonly type: 'variable'; readonly name: string })
  | (Span & { readonly type: 'unary'; readonly op: '-' | 'no'; readonly operand: Expr })
  | (Span & {
      readonly type: 'binary';
      readonly op: BinaryOperator;
      readonly left: Expr;
      readonly right: Expr;
      readonly opStart: number;
      readonly opEnd: number;
    })
  | (Span & { readonly type: 'logical'; readonly op: 'y' | 'o'; readonly left: Expr; readonly right: Expr })
  | (Span & { readonly type: 'call'; readonly name: string; readonly args: readonly Expr[]; readonly nameEnd: number });

/*
 * Precedencias (mayor número = se agrupa antes):
 *   o (10) < y (20) < no (25, prefijo) < comparaciones (30) < + - (40) < * / (50) < - unario (60)
 * "no" queda por debajo de las comparaciones, como `not` en Python: `no total > 60`
 * se lee `no (total > 60)`, que es lo que alguien espera al escribirlo en español.
 */
/** Tope de anidamiento: evita desbordar la pila con miles de paréntesis. */
const MAX_DEPTH = 64;
const COMPARISON_POWER = 30;
const NOT_POWER = 25;
const NEGATION_POWER = 60;

function infixPower(op: Operator): number | null {
  switch (op) {
    case 'o':
      return 10;
    case 'y':
      return 20;
    case '==':
    case '!=':
    case '<':
    case '<=':
    case '>':
    case '>=':
      return COMPARISON_POWER;
    case '+':
    case '-':
      return 40;
    case '*':
    case '/':
      return 50;
    case 'no':
      return null;
  }
}

export function parseExpression(source: string): Result<Expr, ExpressionError> {
  try {
    return ok(new Parser(source).parseRoot());
  } catch (error) {
    if (error instanceof ExpressionFailure) return err(error.detail);
    throw error;
  }
}

class Parser {
  private readonly source: string;
  private readonly tokens: readonly Token[];
  private index = 0;
  private depth = 0;

  constructor(source: string) {
    this.source = source;
    this.tokens = tokenize(source);
  }

  parseRoot(): Expr {
    const expr = this.parseExpr(0);
    const next = this.peek();
    if (next.kind !== 'eof') {
      throw new ExpressionFailure(`Sobra «${this.text(next)}»: ¿falta un operador antes?`, next.start, next.end);
    }
    return expr;
  }

  private peek(): Token {
    const token = this.tokens[this.index];
    if (token === undefined) throw new ExpressionFailure('Fin inesperado', this.source.length, this.source.length);
    return token;
  }

  private advance(): Token {
    const token = this.peek();
    if (token.kind !== 'eof') this.index += 1;
    return token;
  }

  private text(token: Token): string {
    return this.source.slice(token.start, token.end);
  }

  private parseExpr(minPower: number): Expr {
    if (this.depth >= MAX_DEPTH) {
      const token = this.peek();
      throw new ExpressionFailure('La expresión tiene demasiados niveles anidados', token.start, token.end);
    }
    this.depth += 1;
    try {
      return this.parseInfix(this.parsePrefix(), minPower);
    } finally {
      this.depth -= 1;
    }
  }

  private parseInfix(first: Expr, minPower: number): Expr {
    let left = first;
    let previousWasComparison = false;
    for (;;) {
      const token = this.peek();
      if (token.kind !== 'operator') return left;
      const power = infixPower(token.op);
      if (power === null || power <= minPower) return left;
      if (power === COMPARISON_POWER && previousWasComparison) {
        throw new ExpressionFailure(
          'No se pueden encadenar comparaciones; únelas con y. Ej.: a < b y b < c',
          token.start,
          token.end,
        );
      }
      this.advance();
      const right = this.parseExpr(power);
      left = buildInfix(token, left, right);
      previousWasComparison = power === COMPARISON_POWER;
    }
  }

  private parsePrefix(): Expr {
    const token = this.advance();
    switch (token.kind) {
      case 'number':
        return { type: 'number', value: token.value, start: token.start, end: token.end };
      case 'string':
        return { type: 'string', value: token.value, start: token.start, end: token.end };
      case 'boolean':
        return { type: 'boolean', value: token.value, start: token.start, end: token.end };
      case 'identifier':
        return this.peek().kind === 'lparen'
          ? this.parseCall(token.name, token.start, token.end)
          : { type: 'variable', name: token.name, start: token.start, end: token.end };
      case 'lparen':
        return this.parseGroup(token);
      case 'operator':
        return this.parseUnary(token);
      default:
        throw this.missingValue(token);
    }
  }

  private parseGroup(open: Token): Expr {
    const inner = this.parseExpr(0);
    const close = this.peek();
    if (close.kind === 'rparen') {
      this.advance();
      return { ...inner, start: open.start, end: close.end };
    }
    if (close.kind === 'eof') {
      throw new ExpressionFailure('Falta cerrar este paréntesis', open.start, open.end);
    }
    throw new ExpressionFailure(`Se esperaba «)» y apareció «${this.text(close)}»`, close.start, close.end);
  }

  private parseUnary(token: Extract<Token, { kind: 'operator' }>): Expr {
    if (token.op !== '-' && token.op !== 'no') throw this.missingValue(token);
    const operand = this.parseExpr(token.op === '-' ? NEGATION_POWER : NOT_POWER);
    return { type: 'unary', op: token.op, operand, start: token.start, end: operand.end };
  }

  private parseCall(name: string, start: number, nameEnd: number): Expr {
    const spec = FUNCTIONS.get(name);
    if (spec === undefined) {
      throw new ExpressionFailure(
        `No existe la función «${name}». Disponibles: ${FUNCTION_NAMES.join(', ')}`,
        start,
        nameEnd,
      );
    }
    this.advance();
    const args: Expr[] = [];
    if (this.peek().kind !== 'rparen') {
      for (;;) {
        args.push(this.parseExpr(0));
        const separator = this.peek();
        if (separator.kind === 'comma') {
          this.advance();
          continue;
        }
        if (separator.kind === 'rparen') break;
        if (separator.kind === 'eof') throw new ExpressionFailure(`Falta cerrar el paréntesis de ${name}(`, start, nameEnd + 1);
        throw new ExpressionFailure(`Se esperaba «,» o «)» y apareció «${this.text(separator)}»`, separator.start, separator.end);
      }
    }
    const close = this.advance();
    if (args.length < spec.minArgs || args.length > spec.maxArgs) {
      throw new ExpressionFailure(`${name} recibe ${describeArity(spec.minArgs, spec.maxArgs)}: ${spec.signature}`, start, close.end);
    }
    return { type: 'call', name, args, start, end: close.end, nameEnd };
  }

  private missingValue(token: Token): ExpressionFailure {
    if (token.kind === 'eof') {
      const message = this.tokens.length === 1 ? 'La expresión está vacía' : 'La expresión quedó incompleta: falta un valor al final';
      return new ExpressionFailure(message, token.start, token.end);
    }
    return new ExpressionFailure(`Falta un valor antes de «${this.text(token)}»`, token.start, token.end);
  }
}

function buildInfix(token: Extract<Token, { kind: 'operator' }>, left: Expr, right: Expr): Expr {
  const span = { start: left.start, end: right.end };
  if (token.op === 'y' || token.op === 'o') return { type: 'logical', op: token.op, left, right, ...span };
  if (token.op === 'no') throw new ExpressionFailure('«no» va delante de un valor', token.start, token.end);
  return { type: 'binary', op: token.op, left, right, opStart: token.start, opEnd: token.end, ...span };
}

function describeArity(min: number, max: number): string {
  if (min === max) return min === 1 ? '1 valor' : `${min} valores`;
  return `de ${min} a ${max} valores`;
}

/** Nombres de variables que lee la expresión, sin repetir y en orden de aparición. */
export function collectVariables(expr: Expr): string[] {
  const names = new Set<string>();
  const visit = (node: Expr): void => {
    switch (node.type) {
      case 'variable':
        names.add(node.name);
        return;
      case 'unary':
        visit(node.operand);
        return;
      case 'binary':
      case 'logical':
        visit(node.left);
        visit(node.right);
        return;
      case 'call':
        node.args.forEach(visit);
        return;
      default:
        return;
    }
  };
  visit(expr);
  return Array.from(names);
}
