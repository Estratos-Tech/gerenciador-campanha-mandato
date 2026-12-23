"use client";
import { SpatialButton } from "@/design-system";

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useMandato } from '@/components/MandatoProvider';
import { getIntakeCapture, acceptIntakeCapture, type IntakeLeadershipDetails } from '@/lib/backend/political-intake';
import { generateOperationId, normalizeCallableError } from '@/lib/backend/callables';
import { IntakeLeadershipFields, intakeDetailsDraft, validateIntakeDetails, emptyIntakeDetails } from './IntakeLeadershipFields';
import { OperationsDialog, OperationFeedback, operationButton as button, operationPrimary as primary, operationError, operationMuted as muted } from './PoliticalOperationsPrimitives';

export function IntakeAcceptanceDialog({captureId, close}: {captureId: string; close: () => void}) {
  const router = useRouter(), client = useQueryClient();
  const {hasPermission, sessionRevoked} = useMandato();
  const allowed = !sessionRevoked && hasPermission('politica.liderancas.write');
  const query = useQuery({queryKey: ['intake-capture', captureId], queryFn: () => getIntakeCapture(captureId), enabled: allowed, staleTime: 0});
  const [draft, setDraft] = useState(emptyIntakeDetails);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const operation = useRef<{id: string; details?: IntakeLeadershipDetails} | null>(null);
  const running = useRef(false);
  useEffect(() => { if(query.data) setDraft(intakeDetailsDraft(query.data.details)); }, [query.data]);
  useEffect(() => { if (!allowed) close(); }, [allowed, close]);
  async function accept() {
    if (!allowed || running.current || !query.data?.serviceConsent || query.isError) return;
    if (!operation.current) {
      const checked = validateIntakeDetails(draft);
      if (checked.error) {setError(checked.error); return;}
      operation.current = {id: generateOperationId(), ...(query.data.details ? {} : {details: checked.details})};
    }
    running.current = true; setBusy(true); setError('');
    try {
      const id = await acceptIntakeCapture(captureId, operation.current.id, operation.current.details);
      await Promise.all([['intake-captures'], ['intake-links'], ['intake-link'], ['intake-metrics'], ['directory-captures'], ['leader-directory']].map(queryKey => client.invalidateQueries({queryKey})));
      close(); router.push(`/liderancas/${encodeURIComponent(id)}`);
    } catch (err) {
      const failure = normalizeCallableError(err);
      if (!failure.isUncertain) operation.current = null;
      setError(operationError(err));
    }
    finally { running.current = false; setBusy(false); }
  }
  if (!allowed) return null;
  return <OperationsDialog title="Concluir cadastro" onClose={close} busy={busy}>
    {query.isPending ? <p role="status">Carregando dados da captura…</p> : query.isError ? <div className="grid gap-2"><OperationFeedback error message={operationError(query.error)}/><SpatialButton variant="outline" type="button" className={button} onClick={() => void query.refetch()}>Tentar novamente</SpatialButton></div> : query.data && <div className="grid gap-3">
      <p className={`text-body-sm ${muted}`}>Confira os dados autodeclarados. Ao aceitar, a liderança será cadastrada no gabinete.</p>
      <div className="rounded bg-light-tertiary-container/60 p-2.5 text-label-sm text-light-on-tertiary-container dark:bg-dark-tertiary-container/60 dark:text-dark-on-tertiary-container">Origem: link {query.data.linkId?.slice(0,12) ?? 'da assessoria'} · {query.data.serviceConsent ? 'Consentimento para atendimento registrado' : 'Consentimento indisponível'}</div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-body-sm"><div className="min-w-0"><dt className={`text-label-sm ${muted}`}>Nome completo</dt><dd className="break-words font-semibold">{query.data.name}</dd></div><div className="min-w-0"><dt className={`text-label-sm ${muted}`}>Telefone</dt><dd className="break-words">{query.data.phone || 'Não informado'}</dd></div><div className="min-w-0"><dt className={`text-label-sm ${muted}`}>E-mail</dt><dd className="break-words">{query.data.email || 'Não informado'}</dd></div><div><dt className={`text-label-sm ${muted}`}>Situação inicial</dt><dd>Ativa</dd></div></dl>
      {!query.data.details && <p className={`text-body-sm ${muted}`}>Cadastro anterior: complete os campos disponíveis para a revisão.</p>}
      <IntakeLeadershipFields value={draft} onChange={setDraft} disabled={busy || !!query.data.details || !!operation.current}/>
      <OperationFeedback message={error} error/>
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-light-outline-variant bg-light-surface pt-3 dark:border-dark-outline-variant dark:bg-dark-surface"><SpatialButton variant="outline" type="button" className={button} disabled={busy} onClick={close}>Cancelar</SpatialButton><SpatialButton variant="primary" type="button" className={primary} disabled={busy || !query.data.serviceConsent} onClick={() => void accept()}>{busy ? 'Aceitando…' : operation.current ? 'Repetir aceite' : 'Aceitar cadastro'}</SpatialButton></div>
    </div>}
  </OperationsDialog>;
}
