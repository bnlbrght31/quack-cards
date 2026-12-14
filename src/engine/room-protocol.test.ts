import { describe, expect, it } from 'vitest';
import { normalizeRoomCode, showRoomCode, ROOM_CODE_PATTERN, ROOM_WORDS } from './room-protocol';

describe('room codes', () => {
  it('reads what a kid types: spaces, capitals, dashes', () => {
    expect(normalizeRoomCode(' Duck 42 ')).toBe('duck42');
    expect(normalizeRoomCode('DUCK-42')).toBe('duck42');
    expect(normalizeRoomCode('duck42')).toBe('duck42');
  });

  it('rejects anything that is not a word and two digits', () => {
    expect(normalizeRoomCode('duck4')).toBeNull();
    expect(normalizeRoomCode('42duck')).toBeNull();
    expect(normalizeRoomCode('')).toBeNull();
    expect(normalizeRoomCode('du42')).toBeNull();
  });

  it('shows a code the way you would say it', () => {
    expect(showRoomCode('duck42')).toBe('DUCK 42');
  });

  it('every room word makes a valid code', () => {
    expect(ROOM_WORDS.length).toBeGreaterThanOrEqual(30);
    for (const w of ROOM_WORDS) expect(ROOM_CODE_PATTERN.test(`${w}07`)).toBe(true);
  });
});
