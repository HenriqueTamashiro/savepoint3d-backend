import { registerDecorator, type ValidationOptions } from 'class-validator';

// Confere os dois dígitos verificadores do CPF.
// Ex.: "52998224725" → true; "52998224700" → false; "11111111111" → false.
export function isValidCpf(value: string): boolean {
  if (!/^\d{11}$/.test(value) || /^(\d)\1{10}$/.test(value)) return false;
  const digits = value.split('').map(Number);
  for (const length of [9, 10]) {
    let sum = 0;
    for (let index = 0; index < length; index++) {
      sum += digits[index] * (length + 1 - index);
    }
    const check = ((sum * 10) % 11) % 10;
    if (check !== digits[length]) return false;
  }
  return true;
}

export function IsCpf(options?: ValidationOptions) {
  return (target: object, propertyName: string) => {
    registerDecorator({
      name: 'isCpf',
      target: target.constructor,
      propertyName,
      options: { message: 'CPF inválido', ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isValidCpf(value),
      },
    });
  };
}
