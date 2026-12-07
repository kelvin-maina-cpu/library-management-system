import { BadRequestException } from '@nestjs/common';

export class ParseOptionalIntPipe {
  transform(value: unknown): number | undefined {
    if (value == null || value === '') return undefined;
    if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
    if (typeof value !== 'string' || !/^-?\d+$/.test(value)) {
      throw new BadRequestException('Validation failed (numeric string is expected)');
    }

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new BadRequestException('Validation failed (numeric string is expected)');
    }
    return parsed;
  }
}
