import type { ContractSource } from './mandato-workbench';
import { queryEventCommunications, type EventCommunicationQuery } from './mandato-event-communications-client';

/** Keeps the original political workspace's C08 contract on the protected Callable transport. */
export function createStitchC08Source(onDenied: () => void,
  query: EventCommunicationQuery = queryEventCommunications): ContractSource {
  return { async request(service, input) {
    if (!['events', 'media', 'notices', 'surveys', 'feedback'].includes(service))
      throw Object.assign(new Error('Serviço indisponível nesta finalidade.'), { code: 'functions/invalid-argument' });
    try { return await query(service as 'events' | 'media' | 'notices' | 'surveys' | 'feedback', input); }
    catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
      if (code.includes('permission-denied') || code.includes('unauthenticated')) onDenied();
      throw error;
    }
  } };
}
