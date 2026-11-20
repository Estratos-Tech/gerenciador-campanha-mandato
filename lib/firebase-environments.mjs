// Public, versioned environment registry shared by frontend and Functions.
import registry from '../functions/src/firebase-environments.json' with { type: 'json' };
export const firebaseEnvironments = Object.freeze(Object.fromEntries(
  Object.entries(registry).map(([name, value]) => [name, Object.freeze({
    ...value,
    hostingSites: Object.freeze(value.hostingSites),
    contractRosterExternalOrigins: Object.freeze(value.contractRosterExternalOrigins),
  })]),
));
