import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WeekView from './WeekView';

vi.mock('../api/client', () => ({
  getEntries: vi.fn().mockResolvedValue([]),
  getOffDays: vi.fn().mockResolvedValue([]),
  createEntry: vi.fn().mockResolvedValue({}),
  updateEntry: vi.fn().mockResolvedValue({}),
  deleteEntry: vi.fn().mockResolvedValue({}),
  addOffDay: vi.fn().mockResolvedValue({}),
  removeOffDay: vi.fn().mockResolvedValue({}),
}));

describe('WeekView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders 7 day cards', async () => {
    render(<WeekView />);
    const dayNames = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
    for (const name of dayNames) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it('renders weekly total summary', () => {
    render(<WeekView />);
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
    expect(screen.getByText('this week')).toBeInTheDocument();
  });

  it('renders week navigation', () => {
    render(<WeekView />);
    expect(screen.getByText(/WEEK \d+/)).toBeInTheDocument();
    expect(screen.getByText('TODAY')).toBeInTheDocument();
    expect(screen.getByText('◂ PREV')).toBeInTheDocument();
    expect(screen.getByText('NEXT ▸')).toBeInTheDocument();
  });

  it('shows entries with notes inline', async () => {
    const { getEntries } = await import('../api/client');
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    getEntries.mockResolvedValueOnce([
      { id: '1', date: dateStr, clock_in: '08:00', clock_out: '12:00', hours: 4, note: 'Morning work session' },
    ]);

    render(<WeekView />);

    const noteEl = await screen.findByText('Morning work session');
    expect(noteEl).toBeInTheDocument();
    expect(noteEl).toBeVisible();
  });

  it('shows punch panel for current week', () => {
    render(<WeekView />);
    expect(screen.getByText('NOT PUNCHED IN')).toBeInTheDocument();
    expect(screen.getByText('PUNCH IN')).toBeInTheDocument();
  });

  it('shows empty state prompts', async () => {
    render(<WeekView />);
    const emptyPrompts = await screen.findAllByText('tap to add entry');
    expect(emptyPrompts.length).toBeGreaterThan(0);
  });

  it('prefills a new entry clock-in with the previous completed entry clock-out on that day', async () => {
    const { getEntries } = await import('../api/client');
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    getEntries.mockResolvedValueOnce([
      { id: '1', date: dateStr, clock_in: '08:00', clock_out: '13:00', hours: 5, note: '' },
    ]);

    const user = userEvent.setup();
    render(<WeekView />);

    const dayNum = await screen.findByText(String(today.getDate()));
    await user.click(dayNum);

    expect(await screen.findByText('ADD ENTRY')).toBeInTheDocument();
    const clockInLabel = screen.getByText('CLOCK IN').closest('.entry-form-label');
    expect(within(clockInLabel).getByRole('spinbutton', { name: /hours/i })).toHaveValue('13');
    expect(within(clockInLabel).getByRole('spinbutton', { name: /minutes/i })).toHaveValue('00');
  });

  it('defaults a new entry clock-in to 08:00 when the day has no completed entries', async () => {
    const user = userEvent.setup();
    render(<WeekView />);

    const today = new Date();
    const dayNum = await screen.findByText(String(today.getDate()));
    await user.click(dayNum);

    expect(await screen.findByText('ADD ENTRY')).toBeInTheDocument();
    const clockInLabel = screen.getByText('CLOCK IN').closest('.entry-form-label');
    expect(within(clockInLabel).getByRole('spinbutton', { name: /hours/i })).toHaveValue('08');
    expect(within(clockInLabel).getByRole('spinbutton', { name: /minutes/i })).toHaveValue('00');
  });
});
