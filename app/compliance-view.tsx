'use client';

import { useState, type FormEvent } from 'react';
import { httpsCallable } from 'firebase/functions';
import { LoaderCircle, SearchCheck, ShieldCheck } from 'lucide-react';
import { functions } from '@/lib/firebase';
import { strategyErrorMessage } from '@/lib/strategy-error-message.mjs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type CheckStatus = 'regular' | 'not_regular' | 'pending' | 'not_applicable' | 'unavailable' | 'not_configured' | 'invalid' | 'not_found';
type ComplianceCheck = { area: string; status: CheckStatus; source: string; checkedAt: string; updatedAt?: string; pending?: string; observation: string };
type ComplianceResult = {
  cnpj: string;
  entity?: { legalName?: string; tradeName?: string; registrationStatus?: string } | null;
  classification?: { label: string; notes?: string[] } | null;
  beneficiaryPending?: string;
  checks: ComplianceCheck[];
  disclaimer?: string;
  saved?: boolean;
};

const statusLabels: Record<CheckStatus, string> = {
  regular: 'Regular', not_regular: 'Não regular', pending: 'Pendente',
  not_applicable: 'Não aplicável', unavailable: 'Fonte indisponível',
  not_configured: 'Integração não configurada', invalid: 'CNPJ inválido', not_found: 'Não encontrado',
};
const statusStyles: Record<CheckStatus, string> = {
  regular: 'border-primary/30 bg-primary/10 text-primary',
  not_regular: 'border-destructive/30 bg-destructive/10 text-destructive',
  pending: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200',
  not_applicable: 'border-border bg-muted text-muted-foreground',
  unavailable: 'border-border bg-muted text-muted-foreground',
  not_configured: 'border-border bg-muted text-muted-foreground',
  invalid: 'border-destructive/30 bg-destructive/10 text-destructive',
  not_found: 'border-border bg-muted text-muted-foreground',
};

function consultationDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'não informada' : date.toLocaleString('pt-BR');
}

export function ComplianceView() {
  const [cnpj, setCnpj] = useState('');
  const [result, setResult] = useState<ComplianceResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cnpj.trim() || loading) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const response = await httpsCallable<{ action: 'compliance'; cnpj: string }, ComplianceResult>(functions, 'createPerson')({ action: 'compliance', cnpj: cnpj.trim() });
      setResult(response.data);
    } catch (cause) {
      setError(strategyErrorMessage(cause, 'Não foi possível consultar a conformidade deste CNPJ. Tente novamente.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-6" aria-label="Conformidade por CNPJ">
      <header>
        <p className="eyebrow">Fontes oficiais e pendências</p>
        <h1 className="mt-2 text-3xl font-black">Conformidade por CNPJ</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Consulte cada área separadamente. Cadastro, regularidade e habilitação específica são estados diferentes; não existe habilitação universal.</p>
      </header>

      <form onSubmit={submit} className="mandate-surface rounded-2xl border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1 text-sm font-semibold" htmlFor="compliance-cnpj">
            CNPJ
            <Input id="compliance-cnpj" className="mt-2" value={cnpj} onChange={(event) => { setCnpj(event.target.value); setResult(null); setError(''); }} placeholder="00.000.000/0000-00" inputMode="numeric" maxLength={18} disabled={loading} />
          </label>
          <Button type="submit" size="lg" disabled={loading || !cnpj.trim()}>
            {loading ? <LoaderCircle className="size-4 animate-spin" /> : <SearchCheck className="size-4" />}
            {loading ? 'Consultando…' : 'Consultar CNPJ'}
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">A consulta registra as evidências disponíveis para este CNPJ. Uma fonte indisponível não indica irregularidade.</p>
        {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      </form>

      {loading && <p role="status" className="mandate-surface flex items-center gap-2 rounded-xl border bg-card p-4 text-sm"><LoaderCircle className="size-4 animate-spin" /> Consultando fontes e preparando a matriz…</p>}

      {result && (
        <div className="space-y-5">
          <article className="mandate-surface rounded-2xl border bg-card p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 space-y-2">
                <h2 className="break-words text-lg font-black">{result.entity?.legalName || result.entity?.tradeName || result.classification?.label || 'Identificação indisponível'}</h2>
                <p className="text-sm text-muted-foreground">CNPJ {result.cnpj} · {result.entity?.registrationStatus || 'situação cadastral não informada'}</p>
                {result.classification?.label && <p className="text-sm">{result.classification.label}</p>}
                {result.beneficiaryPending && <p className="mandate-source-warning rounded-xl border p-3 text-sm">Pendência: {result.beneficiaryPending}</p>}
                {result.classification?.notes?.map((note) => <p className="text-sm" key={note}>{note}</p>)}
                {result.saved && <p className="text-xs text-muted-foreground">Consulta e evidências registradas no histórico.</p>}
              </div>
            </div>
          </article>

          <section aria-label="Verificações por área">
            <h2 className="mb-3 text-lg font-black">Verificações por área</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {result.checks.map((check) => (
                <article className="mandate-surface min-w-0 rounded-2xl border bg-card p-5" key={check.area}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-black">{check.area}</h3>
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${statusStyles[check.status] || statusStyles.unavailable}`}>{statusLabels[check.status] || check.status}</span>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed">{check.observation}</p>
                  {check.pending && <p className="mandate-source-warning mt-3 rounded-xl border p-3 text-sm">Pendência: {check.pending}</p>}
                  <div className="mt-4 space-y-1 border-t pt-3 text-xs text-muted-foreground">
                    <p className="break-words">Fonte: {check.source}</p>
                    <p>Consultada em: {consultationDate(check.checkedAt)}</p>
                    {check.updatedAt && <p>Atualização da fonte: {check.updatedAt}</p>}
                  </div>
                </article>
              ))}
            </div>
          </section>
          {result.disclaimer && <p className="text-sm text-muted-foreground">{result.disclaimer}</p>}
        </div>
      )}
    </section>
  );
}
