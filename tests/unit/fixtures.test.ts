import { expect, test } from 'vitest';
import { wav } from '../fixtures';
test('synthetic WAV has consistent duration and header', () => {
  const data = wav(120, 10, 0.25);
  expect(data.toString('ascii', 0, 4)).toBe('RIFF');
  expect(data.length).toBe(480044);
});
