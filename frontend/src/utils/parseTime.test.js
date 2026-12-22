import { describe, it, expect } from 'vitest';
import { parseTime } from './parseTime';

describe('parseTime', () => {
  it.each([['8', '08:00'], ['16', '16:00'], ['0', '00:00']])('reads %s as whole hours', (text, want) => {
    expect(parseTime(text)).toBe(want);
  });

  it.each([['803', '08:03'], ['123', '01:23']])('reads 3 digits %s as H + MM', (text, want) => {
    expect(parseTime(text)).toBe(want);
  });

  it.each([['0803', '08:03'], ['1630', '16:30'], ['2359', '23:59'], ['0000', '00:00']])('reads 4 digits %s as HH + MM', (text, want) => {
    expect(parseTime(text)).toBe(want);
  });

  it.each([['8:03', '08:03'], ['08:03', '08:03'], ['8.30', '08:30'], ['8,30', '08:30']])('reads separator form %s', (text, want) => {
    expect(parseTime(text)).toBe(want);
  });

  it.each([['8:', '08:00'], ['8,', '08:00']])('reads a trailing separator %s as whole hours', (text, want) => {
    expect(parseTime(text)).toBe(want);
  });

  it('ignores surrounding whitespace', () => {
    expect(parseTime('  0803 ')).toBe('08:03');
  });

  it.each(['', '   '])('returns empty for blank input %j', (text) => {
    expect(parseTime(text)).toBe('');
  });

  it.each([
    '8:3', // ambiguous: 08:03 or 08:30
    '24', '2400', '860', '060', '8:60', '12345',
    '8::30', '8:30:00', 'ab', '8h', '-1', '8 30', '8 : 30', '8.5',
  ])('rejects %j', (text) => {
    expect(parseTime(text)).toBeNull();
  });
});
