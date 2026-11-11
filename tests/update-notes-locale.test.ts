import { expect, it } from 'vitest';
import '../src/ui/UpdateDialog';
import { UPDATE_NOTES } from '../src/ui/updates';
import { translateFor } from '../src/i18n/runtime';

it('keeps the explicitly Korean-only archive out of message-pattern translation', () => {
  expect(UPDATE_NOTES.length).toBeGreaterThan(8);
  for (const note of UPDATE_NOTES) for (const locale of ['en', 'ja'] as const) {
    expect(translateFor(locale, note.text)).toBe(note.text);
  }
});
