import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { ensureAppCheck } from './firebase-app-check';
import type { TeamSourceV2 } from './mandato-navigation-v2';

export const firebaseTeamSourceV2: TeamSourceV2 = {
  async request(input) {
    ensureAppCheck();
    const response = await httpsCallable<typeof input, unknown>(functions, 'mandatoTeam')(input);
    return response.data;
  },
};
