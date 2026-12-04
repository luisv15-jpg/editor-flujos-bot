import { normalizeNumber, typeName, type Value } from './values';
import { err, ok, type Result } from '../result';

export interface FunctionError {
  readonly message: string;
  /** Índice del argumento culpable, para señalarlo en el texto; sin índice se marca la llamada. */
  readonly argIndex?: number;
}

export interface FunctionSpec {
  readonly name: string;
  readonly signature: string;
  readonly description: string;
  readonly minArgs: number;
  readonly maxArgs: number;
  readonly apply: (args: readonly Value[]) => Result<Value, FunctionError>;
}

const MAX_DECIMALS = 6;

function expectText(value: Value | undefined, argIndex: number, fn: string): Result<string, FunctionError> {
  if (typeof value === 'string') return ok(value);
  const found = value === undefined ? 'nada' : typeName(value);
  return err({ message: `${fn} espera un texto, pero recibió ${found}`, argIndex });
}

function expectNumber(value: Value | undefined, argIndex: number, fn: string): Result<number, FunctionError> {
  if (typeof value === 'number') return ok(value);
  const found = value === undefined ? 'nada' : typeName(value);
  return err({ message: `${fn} espera un número, pero recibió ${found}`, argIndex });
}

/**
 * Redondeo comercial (la mitad se aleja del cero): 2.5 → 3 y -2.5 → -3; Math.round daría -2.
 * Se normaliza antes de redondear para que 1.005 con 2 decimales dé 1.01 y no 1.00.
 */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const scaled = normalizeNumber(Math.abs(value) * factor);
  return normalizeNumber((Math.sign(value) * Math.round(scaled)) / factor);
}

const lowercase: FunctionSpec = {
  name: 'minusculas',
  signature: 'minusculas(texto)',
  description: 'Pasa el texto a minúsculas.',
  minArgs: 1,
  maxArgs: 1,
  apply: ([text]) => {
    const checked = expectText(text, 0, 'minusculas');
    return checked.ok ? ok(checked.value.toLocaleLowerCase('es-PE')) : checked;
  },
};

const contains: FunctionSpec = {
  name: 'contiene',
  signature: "contiene(texto, 'buscado')",
  description: 'Verdadero si el texto incluye lo buscado. Distingue mayúsculas: combínalo con minusculas().',
  minArgs: 2,
  maxArgs: 2,
  apply: ([text, search]) => {
    const haystack = expectText(text, 0, 'contiene');
    if (!haystack.ok) return haystack;
    const needle = expectText(search, 1, 'contiene');
    if (!needle.ok) return needle;
    return ok(haystack.value.includes(needle.value));
  },
};

const length: FunctionSpec = {
  name: 'longitud',
  signature: 'longitud(texto)',
  description: 'Cantidad de caracteres del texto.',
  minArgs: 1,
  maxArgs: 1,
  apply: ([text]) => {
    const checked = expectText(text, 0, 'longitud');
    return checked.ok ? ok(Array.from(checked.value).length) : checked;
  },
};

const round: FunctionSpec = {
  name: 'redondear',
  signature: 'redondear(numero, decimales)',
  description: 'Redondea a la cantidad de decimales indicada (0 si no se indica).',
  minArgs: 1,
  maxArgs: 2,
  apply: ([value, decimals = 0]) => {
    const number = expectNumber(value, 0, 'redondear');
    if (!number.ok) return number;
    const places = expectNumber(decimals, 1, 'redondear');
    if (!places.ok) return places;
    if (!Number.isInteger(places.value) || places.value < 0 || places.value > MAX_DECIMALS) {
      return err({ message: `Los decimales deben ser un entero entre 0 y ${MAX_DECIMALS}`, argIndex: 1 });
    }
    const rounded = roundTo(number.value, places.value);
    return Number.isFinite(rounded) ? ok(rounded) : err({ message: 'El número es demasiado grande para redondear' });
  },
};

export const FUNCTIONS: ReadonlyMap<string, FunctionSpec> = new Map(
  [lowercase, contains, length, round].map((spec) => [spec.name, spec]),
);

export const FUNCTION_NAMES: readonly string[] = Array.from(FUNCTIONS.keys());
