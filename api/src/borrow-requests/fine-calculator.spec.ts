import { calculateFine } from './fine-calculator';

describe('calculateFine', () => {
  const dueDate = new Date('2026-11-10T12:00:00.000Z');

  it('charges nothing when the book is returned on the due date', () => {
    expect(calculateFine(dueDate, new Date('2026-11-10T12:00:00.000Z'), 5)).toBe(0);
  });

  it('charges nothing when the book is returned early', () => {
    expect(calculateFine(dueDate, new Date('2026-11-08T09:30:00.000Z'), 5)).toBe(0);
  });

  it('charges the rate for each full day a return is late', () => {
    expect(calculateFine(dueDate, new Date('2026-11-13T12:00:00.000Z'), 5)).toBe(15);
  });

  it('rounds a partial late day up to a whole day', () => {
    expect(calculateFine(dueDate, new Date('2026-11-11T08:00:00.000Z'), 2.5)).toBe(2.5);
  });

  it('rejects a negative daily rate', () => {
    expect(() => calculateFine(dueDate, new Date('2026-11-13T12:00:00.000Z'), -1)).toThrow(
      RangeError,
    );
  });
});
