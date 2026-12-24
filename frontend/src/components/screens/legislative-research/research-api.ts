import { callCallable } from '@/lib/backend/callables';
export function requestResearch(data: object): Promise<any> {
  return callCallable('mandatoLegislativeResearch', { version: 1, ...data });
}
