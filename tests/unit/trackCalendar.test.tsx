import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TrackTab } from '@/features/track/TrackTab';
import { TodayTab } from '@/features/today/TodayTab';

vi.mock('@/app/AppContext', () => ({
  useApp: () => ({
    activeChild: {
      id: 'c1',
      householdId: 'hh1',
      name: 'Charlie',
      dob: '2026-08-15',
      sex: 'male',
      auState: 'SA',
      updatedAt: ''
    },
    settings: {
      id: 'default',
      theme: 'dark',
      activeChildId: 'c1',
      pumpingEnabled: false,
      sicknessTileEnabled: true,
      predictionDisplay: 'clock',
      dismissedAlerts: {},
      householdId: 'hh1',
      householdInviteCode: '',
      alertRules: {
        minWetNappies12h: 3,
        maxFeedGapHours: 6,
        minSleepHours24h: 10,
        feverThresholdC: 38,
        quietHoursStart: '21:00',
        quietHoursEnd: '07:00'
      }
    },
    sleeps: [],
    feeds: [],
    nappies: [],
    foods: [],
    growths: [],
    temperatures: [],
    routines: [],
    routineLogs: [],
    pumpings: [],
    addGrowth: vi.fn(),
    deleteGrowth: vi.fn(),
    deleteFood: vi.fn(),
    dismissAlert: vi.fn(),
    logRoutineDose: vi.fn(),
    addPumpingLog: vi.fn(),
    updateSettings: vi.fn(),
    showToast: vi.fn()
  })
}));

function getCalendarDateKeys(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-date-key]')).map(
    (btn) => btn.getAttribute('data-date-key') ?? ''
  );
}

describe('Reports calendar strip & Home tile order', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Local noon on 2026-12-15 so date keys are stable across timezones
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the displayed week fixed when selecting another date in Reports calendar', () => {
    const { container } = render(<TrackTab />);

    const initialWeek = getCalendarDateKeys(container);
    expect(initialWeek).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15'
    ]);

    const dec12Btn = container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-12"]')!;
    fireEvent.click(dec12Btn);

    // Week strip must NOT shift when picking a date
    expect(getCalendarDateKeys(container)).toEqual(initialWeek);
    expect(dec12Btn.getAttribute('aria-pressed')).toBe('true');

    const dec15Btn = container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-15"]')!;
    expect(dec15Btn.getAttribute('aria-pressed')).toBe('false');
    expect(dec15Btn.getAttribute('aria-current')).toBe('date');
  });

  it('shifts week with arrows and jumps back to today via the Today button', () => {
    const { container } = render(<TrackTab />);

    // Select an earlier day in the current week first
    fireEvent.click(container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-11"]')!);

    // Click Previous week arrow -> week shifts -7 days and selected date shifts -7 days
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(getCalendarDateKeys(container)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08'
    ]);
    expect(
      container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-04"]')?.getAttribute('aria-pressed')
    ).toBe('true');

    // Click Next week arrow -> shifts forward +7 days
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    expect(getCalendarDateKeys(container)).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15'
    ]);
    expect(
      container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-11"]')?.getAttribute('aria-pressed')
    ).toBe('true');

    // Navigate two weeks back, then click Today
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));

    expect(getCalendarDateKeys(container)).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15'
    ]);
    expect(
      container.querySelector<HTMLButtonElement>('button[data-date-key="2026-12-15"]')?.getAttribute('aria-pressed')
    ).toBe('true');
  });

  it('places Nappy above Solids on the Home screen', () => {
    render(<TodayTab onOpenSickness={vi.fn()} />);

    const nappyBtn = screen.getByRole('button', { name: /Nappy/i });
    const solidsBtn = screen.getByRole('button', { name: /Solids/i });

    // DOCUMENT_POSITION_FOLLOWING means solidsBtn comes after nappyBtn in DOM order
    expect(Boolean(nappyBtn.compareDocumentPosition(solidsBtn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});
