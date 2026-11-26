import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { getInterestsRequest, saveInterestsRequest, listBulletinIssuesRequest, reconcileBulletinRequest } from './mandate-bulletin-contract.js';

export type LegislativeMonitorInterests = {
  enabled: boolean;
  expressions: string[];
  stateUfs: string[];
  matchMode: 'any';
  interestRevision: string;
};

const manageMonitor = httpsCallable(functions, 'manageLegislativeMonitor');

export type BulletinDeliveryIssue = { deliveryId: string; title: string; recipientName: string; status: string };
export type BulletinReconciliation = {
  deliveryId: string; decision: 'sent' | 'retryable'; evidence: string; providerMessageId?: string;
};

export async function getBulletinDeliveryIssues(cursor?: string): Promise<{ items: BulletinDeliveryIssue[]; nextCursor?: string | null }> {
  return (await manageMonitor(listBulletinIssuesRequest(cursor))).data as { items: BulletinDeliveryIssue[]; nextCursor?: string | null };
}

export async function reconcileBulletinDelivery(input: BulletinReconciliation): Promise<void> {
  await manageMonitor(reconcileBulletinRequest(input));
}

export async function getLegislativeMonitorInterests(): Promise<LegislativeMonitorInterests> {
  return (await manageMonitor(getInterestsRequest())).data as LegislativeMonitorInterests;
}

export async function saveLegislativeMonitorInterests(input: { expressions: string[]; stateUfs: string[] }): Promise<LegislativeMonitorInterests> {
  return (await manageMonitor(saveInterestsRequest(input))).data as LegislativeMonitorInterests;
}
