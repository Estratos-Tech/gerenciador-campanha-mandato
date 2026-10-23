import type { QueryConstraint } from 'firebase/firestore';
import { query, where, type CollectionReference } from 'firebase/firestore';
import { ULISSIS_TENANT_ID, type UserProfile } from './campaign-types';

export const TENANT_COLLECTIONS = [
  'sources',
  'people',
  'groups',
  'engagements',
  'events',
  'communityNotes',
  'campaignExpenses',
  'fuelEntries',
  'campaignVehicles',
  'financeContractors',
  'financeDuplicateReviews',
  'financeSettings',
  'music_event_candidates',
  'music_venues',
  'music_monitor_runs',
  'music_monitor_errors',
  'music_source_posts',
  'sunday_mass_schedules',
  'sunday_mobilizations',
  'weekday_mass_schedules',
  'weekday_mass_runs',
  'sunday_mass_runs',
  'assistant_notifications',
  'communication_campaigns',
] as const;

export function tenantIdFor(profile?: UserProfile | null) {
  return profile?.tenantId || ULISSIS_TENANT_ID;
}

export function tenantQuery<T>(
  ref: CollectionReference<T>,
  tenantId: string,
  ...constraints: QueryConstraint[]
) {
  return query(ref, where('tenantId', '==', tenantId), ...constraints);
}

export function withTenant<T extends Record<string, unknown>>(tenantId: string, data: T) {
  return { ...data, tenantId };
}
