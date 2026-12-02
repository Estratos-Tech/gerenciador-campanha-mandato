import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '@/lib/firebase';

/** Production uses the authenticated Callable; the explicit development preview stays on loopback. */
export async function requestResearch(data: object): Promise<any> {
  if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_RESEARCH === 'true') {
    if (!auth.currentUser) throw Error('Entre no sistema para pesquisar.');
    const token = await auth.currentUser.getIdToken();
    const response = await fetch('/__preview/research', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(data), cache: 'no-store',
    });
    const value = await response.json();
    if (!response.ok) throw Error(value && typeof value === 'object' && 'error' in value && typeof value.error === 'string'
      ? value.error : 'Não foi possível consultar o backend local.');
    return value;
  }
  return (await httpsCallable(functions, 'createPerson', { timeout: 180000 })(data)).data;
}
