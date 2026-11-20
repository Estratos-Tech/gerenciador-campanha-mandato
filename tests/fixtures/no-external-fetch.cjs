// Unit tests must supply explicit mocks; no remote Firebase or integration access.
globalThis.fetch = async () => {
  throw new Error('External fetch is disabled in unit tests; provide an explicit mock.');
};
