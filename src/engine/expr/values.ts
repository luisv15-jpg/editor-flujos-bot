export type Value = number | string | boolean;
export type Variables = Readonly<Record<string, Value>>;

const PRECISION = 15;

/**
 * Quita el ruido de coma flotante: 19.9 * 3 da 59.699999999999996 en JS y aquí 59.7.
 * Se aplica como en una hoja de cálculo: al comparar y al entregar el resultado final,
 * no en cada paso, para que 1 / 3 * 3 siga dando 1.
 */
export function normalizeNumber(value: number): number {
  return Number(value.toPrecision(PRECISION));
}

export function typeName(value: Value): string {
  if (typeof value === 'number') return 'un número';
  if (typeof value === 'string') return 'un texto';
  return 'un valor sí/no';
}

const decimalFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
  useGrouping: false,
});

/**
 * Formato para mostrar al cliente. Los enteros salen tal cual y los decimales con
 * al menos dos cifras, porque en estos flujos casi siempre son soles (19.90, no 19.9).
 */
export function formatValue(value: Value): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'sí' : 'no';
  if (Number.isInteger(value)) return String(value);
  return decimalFormat.format(value);
}

/** Formato de depuración: como se escribiría el valor dentro de una expresión. */
export function literalOf(value: Value): string {
  if (typeof value === 'string') return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (typeof value === 'boolean') return value ? 'verdadero' : 'falso';
  return String(value);
}
