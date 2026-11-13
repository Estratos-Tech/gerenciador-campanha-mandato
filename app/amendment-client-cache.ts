/** Cache de sessão da tela; nunca persiste evidências ou dados pessoais no navegador. */
export class AmendmentClientCache {
  private generation = 0;
  private entries = new Map<string, unknown>();

  get version() { return this.generation; }
  read<T>(kind: 'details'|'document'|'payload', key: string): T | undefined {
    return this.entries.get(`${kind}:${key}`) as T | undefined;
  }
  write<T>(kind: 'details'|'document'|'payload', key: string, value: T, version: number) {
    if (version === this.generation) this.entries.set(`${kind}:${key}`, value);
  }
  clear() { this.generation++; this.entries.clear(); }
}

export const amendmentCacheKey = (tenantId: string, year: number, amendment: string, suffix = '') =>
  JSON.stringify([tenantId, year, amendment, suffix]);
