export type AssistanceKind = 'whatToDo' | 'queryLimits';
export type AssistanceResult = {
  amendment: string;
  kind: AssistanceKind;
  status: 'ready' | 'missing' | 'generating' | 'obsolete';
  assistance: null | {
    text: string; generatedAt: string; sourceUpdatedAt: string; disclaimer: string;
    evidenceIds: string[]; evidence: {evidenceId: string; source: string; id: string}[];
  };
  retryAfterMs?: number;
};
export type AssistanceRequest = {
  tenantId: string; action: 'amendments'; amendmentsAction: 'assistanceGet' | 'assistanceGenerate';
  year: number; amendment: string; kind: AssistanceKind; clientRequestId: string;
};
export type AssistanceState = {
  status: 'loading' | 'error' | AssistanceResult['status'];
  assistance: AssistanceResult['assistance']; error?: string; retryAt: number;
};
export const initialAssistanceState: AssistanceState = {status: 'loading', assistance: null, retryAt: 0};

/** One mounted scope/kind. No browser snapshot, storage or automatic generation. */
export class AmendmentAssistanceRequest {
  private revision = 0;
  private active = true;
  private pending = false;
  state: AssistanceState = initialAssistanceState;
  constructor(
    private scope: {tenantId: string; year: number; amendment: string; kind: AssistanceKind},
    private invoke: (request: AssistanceRequest) => Promise<AssistanceResult>,
    private publish: (state: AssistanceState) => void,
    private now = Date.now,
  ) {}
  dispose() { this.active = false; this.revision++; }
  async run(generate = false) {
    if (!this.active || this.pending || this.now() < this.state.retryAt) return;
    const revision = ++this.revision;
    this.pending = true;
    this.update({status: 'loading', assistance: null, retryAt: 0});
    try {
      const result = await this.invoke({
        tenantId: this.scope.tenantId, year: this.scope.year, amendment: this.scope.amendment,
        kind: this.scope.kind, action: 'amendments',
        amendmentsAction: generate ? 'assistanceGenerate' : 'assistanceGet', clientRequestId: crypto.randomUUID(),
      });
      if (!this.active || revision !== this.revision) return;
      if (result.amendment !== this.scope.amendment || result.kind !== this.scope.kind ||
          !['ready', 'missing', 'generating', 'obsolete'].includes(result.status) ||
          (result.status === 'ready' && !result.assistance)) throw new Error('Resposta de assistência incompatível. Consulte novamente.');
      const delay = result.status === 'generating' ? (Number.isFinite(result.retryAfterMs) ? Math.max(1000, result.retryAfterMs!) : 5000) : 0;
      this.update({status: result.status, assistance: result.status === 'ready' ? result.assistance : null, retryAt: delay ? this.now() + delay : 0});
    } catch (error) {
      if (this.active && revision === this.revision) this.update({status: 'error', assistance: null, retryAt: 0, error: error instanceof Error ? error.message : 'Não foi possível consultar a assistência IA.'});
    } finally { if (this.active && revision === this.revision) this.pending = false; }
  }
  private update(state: AssistanceState) { this.state = state; this.publish(state); }
}
