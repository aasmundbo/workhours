import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TimeInput from './TimeInput';

function Harness({ initial = '' }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="t">Clock in</label>
      <TimeInput id="t" value={value} onChange={setValue} />
      <output data-testid="state">{value}</output>
      <button type="button" onClick={() => setValue('12:00')}>NOW</button>
    </>
  );
}

const field = () => screen.getByRole('textbox', { name: 'Clock in' });
const state = () => screen.getByTestId('state').textContent;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

// A finger tap: focus, then let the select-all on focus run before typing.
async function focusField(user) {
  await user.pointer({ keys: '[TouchA]', target: field() });
  await nextFrame();
}

async function caretAt(user, pos) {
  await focusField(user);
  field().setSelectionRange(pos, pos);
}

describe('TimeInput', () => {
  it('shows the value as HH:MM', () => {
    render(<Harness initial="14:30" />);
    expect(field()).toHaveValue('14:30');
  });

  it('shows an empty field for no value', () => {
    render(<Harness />);
    expect(field()).toHaveValue('');
  });

  it.each(['08:03', '0803', '803'])('accepts %s as 08:03', async (typed) => {
    const user = userEvent.setup();
    render(<Harness initial="10:00" />);
    await focusField(user);
    await user.keyboard(typed);
    expect(state()).toBe('08:03');
  });

  it('keeps the typed text while the parent echoes the parsed value', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('803');
    expect(field()).toHaveValue('803');
    expect(state()).toBe('08:03');
  });

  it('formats to HH:MM on blur', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('803');
    await user.tab();
    expect(field()).toHaveValue('08:03');
  });

  it('passes invalid text up and marks it invalid on blur', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('80');
    expect(state()).toBe('80');
    expect(field()).not.toHaveAttribute('aria-invalid');
    await user.tab();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveValue('80');
  });

  it('clears the invalid mark once the text is valid again', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('80');
    await user.tab();
    await user.clear(field());
    await user.keyboard('8');
    expect(field()).not.toHaveAttribute('aria-invalid');
    expect(state()).toBe('08:00');
  });

  it('emits empty when cleared', async () => {
    const user = userEvent.setup();
    render(<Harness initial="09:30" />);
    await user.clear(field());
    expect(state()).toBe('');
  });

  it('takes an external change after blur (desktop click on NOW)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('80');
    await user.click(screen.getByRole('button', { name: 'NOW' }));
    expect(field()).toHaveValue('12:00');
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it('takes an external change while still focused (iOS tap on NOW)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('8');
    fireEvent.click(screen.getByRole('button', { name: 'NOW' }));
    expect(field()).toHaveValue('12:00');
  });

  it('steps the hours with the caret in the hours', async () => {
    const user = userEvent.setup();
    render(<Harness initial="08:30" />);
    await caretAt(user, 1);
    await user.keyboard('{ArrowUp}');
    expect(state()).toBe('09:30');
    expect(field().selectionStart).toBe(1);
  });

  it('steps the minutes with the caret in the minutes', async () => {
    const user = userEvent.setup();
    render(<Harness initial="08:30" />);
    await caretAt(user, 4);
    await user.keyboard('{ArrowUp}');
    expect(state()).toBe('08:31');
    expect(field().selectionStart).toBe(4);
  });

  it('steps unformatted text by where the caret is', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('803{ArrowUp}');
    expect(state()).toBe('08:04');
    expect(field()).toHaveValue('08:04');

    await user.clear(field());
    await user.keyboard('803');
    field().setSelectionRange(0, 0);
    await user.keyboard('{ArrowUp}');
    expect(state()).toBe('09:03');
  });

  it('wraps hours from 23 to 00', async () => {
    const user = userEvent.setup();
    render(<Harness initial="23:00" />);
    await caretAt(user, 1);
    await user.keyboard('{ArrowUp}');
    expect(state()).toBe('00:00');
  });

  it('wraps minutes from 00 to 59 without changing the hour', async () => {
    const user = userEvent.setup();
    render(<Harness initial="08:00" />);
    await caretAt(user, 4);
    await user.keyboard('{ArrowDown}');
    expect(state()).toBe('08:59');
  });

  it('ignores arrow keys on invalid text', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await focusField(user);
    await user.keyboard('80{ArrowUp}');
    expect(state()).toBe('80');
  });

  it('keeps the caret where a mouse click put it', async () => {
    const user = userEvent.setup();
    render(<Harness initial="08:30" />);
    await user.pointer({ keys: '[MouseLeft]', target: field(), offset: 4 });
    await nextFrame();
    expect(field().selectionStart).toBe(4);
    await user.keyboard('{ArrowUp}');
    expect(state()).toBe('08:31');
  });

  it('selects the whole time on focus, after the tap settles', async () => {
    const user = userEvent.setup();
    render(<Harness initial="09:30" />);
    const spy = vi.spyOn(field(), 'setSelectionRange');
    await user.pointer({ keys: '[TouchA]', target: field() });
    await nextFrame();
    expect(spy).toHaveBeenCalledWith(0, 5);
  });
});
