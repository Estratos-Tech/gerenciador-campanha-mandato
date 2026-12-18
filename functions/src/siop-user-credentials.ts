import type { Firestore } from 'firebase-admin/firestore';
import { amendmentConfigurationAad, configurationEncryptionKey, openProtectedConfiguration } from './integration-credentials';
import { isCursorDocumentId } from './mandato-page-cursor';

export interface SiopUserCredentials {
  siopCpf?: string;
  siopPassword?: string;
  siopToken?: string;
}

export function siopUserCredentialRef(db: Firestore, tenantId: string, uid: string) {
  if (!isCursorDocumentId(tenantId) || !isCursorDocumentId(uid)) throw new Error('Escopo SIOP inválido.');
  return db.doc(`mandatoGovernance/${tenantId}/siopCredentials/${uid}`);
}

export function siopUserCredentialAad(tenantId: string, uid: string) {
  return `${amendmentConfigurationAad(tenantId)}:siop-user:${uid}`;
}

/** Only a server-authorized caller may pass the session UID. Never fall back to tenant credentials. */
export async function readSiopUserCredentials(db: Firestore, tenantId: string, uid: string): Promise<SiopUserCredentials> {
  const snapshot = await siopUserCredentialRef(db, tenantId, uid).get();
  const encrypted = snapshot.get('encrypted');
  if (encrypted === undefined) return {};
  return openProtectedConfiguration<SiopUserCredentials>(encrypted, configurationEncryptionKey(), siopUserCredentialAad(tenantId, uid));
}
