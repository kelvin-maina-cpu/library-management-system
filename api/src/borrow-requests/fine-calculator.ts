const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Calculates the overdue fine for a borrowed book.
 *
 * Returns 0 when the book comes back on or before its due date. Otherwise every
 * started day past the due date is charged at `ratePerDay`, and partial days are
 * rounded up so a late return is never free.
 */
export function calculateFine(dueDate: Date, returnDate: Date, ratePerDay: number): number {
  if (!Number.isFinite(ratePerDay) || ratePerDay < 0) {
    throw new RangeError('ratePerDay must be a non-negative number');
  }

  const due = dueDate instanceof Date ? dueDate.getTime() : NaN;
  const returned = returnDate instanceof Date ? returnDate.getTime() : NaN;
  if (!Number.isFinite(due) || !Number.isFinite(returned)) {
    throw new RangeError('dueDate and returnDate must be valid dates');
  }

  if (returned <= due) return 0;

  const daysLate = Math.ceil((returned - due) / MS_PER_DAY);
  return Math.round(daysLate * ratePerDay * 100) / 100;
}
