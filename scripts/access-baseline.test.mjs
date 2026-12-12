import test from 'node:test';
import assert from 'node:assert/strict';
import { canShareExistingPass, declaredSharedPass } from './access-baseline.mjs';

test('the shared grant declaration cannot expand membership', () => {
 const pass = { id: 'hema-theory', items: ['metodichka'] };
 assert.equal(declaredSharedPass('petr-vasilev', pass), true);
 assert.equal(declaredSharedPass('new-collection', pass), false);
 assert.equal(declaredSharedPass('petr-vasilev', { ...pass, items: ['metodichka', 'retention'] }), false);
 assert.equal(declaredSharedPass('petr-vasilev', { ...pass, credentialVersion: 2 }), false);
 assert.equal(declaredSharedPass('petr-vasilev', { ...pass, id: 'other' }), false);
});

test('preserves the same deployed grant across collections without broadening it', () => {
	const existing = { passCollection: 'a', unchanged: true, version: 1, password: undefined };
	const grant = { credentialVersion: 1 };
	assert.equal(canShareExistingPass(existing, grant, true, 'b'), true);
	for (const [previous, credential, unchanged, collection] of [
		[existing, grant, false, 'b'],
		[{ ...existing, unchanged: false }, grant, true, 'b'],
		[existing, grant, true, 'a'],
		[{ ...existing, collections: new Set(['a', 'b']) }, grant, true, 'b'],
		[existing, grant, true, null],
		[{ ...existing, passCollection: null }, grant, true, 'b'],
		[existing, { credentialVersion: 2 }, true, 'b'],
		[existing, { ...grant, password: 'different' }, true, 'b'],
		[undefined, grant, true, 'b']
	]) assert.equal(canShareExistingPass(previous, credential, unchanged, collection), false);
});
