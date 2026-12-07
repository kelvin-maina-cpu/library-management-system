import { BadRequestException } from '@nestjs/common';
import { ParseOptionalIntPipe } from './parse-optional-int.pipe';

describe('ParseOptionalIntPipe', () => {
  const pipe = new ParseOptionalIntPipe();

  it.each([undefined, null, ''])('treats %p as an omitted value', async (value) => {
    expect(pipe.transform(value)).toBeUndefined();
  });

  it.each(['12', 12])('parses a numeric query value %p', (value) => {
    expect(pipe.transform(value)).toBe(12);
  });

  it.each(['twelve', 1.2, Number.MAX_SAFE_INTEGER + 1])(
    'rejects an invalid integer query value %p',
    (value) => {
      expect(() => pipe.transform(value)).toThrow(BadRequestException);
    },
  );

  it('rejects numeric strings that are not integers', () => {
    expect(() => pipe.transform('1.2')).toThrow(BadRequestException);
  });
});
