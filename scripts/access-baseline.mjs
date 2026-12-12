/** Only unchanged, previously deployed cross-collection passes may share a grant. */
export function canShareExistingPass(previous, credential, unchanged, collection) {
	return Boolean(previous && collection && previous.passCollection &&
		collection !== previous.passCollection && !previous.collections?.has(collection) && unchanged && previous.unchanged &&
		credential.credentialVersion === previous.version && credential.password === previous.password);
}

// Explicitly reviewed shared grant; changing its membership requires reviewing
// this declaration too. No password or database credential is stored here.
export function declaredSharedPass(collection, credential) {
 const members = { 'petr-vasilev': ['metodichka'], 'golden-falcon-astana': ['retention'] };
 return credential?.id === 'hema-theory' &&
  JSON.stringify(credential.items) === JSON.stringify(members[collection]) &&
  (credential.credentialVersion ?? 1) === 1;
}
