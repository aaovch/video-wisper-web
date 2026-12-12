import { expect, it } from 'vitest';
import { documentFingerprints } from './compare-search-builds.mjs';

it('ignores internal MiniSearch numbering but detects changed snippets and missing documents', () => {
 const a = { reportSlug: 'a', kind: 'transcript', text: 'full source window' };
 const b = { reportSlug: 'b', kind: 'chapter', text: 'another report' };
 const before = documentFingerprints({ storedFields: { 0: a, 1: b } });
 expect(documentFingerprints({ storedFields: { 50: b, 25: a } })).toEqual(before);
 const changed = documentFingerprints({ storedFields: { 0: { ...a, text: 'full' }, 1: b } });
 expect(changed.a).not.toBe(before.a); expect(changed.b).toBe(before.b);
 expect(documentFingerprints({ storedFields: { 1: b } }).a).toBeUndefined();
});
