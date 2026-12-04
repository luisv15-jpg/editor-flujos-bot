/** Error de una expresión con el tramo del texto fuente que lo causó (índices base 0). */
export interface ExpressionError {
  readonly message: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Se lanza dentro del tokenizador, el parser y el evaluador para cortar la
 * recursión de una vez; las funciones públicas la atrapan y devuelven un Result.
 */
export class ExpressionFailure extends Error {
  readonly detail: ExpressionError;

  constructor(message: string, start: number, end: number) {
    super(message);
    this.name = 'ExpressionFailure';
    this.detail = { message, start, end: Math.max(end, start) };
  }
}

export function describeExpressionError(error: ExpressionError): string {
  return `Columna ${error.start + 1}: ${error.message}`;
}
