"use client";
import { useEffect, useMemo, useState } from 'react';
import { BRAZIL_STATES } from '@/lib/tse-results';
import { getLegislativeMonitorInterests, saveLegislativeMonitorInterests } from '@/lib/mandate-bulletin-client';
import { MandateBulletinReconciliation } from './mandate-bulletin-reconciliation';

const allUfs = BRAZIL_STATES.map(([code]) => code.toUpperCase());
const inputClass = 'min-h-11 rounded-xl border bg-white px-3 text-foreground';
const buttonClass = 'min-h-10 rounded-full border px-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50';
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');

export function MandateInterests() {
  const [expressions, setExpressions] = useState<string[]>([]);
  const [stateUfs, setStateUfs] = useState<string[]>(allUfs);
  const [entry, setEntry] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const selected = useMemo(() => new Set(stateUfs), [stateUfs]);

  useEffect(() => {
    let active = true;
    getLegislativeMonitorInterests().then((result) => {
      if (!active) return;
      setExpressions(Array.isArray(result.expressions) ? result.expressions : []);
      const configured = Array.isArray(result.stateUfs) ? result.stateUfs.map((uf) => uf.toUpperCase()) : [];
      setStateUfs(result.interestRevision ? configured : allUfs);
    }).catch((cause: any) => {
      if (active) { setLoadFailed(true); setError(cause?.message || 'Não foi possível carregar os interesses deste gabinete.'); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function addExpression(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = entry.trim().replace(/\s+/g, ' ');
    if (!value || value.length > 100) return;
    if (!expressions.some((item) => fold(item) === fold(value))) setExpressions((items) => [...items, value]);
    setEntry(''); setSaved(false); setError('');
  }

  function toggleUf(code: string) {
    setStateUfs((values) => values.includes(code)
      ? values.length === 1 ? values : values.filter((value) => value !== code)
      : [...values, code].sort());
    setSaved(false); setError('');
  }

  async function save() {
    setSaving(true); setError(''); setSaved(false);
    try {
      const result = await saveLegislativeMonitorInterests({ expressions, stateUfs: [...stateUfs].sort() });
      setExpressions(result.expressions);
      setStateUfs(result.stateUfs.map((uf) => uf.toUpperCase()));
      setSaved(true);
    } catch (cause: any) {
      setError(cause?.message || 'Não foi possível salvar os interesses.');
    } finally { setSaving(false); }
  }

  return <section aria-labelledby="mandate-interests-title" className="space-y-5">
    <header>
      <h1 id="mandate-interests-title" className="text-2xl font-black">Termos de acompanhamento</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">A busca textual considera ementas, inteiro teor e conteúdo dos atos. Proposições novas, movimentações e publicações entram quando qualquer expressão corresponder.</p>
    </header>

    <div className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold">Interesses do gabinete</h2>
        <p className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">Correspondência textual · qualquer termo (OU)</p>
      </div>
      <form onSubmit={addExpression} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="mandate-interest-entry" className="sr-only">Nova palavra ou expressão</label>
        <input id="mandate-interest-entry" className={`${inputClass} min-w-0 flex-1`} value={entry}
          onChange={(event) => setEntry(event.target.value)} maxLength={100} placeholder="Ex.: saúde mental" disabled={loading || saving || loadFailed} />
        <button type="submit" className={`${buttonClass} bg-primary text-primary-foreground`} disabled={loading || saving || loadFailed || expressions.length >= 50 || !entry.trim()}>
          Adicionar termo
        </button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">Até 50 expressões, com até 100 caracteres cada. Caixa e acentos não alteram a correspondência. SUS é buscado como palavra inteira.</p>
      <ul aria-label="Expressões cadastradas" className="mt-4 flex min-h-10 flex-wrap gap-2">
        {!expressions.length && <li className="text-sm text-muted-foreground">Nenhum termo cadastrado.</li>}
        {expressions.map((expression) => <li key={fold(expression)} className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm">
          <span>{expression}</span>
          <button type="button" disabled={saving || loadFailed} className="rounded-full px-1 font-bold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
            aria-label={`Remover ${expression}`} onClick={() => { setExpressions((items) => items.filter((item) => fold(item) !== fold(expression))); setSaved(false); }}>
            ×
          </button>
        </li>)}
      </ul>
    </div>

    <div className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Casas legislativas</h2>
        <p className="mt-1 text-sm text-muted-foreground">Selecione uma ou mais UFs. Câmara, Senado, comissões e DOU fazem parte do recorte nacional.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${buttonClass} bg-background`} disabled={loading || saving || loadFailed || stateUfs.length === 0}
            onClick={() => { setStateUfs([]); setSaved(false); }}>
            Limpar seleção
          </button>
          <button type="button" className={`${buttonClass} bg-background`} disabled={loading || saving || loadFailed || stateUfs.length === allUfs.length}
            onClick={() => { setStateUfs(allUfs); setSaved(false); }}>
            Selecionar as 27 UFs
          </button>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
        {BRAZIL_STATES.map(([code, name]) => {
          const uf = code.toUpperCase();
          return <label key={uf} className="flex min-h-9 items-center gap-2 rounded-lg px-2 hover:bg-muted/60">
            <input type="checkbox" checked={selected.has(uf)} disabled={loading || saving || loadFailed || (stateUfs.length === 1 && selected.has(uf))}
              onChange={() => toggleUf(uf)} className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
            <span className="text-sm"><strong className="mr-1.5">{uf}</strong>{name}</span>
          </label>;
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{stateUfs.length ? <>{stateUfs.length} de 27 UFs selecionadas · a coleta ocorre a cada hora.</> : 'Selecione ao menos uma UF para salvar.'}</p>
    </div>

    <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div aria-live="polite" className="text-sm">
        {loading && <span role="status">Carregando interesses…</span>}
        {saved && <span className="text-emerald-700">Interesses salvos para a coleta horária. Boletins previstos às 07h e às 16h, horário de São Paulo.</span>}
        {error && <span role="alert" className="text-destructive">{error}</span>}
      </div>
      <button type="button" className={`${buttonClass} bg-primary text-primary-foreground`} disabled={loading || saving || loadFailed || stateUfs.length === 0}
        onClick={save}>{saving ? 'Salvando…' : 'Salvar interesses'}</button>
    </div>
    <MandateBulletinReconciliation />
  </section>;
}
