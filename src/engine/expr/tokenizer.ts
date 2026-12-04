import { ExpressionFailure } from './errors';

export type Operator = '+' | '-' | '*' | '/' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'y' | 'o' | 'no';

interface Span {
  readonly start: number;
  readonly end: number;
}

export type Token =
  | (Span & { readonly kind: 'number'; readonly value: number })
  | (Span & { readonly kind: 'string'; readonly value: string })
  | (Span & { readonly kind: 'boolean'; readonly value: boolean })
  | (Span & { readonly kind: 'identifier'; readonly name: string })
  | (Span & { readonly kind: 'operator'; readonly op: Operator; readonly text: string })
  | (Span & { readonly kind: 'lparen' | 'rparen' | 'comma' | 'eof' });

/** Palabras reservadas: no pueden usarse como nombre de variable. */
export const RESERVED_WORDS: ReadonlySet<string> = new Set(['y', 'o', 'no', 'verdadero', 'falso']);

// Map y no objeto literal: con un objeto, "toString" encontraba la función heredada.
const WORD_OPERATORS: ReadonlyMap<string, Operator> = new Map([
  ['y', 'y'],
  ['o', 'o'],
  ['no', 'no'],
]);

// Los de dos caracteres van primero para que "<=" no se lea como "<" seguido de "=".
const SYMBOL_OPERATORS: ReadonlyArray<readonly [string, Operator]> = [
  ['==', '=='],
  ['!=', '!='],
  ['<=', '<='],
  ['>=', '>='],
  ['&&', 'y'],
  ['||', 'o'],
  ['<', '<'],
  ['>', '>'],
  ['+', '+'],
  ['-', '-'],
  ['*', '*'],
  ['/', '/'],
  ['!', 'no'],
];

const IDENT_START = /[\p{L}_]/u;
// \p{M}: marcas combinantes, por si una tilde llega descompuesta (NFD) al pegar texto.
const IDENT_PART = /[\p{L}\p{M}\p{N}_]/u;
const DIGIT = /[0-9]/;
const SPACE = /\s/;

export function isValidIdentifier(name: string): boolean {
  if (name.length === 0 || RESERVED_WORDS.has(name)) return false;
  const [first, ...rest] = Array.from(name.normalize('NFC'));
  return first !== undefined && IDENT_START.test(first) && rest.every((ch) => IDENT_PART.test(ch));
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const ch = source.charAt(index);
    if (SPACE.test(ch)) {
      index += 1;
      continue;
    }
    const token = readToken(source, index, ch);
    tokens.push(token);
    index = token.end;
  }
  tokens.push({ kind: 'eof', start: source.length, end: source.length });
  return tokens;
}

function readToken(source: string, start: number, ch: string): Token {
  if (DIGIT.test(ch)) return readNumber(source, start);
  if (ch === "'") return readString(source, start);
  if (IDENT_START.test(ch)) return readWord(source, start);
  if (ch === '(') return { kind: 'lparen', start, end: start + 1 };
  if (ch === ')') return { kind: 'rparen', start, end: start + 1 };
  if (ch === ',') return { kind: 'comma', start, end: start + 1 };
  return readSymbol(source, start, ch);
}

function readNumber(source: string, start: number): Token {
  let end = start;
  while (DIGIT.test(source.charAt(end))) end += 1;
  if (source.charAt(end) === '.') {
    const fractionStart = end + 1;
    end = fractionStart;
    while (DIGIT.test(source.charAt(end))) end += 1;
    if (end === fractionStart) {
      throw new ExpressionFailure('Falta la parte decimal después del punto', start, end);
    }
  }
  const value = Number(source.slice(start, end));
  if (!Number.isFinite(value)) throw new ExpressionFailure('El número es demasiado grande', start, end);
  return { kind: 'number', value, start, end };
}

function readString(source: string, start: number): Token {
  let value = '';
  let index = start + 1;
  while (index < source.length) {
    const ch = source.charAt(index);
    if (ch === "'") return { kind: 'string', value, start, end: index + 1 };
    if (ch === '\\' && index + 1 < source.length) {
      value += source.charAt(index + 1);
      index += 2;
      continue;
    }
    value += ch;
    index += 1;
  }
  throw new ExpressionFailure('Falta cerrar el texto con una comilla simple', start, source.length);
}

function readWord(source: string, start: number): Token {
  let end = start + 1;
  while (end < source.length && IDENT_PART.test(source.charAt(end))) end += 1;
  const word = source.slice(start, end).normalize('NFC');
  const op = WORD_OPERATORS.get(word);
  if (op !== undefined) return { kind: 'operator', op, text: word, start, end };
  if (word === 'verdadero' || word === 'falso') {
    return { kind: 'boolean', value: word === 'verdadero', start, end };
  }
  return { kind: 'identifier', name: word, start, end };
}

function readSymbol(source: string, start: number, ch: string): Token {
  for (const [text, op] of SYMBOL_OPERATORS) {
    if (source.startsWith(text, start)) {
      return { kind: 'operator', op, text, start, end: start + text.length };
    }
  }
  throw new ExpressionFailure(symbolHint(ch), start, start + 1);
}

function symbolHint(ch: string): string {
  if (ch === '=') return 'Para comparar usa == (un solo = no vale aquí)';
  if (ch === '&' || ch === '|') return 'Usa && o || (o las palabras y, o)';
  if (ch === '"') return "Los textos van entre comillas simples: 'así'";
  return `Carácter no válido: «${ch}»`;
}
