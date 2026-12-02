import { Prisma } from '../../generated/prisma/client';

// Dinheiro é sempre calculado em centavos inteiros (bigint) para não sofrer
// com arredondamento de ponto flutuante: 0.1 + 0.2 !== 0.3 em JavaScript.
export function decimalToCents(value: Prisma.Decimal): bigint {
  const [integer, fraction] = value.toFixed(2).split('.');
  return BigInt(integer) * 100n + BigInt(fraction);
}

export function centsToDecimal(value: bigint): string {
  const integer = value / 100n;
  const fraction = (value % 100n).toString().padStart(2, '0');
  return `${integer}.${fraction}`;
}
