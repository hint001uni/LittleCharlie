import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SleepModal } from '@/features/modals/SleepModal';
import type { SleepLog } from '@/types/models';

const mockStartSleep = vi.fn();
const mockUpdateSleep = vi.fn();
const mockSaveSleep = vi.fn();
const mockPauseSleep = vi.fn();
const mockResumeSleep = vi.fn();
const mockDiscardSleep = vi.fn();
const mockDeleteSleep = vi.fn();

let mockSleeps: SleepLog[] = [];

vi.mock('@/app/AppContext', () => ({
  useApp: () => ({
    activeChild: { id: 'c1', name: 'Charlie', dob: '2026-10-01', sex: 'male', auState: 'SA', updatedAt: '' },
    sleeps: mockSleeps,
    startSleep: mockStartSleep,
    pauseSleep: mockPauseSleep,
    resumeSleep: mockResumeSleep,
    discardSleep: mockDiscardSleep,
    saveSleep: mockSaveSleep,
    updateSleep: mockUpdateSleep,
    deleteSleep: mockDeleteSleep
  })
}));

describe('SleepModal regressions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockSleeps = [];
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at exact current second (00:00:00) even when opened at :50 seconds', async () => {
    vi.setSystemTime(new Date('2026-12-14T12:44:50.000Z'));
    render(<SleepModal open={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^START$/ }));

    expect(mockStartSleep).toHaveBeenCalledTimes(1);
    const [, startIso] = mockStartSleep.mock.calls[0];
    expect(startIso).toBe('2026-12-14T12:44:50.000Z');
  });

  it('anchors Started 5m ago to pausedAtUtc when paused so elapsed time stays 05:00', async () => {
    const pausedAt = '2026-12-14T12:45:00.000Z';
    mockSleeps = [
      {
        id: 'sl-1',
        childId: 'c1',
        kind: 'night',
        startUtc: '2026-12-14T12:44:00.000Z',
        pausedAtUtc: pausedAt,
        pausedTotalSeconds: 0,
        updatedAt: pausedAt
      }
    ];
    // 15 seconds after pausing
    vi.setSystemTime(new Date('2026-12-14T12:45:15.000Z'));
    render(<SleepModal open={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Started 5m ago' }));

    expect(mockUpdateSleep).toHaveBeenCalledTimes(1);
    const [, patch] = mockUpdateSleep.mock.calls[0];
    expect(patch.startUtc).toBe('2026-12-14T12:40:00.000Z');
  });

  it('closes immediately and triggers saveSleep without waiting on slow persistence', () => {
    let resolveSave!: () => void;
    mockSaveSleep.mockImplementation(
      () => new Promise<void>((resolve) => { resolveSave = resolve; })
    );
    mockSleeps = [
      {
        id: 'sl-overnight',
        childId: 'c1',
        kind: 'night',
        startUtc: '2026-12-28T13:00:00.000Z',
        pausedTotalSeconds: 0,
        updatedAt: '2026-12-28T13:00:00.000Z'
      }
    ];
    vi.setSystemTime(new Date('2026-12-28T22:00:00.000Z'));
    const onClose = vi.fn();

    render(<SleepModal open={true} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockSaveSleep).toHaveBeenCalledTimes(1);
    expect(mockSaveSleep).toHaveBeenCalledWith('sl-overnight', {
      startUtc: '2026-12-28T13:00:00.000Z',
      endUtc: '2026-12-28T22:00:00.000Z',
      kind: 'night',
      notes: undefined
    });
    resolveSave();
  });
});
