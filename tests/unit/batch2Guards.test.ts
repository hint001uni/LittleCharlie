import { describe, expect, it } from 'vitest';
import { getVaccineDueDate } from '@/domain/vaccines';
import { getMedicationSpacing } from '@/domain/alerts';

describe('Batch 2 clinical, vaccine, and reliability guards', () => {
  it('getVaccineDueDate clamps month-end dates instead of overflowing into the next month', () => {
    expect(getVaccineDueDate('2025-10-31', 4)).toBe('28 Feb 2026');
    expect(getVaccineDueDate('2024-01-31', 1)).toBe('29 Feb 2024');
    expect(getVaccineDueDate('bad-dob', 4)).toBe('');
  });

  it('getMedicationSpacing handles malformed timestampUtc without throwing RangeError', () => {
    const status = getMedicationSpacing(
      {
        id: 'med-1',
        childId: 'child-primary',
        name: 'Paracetamol',
        category: 'medication',
        minIntervalHours: 4,
        startDate: '2026-12-29',
        active: true,
        updatedAt: '2026-12-29T00:00:00.000Z'
      },
      [
        {
          id: 'log-bad',
          routineId: 'med-1',
          childId: 'child-primary',
          timestampUtc: 'not-a-timestamp',
          updatedAt: '2026-12-29T00:00:00.000Z'
        }
      ],
      '2026-12-29T05:00:00.000Z'
    );
    expect(status.isEligibleNow).toBe(true);
    expect(status.minsUntilEligible).toBe(0);
  });
});
