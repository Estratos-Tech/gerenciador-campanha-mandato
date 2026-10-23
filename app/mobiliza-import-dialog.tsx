'use client';

import { useMemo, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { FileUp, LoaderCircle, Upload, UsersRound } from 'lucide-react';
import { functions } from '@/lib/firebase';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type MobilizaRecord = {
  nome?: string;
  email?: string;
  whatsapp?: string;
  status?: string;
  tags?: string;
  indicadoPor?: string;
  linkPublico?: string;
};

function normalize(value = '') {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function MobilizaImportDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [records, setRecords] = useState<MobilizaRecord[]>([]);
  const [fileName, setFileName] = useState('');
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  const [paidResult, setPaidResult] = useState<any>(null);
  const [biaRosterResult, setBiaRosterResult] = useState<any>(null);
  const [ulissisPaidResult, setUlissisPaidResult] = useState<any>(null);
  const [rosterResult, setRosterResult] = useState<any>(null);
  const preview = useMemo(() => {
    const leadership = records.filter((record) => {
      const marker = normalize(`${record.status ?? ''} ${record.tags ?? ''}`);
      return marker.includes('lideranca');
    }).length;
    const ignored = records.filter((record) => {
      const marker = normalize(`${record.status ?? ''} ${record.tags ?? ''}`);
      return marker.includes('staff') || marker.includes('candidato');
    }).length;
    const supporters = records.filter((record) => {
      const marker = normalize(`${record.status ?? ''} ${record.tags ?? ''}`);
      return !marker.includes('lideranca') && !marker.includes('staff') && !marker.includes('candidato');
    }).length;
    return { leadership, supporters, ignored, review: records.length - leadership - supporters - ignored };
  }, [records]);

  function loadPayload(content: string, sourceName: string) {
    setError('');
    setResult(null);
    try {
      const parsed = JSON.parse(content);
      const next = Array.isArray(parsed) ? parsed : parsed.registros;
      if (!Array.isArray(next)) throw new Error('O arquivo não contém uma lista de registros.');
      setRecords(next.slice(0, 500));
      setFileName(sourceName);
    } catch (cause) {
      setRecords([]);
      setFileName('');
      setError(cause instanceof Error ? cause.message : 'Arquivo inválido.');
    }
  }
  async function readFile(file?: File) {
    if (!file) return;
    loadPayload(await file.text(), file.name);
  }

  async function importRecords(apply = false) {
    setBusy(true);
    setError('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: apply ? 'applyMobilizaAudit' : 'auditMobiliza',
        records,
      });
      setResult(response.data);
    } catch (cause: any) {
      setError(cause?.message?.replace('FirebaseError: ', '') || 'Não foi possível importar.');
    } finally {
      setBusy(false);
    }
  }

  async function syncPaidContracts() {
    setBusy(true);
    setError('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: 'syncPaidContractMatches',
      });
      setPaidResult(response.data);
    } catch (cause: any) {
      setError(cause?.message?.replace('FirebaseError: ', '') || 'Não foi possível cruzar o relatório.');
    } finally {
      setBusy(false);
    }
  }

  async function auditRoster(apply = false) {
    setBusy(true);
    setError('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: apply ? 'applyRosterImport' : 'auditRosterImport',
      });
      setRosterResult(response.data);
    } catch (cause: any) {
      setError(cause?.message?.replace('FirebaseError: ', '') || 'Não foi possível auditar a planilha e os contratos.');
    } finally {
      setBusy(false);
    }
  }

  async function auditBiaRoster(apply = false) {
    setBusy(true);
    setError('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: apply ? 'applyBiaPaidRoster' : 'auditBiaPaidRoster',
      });
      setBiaRosterResult(response.data);
    } catch (cause: any) {
      setError(cause?.message?.replace('FirebaseError: ', '') || 'Não foi possível auditar a pasta PESSOAL - BIA.');
    } finally {
      setBusy(false);
    }
  }

  async function auditUlissisPaidFixes(apply = false) {
    setBusy(true);
    setError('');
    try {
      const response: any = await httpsCallable(functions, 'createPerson')({
        action: apply ? 'applyUlissisPaidRosterFixes' : 'auditUlissisPaidRosterFixes',
      });
      setUlissisPaidResult(response.data);
    } catch (cause: any) {
      setError(cause?.message?.replace('FirebaseError: ', '') || 'Não foi possível concluir as pendências da pasta PESSOAL - ULISSIS LIMA.');
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    setRecords([]);
    setFileName('');
    setPasted('');
    setError('');
    setResult(null);
    setPaidResult(null);
    setBiaRosterResult(null);
    setUlissisPaidResult(null);
    setRosterResult(null);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar base do Mobiliza</DialogTitle>
          <DialogDescription>
            O sistema separa lideranças, apoiadores e registros administrativos antes de gravar.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="grid gap-4">
            <div className={`rounded-2xl border p-5 ${result.mode === 'applied' ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-blue-500/30 bg-blue-500/10'}`}>
              <h3 className={`font-black ${result.mode === 'applied' ? 'text-emerald-700' : 'text-blue-700'}`}>
                {result.mode === 'applied' ? 'Auditoria aplicada' : 'Auditoria concluída — nenhuma alteração ainda'}
              </h3>
              <p className="mt-2 text-sm">
                {result.supportersCreated} novos contatos, {result.supportersMatched} correspondências por telefone e {result.relationshipsUpdated} vínculos para corrigir.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {result.relationshipsAlreadyCorrect} vínculos já estavam corretos; {result.unresolvedRelationships} ficaram sem alteração automática.
              </p>
              {result.conflicts?.length > 0 && (
                <details className="mt-3 rounded-xl border bg-background/70 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold">Ver {result.conflicts.length} caso(s) para conferência</summary>
                  <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto text-muted-foreground">
                    {result.conflicts.map((item: any, index: number) => (
                      <li key={`${item.phone}-${index}`}><b className="text-foreground">{item.name}</b>: {item.reason}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close}>Fechar</Button>
              {result.mode === 'audit' && (
                <Button disabled={busy} onClick={() => importRecords(true)}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}
                  Aplicar somente vínculos seguros
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : (
          <>
            <label className="grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed p-8 text-center hover:bg-muted/30">
              <FileUp className="size-9 text-primary" />
              <b className="mt-3">Selecionar exportação do Mobiliza</b>
              <span className="mt-1 text-xs text-muted-foreground">Arquivo JSON gerado pelo extrator</span>
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(event) => readFile(event.target.files?.[0])} />
            </label>
            <div className="grid gap-2">
              <textarea
                aria-label="Dados exportados do Mobiliza"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                rows={4}
                placeholder="Ou cole aqui o conteúdo JSON exportado"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!pasted.trim()}
                onClick={() => loadPayload(pasted, 'Dados colados do Mobiliza')}
              >
                <Upload />
                Ler dados colados
              </Button>
            </div>
            {fileName && <p className="text-sm font-semibold">Arquivo: {fileName}</p>}
            {records.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border p-3"><p className="text-2xl font-black">{preview.supporters}</p><p className="text-xs text-muted-foreground">Apoiadores</p></div>
                <div className="rounded-xl border p-3"><p className="text-2xl font-black">{preview.leadership}</p><p className="text-xs text-muted-foreground">Lideranças</p></div>
                <div className="rounded-xl border p-3"><p className="text-2xl font-black">{preview.review}</p><p className="text-xs text-muted-foreground">Para revisão</p></div>
                <div className="rounded-xl border p-3"><p className="text-2xl font-black">{preview.ignored}</p><p className="text-xs text-muted-foreground">Administrativos</p></div>
              </div>
            )}
            <div className="flex items-start gap-3 rounded-xl bg-muted/35 p-4 text-sm">
              <UsersRound className="mt-0.5 size-5 shrink-0 text-primary" />
              <p>Lideranças viram raízes da árvore. Apoiadores mantêm o nome de quem os indicou. Telefones já existentes não são duplicados.</p>
            </div>
            <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <b>Cruzar contratos pagos</b>
                  <p className="mt-1 text-xs text-muted-foreground">Compara nome e telefone com o relatório de 07/09 e completa a paróquia e o endereço quando houver correspondência segura.</p>
                </div>
                <Button type="button" variant="outline" disabled={busy} onClick={syncPaidContracts}>Atualizar pagos</Button>
              </div>
              {paidResult && <p className="mt-3 text-sm font-semibold text-emerald-600">{paidResult.matched.length} correspondência(s) atualizada(s) como Pago.</p>}
            </div>
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <b>PESSOAL - BIA</b>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Audita os 42 CPFs e mantém os quatro coordenadores também como apoiadores pagos.
                  </p>
                </div>
                <Button type="button" variant="outline" disabled={busy} onClick={() => auditBiaRoster(false)}>
                  Auditar pasta BIA
                </Button>
              </div>
              {biaRosterResult && (
                <div className="mt-4 rounded-xl border bg-background/70 p-3 text-sm">
                  <p className="font-semibold">
                    {biaRosterResult.peopleCreated} novos apoiadores, {biaRosterResult.peopleUpdated} atualizações e {biaRosterResult.leadersCreated} novas lideranças.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {biaRosterResult.safeMatches} correspondências seguras; {biaRosterResult.conflicts.length} registro(s) ficaram para conferência.
                  </p>
                  {biaRosterResult.mode === 'audit' ? (
                    <Button className="mt-3" disabled={busy} onClick={() => auditBiaRoster(true)}>
                      Aplicar registros seguros da BIA
                    </Button>
                  ) : (
                    <p className="mt-2 font-semibold text-emerald-600">Importação da pasta BIA concluída.</p>
                  )}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <b>Pendências PESSOAL - ULISSIS LIMA</b>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Corrige os cinco contratos assinados que tinham nome ou telefone compartilhado e garante os coordenadores também como apoiadores pagos.
                  </p>
                </div>
                <Button type="button" variant="outline" disabled={busy} onClick={() => auditUlissisPaidFixes(false)}>
                  Auditar pendências Ulissis
                </Button>
              </div>
              {ulissisPaidResult && (
                <div className="mt-4 rounded-xl border bg-background/70 p-3 text-sm">
                  <p className="font-semibold">
                    {ulissisPaidResult.peopleCreated} novos apoiadores e {ulissisPaidResult.peopleUpdated} atualizações.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ulissisPaidResult.safeMatches} correspondências seguras; {ulissisPaidResult.conflicts.length} registro(s) para conferência.
                  </p>
                  {ulissisPaidResult.mode === 'audit' ? (
                    <Button className="mt-3" disabled={busy} onClick={() => auditUlissisPaidFixes(true)}>
                      Aplicar pendências seguras do Ulissis
                    </Button>
                  ) : (
                    <p className="mt-2 font-semibold text-emerald-600">Pendências da pasta Ulissis concluídas.</p>
                  )}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <b>Planilha + contratos concluídos</b>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Audita nomes e telefones antes de incluir. Trinca entra como Pago, Ulissis Lima como Voluntário e cadastros antigos sem comprovação ficam A confirmar.
                  </p>
                </div>
                <Button type="button" variant="outline" disabled={busy} onClick={() => auditRoster(false)}>
                  Auditar base
                </Button>
              </div>
              {rosterResult && (
                <div className="mt-4 rounded-xl border bg-background/70 p-3 text-sm">
                  <p className="font-semibold">
                    {rosterResult.peopleCreated} novos apoiadores, {rosterResult.peopleUpdated} atualizações e {rosterResult.leadersCreated} novas lideranças.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {rosterResult.safeMatches} correspondências seguras; {rosterResult.conflicts.length + rosterResult.reviewFromWorkbook} registros ficaram para conferência.
                  </p>
                  {rosterResult.duplicatesMerged > 0 && (
                    <p className="mt-1 text-xs font-semibold text-emerald-600">
                      {rosterResult.duplicatesMerged} duplicidade(s) de telefone antigo serão unificadas.
                    </p>
                  )}
                  {rosterResult.conflicts.length > 0 && (
                    <details className="mt-3 rounded-lg border p-2 text-xs">
                      <summary className="cursor-pointer font-semibold">Ver conflitos encontrados</summary>
                      <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-muted-foreground">
                        {rosterResult.conflicts.map((item: any, index: number) => (
                          <li key={`${item.name}-${index}`}>
                            <b className="text-foreground">{item.name}</b>: {item.reason}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {rosterResult.mode === 'audit' ? (
                    <Button className="mt-3" disabled={busy} onClick={() => auditRoster(true)}>
                      Aplicar somente os registros seguros
                    </Button>
                  ) : (
                    <p className="mt-2 font-semibold text-emerald-600">Importação auditada concluída.</p>
                  )}
                </div>
              )}
            </div>
            {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
            <DialogFooter>
              <Button variant="outline" onClick={close}>Cancelar</Button>
              <Button disabled={!records.length || busy} onClick={() => importRecords(false)}>
                {busy ? <LoaderCircle className="animate-spin" /> : <Upload />}
                Auditar sem alterar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
