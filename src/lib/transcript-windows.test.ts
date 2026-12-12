import { expect, it } from 'vitest';
import { transcriptWindows } from './transcript-windows.js';

it('preserves complete phrase evidence across adjacent ASR segments', () => {
 const first = 'а'.repeat(410), last = ' существенная фраза в конце.';
 expect(transcriptWindows([{ start: 1, text: first }, { start: 2, text: last }]))
  .toEqual([{ start: 1, text: first + ' ' + last.trim() }]);
});

it('bounds windows by time and size, ignores blanks and retains segment starts', () => {
 const a = 'а'.repeat(500), b = 'б'.repeat(500);
 expect(transcriptWindows([{ start: 1, text: a }, { start: 2, text: ' ' }, { start: 3, text: b }, { start: 49, text: 'Конец.' }]))
  .toEqual([{ start: 1, text: a }, { start: 3, text: b }, { start: 49, text: 'Конец.' }]);
});
