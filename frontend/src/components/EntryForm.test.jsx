import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EntryForm from './EntryForm';

const clockIn = () => screen.getByRole('textbox', { name: 'CLOCK IN' });
const clockOut = () => screen.getByRole('textbox', { name: 'CLOCK OUT (OPTIONAL)' });
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function renderForm() {
  const onSave = vi.fn();
  render(<EntryForm date="2026-12-22" onSave={onSave} onCancel={() => {}} />);
  return onSave;
}

// A finger tap on a prefilled field: focus, let select-all run, then type.
async function typeInto(user, el, text) {
  await user.pointer({ keys: '[TouchA]', target: el });
  await nextFrame();
  await user.keyboard(text);
}

describe('EntryForm time fields', () => {
  afterEach(() => vi.useRealTimers());

  it('saves 803 + Enter as 08:03', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await typeInto(user, clockIn(), '803{Enter}');
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ clock_in: '08:03', clock_out: null }));
  });

  it('saves 8,30 typed and then SAVE clicked', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await typeInto(user, clockIn(), '8,30');
    await user.click(screen.getByRole('button', { name: 'SAVE' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ clock_in: '08:30' }));
  });

  it('refuses text that is not a time', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await typeInto(user, clockIn(), '80{Enter}');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Clock in: "80" is not a time. Try 0830 or 8:30.');
  });

  it('refuses an invalid clock-out', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await typeInto(user, clockOut(), '8:3{Enter}');
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Clock out: "8:3" is not a time. Try 1630 or 16:30.');
  });

  it('asks for a clock-in time when it is empty', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await user.clear(clockIn());
    await user.click(screen.getByRole('button', { name: 'SAVE' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a clock-in time.');
  });

  it('refuses a clock-out before the clock-in', async () => {
    const user = userEvent.setup();
    renderForm();
    await typeInto(user, clockIn(), '0900');
    await typeInto(user, clockOut(), '0800');
    await user.click(screen.getByRole('button', { name: 'SAVE' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Clock out must be after clock in.');
  });

  it('fills the clock-out with the current time on NOW', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 22, 7, 5));
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getAllByRole('button', { name: 'NOW' })[1]);
    expect(clockOut()).toHaveValue('07:05');
  });
});
