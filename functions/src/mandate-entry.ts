// Selective publication entrypoint: reuse the handler without loading unrelated
// banking/messaging secret parameters, schedules or event handlers from index.ts.
import { getApps, initializeApp } from 'firebase-admin/app';

if (!getApps().length) initializeApp();

export { mandatePublicData } from './mandate-public';
