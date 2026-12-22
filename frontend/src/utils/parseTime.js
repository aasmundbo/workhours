/**
 * Parse a time typed in one go into "HH:MM" (24 h).
 *
 *   "8", "16"        → hours only        → "08:00", "16:00"
 *   "803", "123"     → H + MM            → "08:03", "01:23"
 *   "0803", "1630"   → HH + MM           → "08:03", "16:30"
 *   "8:03", "8.30", "8,30", "8:"  → separator form (":", "." or ",")
 *
 * A single minute digit after a separator ("8:3") is rejected: it could
 * mean 08:03 or 08:30.
 *
 * @param {string} text
 * @returns {string|null} "HH:MM", "" for blank input, or null if invalid
 */
export function parseTime(text) {
  const s = text.trim();
  if (s === '') return '';

  let hours;
  let minutes;
  const sep = /^(\d{1,2})[:.,](\d{2})?$/.exec(s);
  if (sep) {
    hours = sep[1];
    minutes = sep[2] ?? '0';
  } else if (/^\d{1,4}$/.test(s)) {
    hours = s.length <= 2 ? s : s.slice(0, -2);
    minutes = s.length <= 2 ? '0' : s.slice(-2);
  } else {
    return null;
  }

  const h = Number(hours);
  const m = Number(minutes);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
