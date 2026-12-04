import type { Value } from '../expr/values';
import { err, ok, type Result } from '../result';
import type { CaptureType } from './types';

export const CAPTURE_TYPE_LABELS: Readonly<Record<CaptureType, string>> = {
  text: 'Texto',
  number: 'Número',
  dni: 'DNI (8 dígitos)',
  ruc: 'RUC (11 dígitos)',
  email: 'Correo',
  mobile: 'Celular (9 dígitos)',
};

/** Mensajes al cliente cuando su respuesta no pasa la validación. */
export const DEFAULT_RETRY_MESSAGES: Readonly<Record<CaptureType, string>> = {
  text: 'No recibí tu respuesta. Escríbela de nuevo, por favor.',
  number: 'Escribe solo el número, por ejemplo 2.',
  dni: 'El DNI tiene 8 dígitos. Revísalo y escríbelo de nuevo.',
  ruc: 'Ese RUC no es válido. Revisa los 11 dígitos.',
  email: 'Ese correo no parece válido. Ejemplo: nombre@correo.com',
  mobile: 'El celular debe tener 9 dígitos y empezar con 9.',
};

const RUC_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;
// 10 persona natural, 15 y 17 casos especiales, 16 extranjeros sin DNI, 20 persona jurídica.
const RUC_PREFIXES: ReadonlySet<string> = new Set(['10', '15', '16', '17', '20']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Hasta 2 decimales: "1,500" no se lee como 1.5 sino que se vuelve a preguntar.
const NUMBER = /^-?\d+(?:[.,]\d{1,2})?$/;

function compact(raw: string): string {
  return raw.replace(/[\s.-]/g, '');
}

export function isValidDni(raw: string): boolean {
  return /^\d{8}$/.test(compact(raw));
}

/** Dígito verificador de un RUC (módulo 11) a partir de sus 10 primeros dígitos. */
export function rucCheckDigit(firstTen: string): number {
  const sum = RUC_WEIGHTS.reduce((total, weight, index) => total + weight * Number(firstTen.charAt(index)), 0);
  const digit = 11 - (sum % 11);
  if (digit === 10) return 0;
  if (digit === 11) return 1;
  return digit;
}

export function isValidRuc(raw: string): boolean {
  const ruc = compact(raw);
  if (!/^\d{11}$/.test(ruc) || !RUC_PREFIXES.has(ruc.slice(0, 2))) return false;
  return rucCheckDigit(ruc.slice(0, 10)) === Number(ruc.charAt(10));
}

/** Celular peruano: 9 dígitos que empiezan con 9; acepta +51, espacios y guiones. */
export function normalizeMobile(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, '').replace(/^\+?51(?=9\d{8}$)/, '');
  return /^9\d{8}$/.test(digits) ? digits : null;
}

export function parseNumberInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!NUMBER.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/** Valida y normaliza lo que escribió el cliente según el tipo de dato pedido. */
export function validateCapture(type: CaptureType, raw: string): Result<Value, string> {
  const trimmed = raw.trim();
  const failure = err(DEFAULT_RETRY_MESSAGES[type]);
  switch (type) {
    case 'text':
      return trimmed.length > 0 ? ok(trimmed) : failure;
    case 'number': {
      const value = parseNumberInput(trimmed);
      return value === null ? failure : ok(value);
    }
    case 'dni':
      return isValidDni(trimmed) ? ok(compact(trimmed)) : failure;
    case 'ruc':
      return isValidRuc(trimmed) ? ok(compact(trimmed)) : failure;
    case 'email':
      return EMAIL.test(trimmed) ? ok(trimmed.toLowerCase()) : failure;
    case 'mobile': {
      const mobile = normalizeMobile(trimmed);
      return mobile === null ? failure : ok(mobile);
    }
  }
}
