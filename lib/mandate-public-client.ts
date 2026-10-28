import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
export type MandatePublicQuery = (
  data: Record<string, unknown>,
) => Promise<{ data: any }>;
export const queryMandatePublic: MandatePublicQuery = async (data) =>
  httpsCallable(functions, 'mandatePublicData', { timeout: 115000 })(data);
