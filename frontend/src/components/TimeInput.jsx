import { useState, useRef, useLayoutEffect } from 'react';
import { parseTime } from '../utils/parseTime';
import './TimeInput.css';

/**
 * A 24-hour time typed in one go: "0830", "830", "8:30" or "8,30".
 * The typed text stays as typed while editing and becomes "HH:MM" on blur.
 * On desktop, ArrowUp / ArrowDown step the hour or minute under the caret.
 *
 * Props:
 *   id       – id for the <input>; the parent labels it with <label htmlFor>
 *   value    – "HH:MM" or "". It may also be unparsed text when the user left
 *              an invalid entry, so parents validate with /^\d{2}:\d{2}$/.
 *   onChange – called on every edit with "HH:MM", "" or the raw invalid text
 *   required – passed to the <input>
 */
export default function TimeInput({ id, value, onChange, required }) {
  const [text, setText] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  const inputRef = useRef(null);
  const pendingCaret = useRef(null);
  const pointerType = useRef(null);

  // Take a new value from the parent unless it is only the echo of what was
  // typed ("8" echoes back as "08:00", invalid text echoes back as itself).
  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== text && value !== parseTime(text)) {
      setText(value);
      setInvalid(false);
    }
  }

  useLayoutEffect(() => {
    if (pendingCaret.current !== null) {
      inputRef.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });

  const handleChange = (e) => {
    const raw = e.target.value;
    const parsed = parseTime(raw);
    setText(raw);
    if (parsed !== null) setInvalid(false);
    onChange(parsed ?? raw);
  };

  const handleBlur = () => {
    pointerType.current = null;
    const parsed = parseTime(text);
    if (parsed === null) {
      setInvalid(true);
    } else if (parsed !== '') {
      setText(parsed);
      onChange(parsed);
    }
  };

  // A tap selects the whole time so typing replaces it. Select on the next
  // frame: iOS clears a selection made during focus. A mouse click keeps its
  // caret (to fix one digit or use the arrows); Tab already selects all.
  const handleFocus = (e) => {
    if (pointerType.current === 'mouse') return;
    const el = e.target;
    requestAnimationFrame(() => {
      if (document.activeElement === el) el.setSelectionRange(0, el.value.length);
    });
  };

  const handleKeyDown = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const parsed = parseTime(text);
    if (parsed === null) return;
    e.preventDefault();

    const trimmed = text.trim();
    const caret = Math.max(0, e.target.selectionStart - (text.length - text.trimStart().length));
    const sepAt = trimmed.search(/[:.,]/);
    const hourDigits = sepAt >= 0 ? sepAt : trimmed.length <= 2 ? trimmed.length : trimmed.length - 2;
    const inHours = caret <= hourDigits;

    const step = e.key === 'ArrowUp' ? 1 : -1;
    let [h, m] = (parsed || '00:00').split(':').map(Number);
    if (inHours) h = (h + step + 24) % 24;
    else m = (m + step + 60) % 60;
    const next = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    pendingCaret.current = inHours ? 1 : 4;
    setText(next);
    setInvalid(false);
    onChange(next);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder="0830"
      className="time-input-field"
      value={text}
      onChange={handleChange}
      onBlur={handleBlur}
      onFocus={handleFocus}
      onPointerDown={(e) => { pointerType.current = e.pointerType; }}
      onKeyDown={handleKeyDown}
      aria-invalid={invalid || undefined}
      required={required}
    />
  );
}
