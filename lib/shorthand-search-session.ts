export type SearchContext = {
  tenantId: string;
  identity: string;
  window: { from: string; to: string };
};
type StateTicket = { lifetime: number; sequence: number };
type SearchTicket = { lifetime: number; generation: number; key: string };
export function contextKey(context: SearchContext): string {
  return JSON.stringify([context.tenantId, context.identity, context.window.from, context.window.to]);
}
function validContext(value: unknown): value is SearchContext {
  const c = value as SearchContext | undefined;
  return !!c && typeof c.tenantId === "string" && typeof c.identity === "string" &&
    !!c.window && typeof c.window.from === "string" && typeof c.window.to === "string";
}

// State sequencing is deliberately independent of search generations. A changed
// context cancels searches, not the sync operation publishing that context.
export class ShorthandSearchSession {
  private alive = false;
  private lifetime = 0;
  private sequence = 0;
  private generation = 0;
  private key: string | null = null;
  private ready = false;
  private operation: StateTicket | null = null;
  private search: SearchTicket | null = null;
  private refreshQueued = false;

  activate() { this.alive = true; ++this.lifetime; }
  dispose() {
    this.alive = false;
    ++this.lifetime;
    ++this.sequence;
    this.operation = null;
    this.refreshQueued = false;
    this.ready = false;
    this.key = null;
    this.invalidateSearch();
  }
  canSearch() { return this.alive && this.ready; }
  invalidateSearch() { ++this.generation; this.search = null; }
  beginSearch(): SearchTicket | null {
    if (!this.canSearch() || this.search || !this.key) return null;
    const ticket = { lifetime: this.lifetime, generation: ++this.generation, key: this.key };
    this.search = ticket;
    return ticket;
  }
  currentSearch(ticket: SearchTicket) {
    return this.alive && this.search === ticket && ticket.lifetime === this.lifetime &&
      ticket.generation === this.generation && ticket.key === this.key && this.ready;
  }
  matches(ticket: SearchTicket, context: unknown) {
    return this.currentSearch(ticket) && validContext(context) && contextKey(context) === ticket.key;
  }
  finishSearch(ticket: SearchTicket) {
    if (!this.currentSearch(ticket)) return false;
    this.search = null;
    return true;
  }
  requireRefresh() {
    this.ready = false;
    ++this.sequence; // Reject any state request already in flight before the mismatch.
    this.invalidateSearch();
    this.refreshQueued = true;
  }
  beginState(): StateTicket | null {
    if (!this.alive) return null;
    if (this.operation) { this.refreshQueued = true; return null; }
    this.refreshQueued = false;
    const ticket = { lifetime: this.lifetime, sequence: ++this.sequence };
    this.operation = ticket;
    return ticket;
  }
  currentState(ticket: StateTicket) {
    return this.alive && this.operation === ticket && ticket.lifetime === this.lifetime &&
      ticket.sequence === this.sequence;
  }
  acceptState(ticket: StateTicket, context: SearchContext): { changed: boolean } | null {
    if (!this.currentState(ticket)) return null;
    const key = contextKey(context);
    const changed = key !== this.key;
    if (changed) this.invalidateSearch();
    this.key = key;
    this.ready = true;
    return { changed };
  }
  finishState(ticket: StateTicket): { refresh: boolean } | null {
    // Superseded operations still own their lock, but old lifetimes never do.
    if (!this.alive || this.operation !== ticket || ticket.lifetime !== this.lifetime) return null;
    this.operation = null;
    const refresh = this.refreshQueued;
    this.refreshQueued = false;
    return { refresh };
  }
}

export function isInvalidSearchCursor(error: unknown): boolean {
  return (error as { details?: { reason?: unknown } } | null)?.details?.reason ===
    "shorthand-search-cursor-invalid";
}
