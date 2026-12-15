import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { HealthTab } from '@/features/health/HealthTab';

const mockAddSicknessEpisode = vi.fn();
const mockAddTemperature = vi.fn();
const mockAddSicknessPhoto = vi.fn();
const mockLoadEpisodePhotos = vi.fn();
const mockEmpty: never[] = [];
const mockSicknesses = [
  {
    id: 'ep-1',
    childId: 'c1',
    title: 'Viral fever',
    startedAtUtc: '2026-12-15T01:00:00Z',
    updatedAt: '2026-12-15T01:00:00Z'
  }
];
const mockChild = {
  id: 'c1',
  householdId: 'hh1',
  name: 'Charlie',
  dob: '2026-08-15',
  sex: 'male' as const,
  auState: 'SA' as const,
  updatedAt: ''
};
const mockSettings = {
  id: 'default',
  theme: 'dark' as const,
  activeChildId: 'c1',
  pumpingEnabled: false,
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
};

vi.mock('@/app/AppContext', () => ({
  useApp: () => ({
    activeChild: mockChild,
    settings: mockSettings,
    vaccines: mockEmpty,
    sicknesses: mockSicknesses,
    temperatures: mockEmpty,
    loadEpisodePhotos: mockLoadEpisodePhotos,
    addTemperature: mockAddTemperature,
    addSicknessEpisode: mockAddSicknessEpisode,
    resolveSicknessEpisode: vi.fn(),
    deleteSicknessEpisode: vi.fn(),
    addSicknessPhoto: mockAddSicknessPhoto,
    toggleVaccine: vi.fn(),
    updateSettings: vi.fn(),
    showToast: vi.fn()
  })
}));

describe('HealthTab Sickness flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadEpisodePhotos.mockResolvedValue([]);
    mockAddSicknessEpisode.mockResolvedValue({
      id: 'ep-new',
      childId: 'c1',
      title: 'Ear infection',
      startedAtUtc: '2026-12-15T02:00:00Z',
      updatedAt: '2026-12-15T02:00:00Z'
    });
  });

  it('hides episode details by default and opens a dedicated detail page when tapping history', () => {
    render(<HealthTab initialSub="sickness" />);

    expect(screen.getByText('Log Sickness / Issue')).toBeTruthy();
    expect(screen.getByText('Sickness History (1)')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();

    // Tap the history item to open the full-screen detail page
    fireEvent.click(screen.getByRole('button', { name: /Viral fever/i }));
    expect(screen.getByRole('dialog', { name: 'Viral fever' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Log Temp/i })).toBeTruthy();

    // Tap Back to close back to the clean Sickness menu
    fireEvent.click(screen.getByRole('button', { name: 'Back to sickness history' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('logs episode title and optional temperature together in one submit', async () => {
    render(<HealthTab initialSub="sickness" />);

    fireEvent.change(screen.getByPlaceholderText(/Episode title/i), { target: { value: 'Ear infection' } });
    fireEvent.change(screen.getByLabelText('Initial temperature in Celsius'), { target: { value: '38.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log Sickness' }));

    await waitFor(() => {
      expect(mockAddSicknessEpisode).toHaveBeenCalledWith('Ear infection', undefined);
      expect(mockAddTemperature).toHaveBeenCalledWith(38.4, 'ep-new');
    });
  });
});
