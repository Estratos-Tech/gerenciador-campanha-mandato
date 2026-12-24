"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { prepareResearchDraft, type ResearchDraftSource } from "./legislative-research/research-draft";
import { callCallable } from "@/lib/backend/callables";
import { useQueryClient } from "@tanstack/react-query";
import { useMandato } from "@/components/MandatoProvider";
import Link from "next/link";
import { SpatialPanel, SpatialBadge, SpatialButton, SpatialInput, SpatialSelect, SpatialTextarea, SpatialCheckbox, SpatialSkeleton } from "@/design-system";
import { ResearchDesignIcon } from "./legislative-research/ResearchDesignIcon";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { legislative, stages, type Draft } from "./legislative-research/legislative-client";
import { useIntentPrefetch } from "@/components/useIntentPrefetch";
import { draftDetailOptions, legislativeAccessDenied } from "./legislative-research/legislative-query-options";
import { useLegislativePage } from "./legislative-research/use-legislative-page";
import { ServerPagination } from "./legislative-research/ServerPagination";
import styles from "./legislative-research/drafts.module.css";

type SaveCommand = {
  draftId: string;
  operationId: string;
  expectedRevision: number;
  title: string;
  body: string;
  status: Draft["status"];
  researchId: string | null;
  evidenceIds: string[];
  officialReference?: { house: "camara" | "senado"; id: string; confirmed: true } | null;
};
export function CadastroProposicaoView() {
  const { user, accessContext, navigationContext, refreshSessionContext } = useMandato();
  const tenantId = accessContext?.workspace?.tenantId;
  const canRead = navigationContext?.effectivePermissionIds.includes(
    "legislativo.proposicoes.read",
  );
  const canWrite = navigationContext?.effectivePermissionIds.includes("legislativo.minutas.write");
  const params = useSearchParams();
  const researchId = params.get('pesquisa');
  const linkedHouse = params.get('house');
  const linkedId = params.get('id');
  const linkedReference: Draft['officialReference'] = (linkedHouse === 'camara' || linkedHouse === 'senado') && /^[1-9]\d{0,17}$/.test(linkedId || '')
    ? { house: linkedHouse, id: linkedId! } : null;
  const canReadResearch = Boolean(navigationContext?.effectivePermissionIds.includes('legislativo.pesquisa.read'));
  const [importing, setImporting] = useState(Boolean(researchId));
  const client = useQueryClient();
  const [blocked, setBlocked] = useState(false);
  const list = useLegislativePage<Draft>("listDrafts", {}, !blocked && Boolean(canRead), 3);
  const denyAccess = useCallback(() => {
    setBlocked(true);
    const queryKey = ["legislative", user?.uid, tenantId];
    void client.cancelQueries({ queryKey });
    client.removeQueries({ queryKey });
    void refreshSessionContext();
  }, [client, user?.uid, tenantId, refreshSessionContext]);
  useEffect(() => {
    if (!blocked && legislativeAccessDenied(list.error)) denyAccess();
  }, [list.error, blocked, denyAccess]);
  const [draft, setDraft] = useState<Draft>({
    id: "",
    title: "",
    body: "",
    status: "draft",
    revision: 0,
    updatedAt: null,
  });
  const [references, setReferences] = useState<ResearchDraftSource["rows"]>([]);
  const [referenceConfirmed, setReferenceConfirmed] = useState(false);
  const [pending, setPending] = useState<SaveCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const intent = useIntentPrefetch(!blocked && Boolean(canRead) && !busy && !importing && !pending);

  useEffect(() => {
    if (!linkedReference || researchId || !canWrite) return;
    setDraft(current => current.id || current.researchId ? current : { ...current, officialReference: linkedReference });
    setReferenceConfirmed(false);
    setNotice('Referência oficial trazida da tramitação. Selecione ou crie uma minuta, confira a fonte e confirme a associação antes de salvar.');
  }, [linkedHouse, linkedId, researchId, canWrite]);

  useEffect(() => {
    if (!researchId) { setImporting(false); return; }
    if (!canRead || !canWrite || !canReadResearch) {
      setDraft({id:'',title:'',body:'',status:'draft',revision:0,updatedAt:null});
      setError('Seu perfil não possui acesso para levar esta pesquisa à minuta.');
      setImporting(false); return;
    }
    if (!/^[\w-]{1,100}$/.test(researchId)) { setError('Referência da pesquisa inválida.'); setImporting(false); return; }
    let cancelled = false;
    setImporting(true); setError(''); setNotice('');
    setDraft({id:'',title:'',body:'',status:'draft',revision:0,updatedAt:null});
    setPending(null);
    setReferences([]);
    callCallable<{version:number;action:string;searchId:string},ResearchDraftSource>('mandatoLegislativeResearch',{version:1,action:'get',searchId:researchId}).then(source => {
      if (cancelled) return;
      const prepared = prepareResearchDraft(source,researchId);
      const cited = new Set(source.analysis?.ideas.flatMap(idea => idea.evidenceIds));
      const evidenceIds = source.rows.filter(row => cited.has(row.id)).map(row => row.id).slice(0, 30);
      setReferences(source.rows.filter(row => evidenceIds.includes(row.id)));
      setReferenceConfirmed(false);
      setDraft({id:'',title:prepared.title,body:prepared.body,status:'draft',revision:0,updatedAt:null,researchId,evidenceIds});
      setPending(null);
      setNotice('Análise e referências carregadas. Revise e salve a minuta.' + (prepared.limited ? ' Alguns trechos foram abreviados; confira a pesquisa original.' : ''));
    }).catch(cause => { if (!cancelled) setError(normalizeCallableError(cause).message); }).finally(() => { if (!cancelled) setImporting(false); });
    return () => { cancelled = true; };
  }, [researchId, user?.uid, tenantId, canRead, canWrite, canReadResearch]);

  useEffect(() => {
    if (!draft.id || !draft.researchId || !canReadResearch || !canRead) return;
    let cancelled = false;
    callCallable<{version:number;action:string;searchId:string},ResearchDraftSource>("mandatoLegislativeResearch", {version:1,action:"get",searchId:draft.researchId})
      .then(source => { if (!cancelled && source.id === draft.researchId) setReferences(source.rows.filter(row => draft.evidenceIds?.includes(row.id))); })
      .catch(() => { /* Saved evidence IDs and body remain available when the research cannot be read. */ });
    return () => { cancelled = true; };
  }, [draft.id, draft.researchId, draft.evidenceIds, canReadResearch, canRead]);

  function newDraft() {
    if (busy || importing || pending || !canWrite) return;
    setDraft({id:"",title:"",body:"",status:"draft",revision:0,updatedAt:null,officialReference:linkedReference});
    setReferences([]); setReferenceConfirmed(false); setNotice(""); setError("");
  }

  function prepareDraft(id: string, revision: number) {
    const options = draftDetailOptions(user?.uid, tenantId, id);
    intent.prepare(() => {
      const cached = client.getQueryData<Draft>(options.queryKey);
      void client.fetchQuery({ ...options, staleTime: cached && cached.revision !== revision ? 0 : options.staleTime })
        .catch(cause => { if (legislativeAccessDenied(cause)) denyAccess(); });
    });
  }

  async function load(id: string, revision: number) {
    if (blocked || busy || importing || pending || !canRead) return;
    intent.cancel();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const options = draftDetailOptions(user?.uid, tenantId, id);
      const cached = client.getQueryData<Draft>(options.queryKey);
      const loaded = await client.fetchQuery({ ...options, staleTime: cached && cached.revision !== revision ? 0 : options.staleTime });
      setDraft(linkedReference && !loaded.officialReference ? { ...loaded, officialReference: linkedReference } : loaded);
      setReferences([]);
      setReferenceConfirmed(Boolean(loaded.officialReference));
      setPending(null);
    } catch (cause) {
      if (legislativeAccessDenied(cause)) denyAccess();
      else setError(normalizeCallableError(cause).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || importing || !canWrite) return;
    if (!pending && draft.officialReference && !referenceConfirmed) {
      setError("Confirme que conferiu a referência na fonte oficial."); return;
    }
    const command = pending ?? {
      draftId: draft.id || generateOperationId(),
      operationId: generateOperationId(),
      expectedRevision: draft.revision,
      title: draft.title,
      body: draft.body,
      status: draft.status,
      researchId: draft.researchId ?? null,
      evidenceIds: draft.evidenceIds ?? [],
      officialReference: draft.officialReference
        ? { house: draft.officialReference.house, id: draft.officialReference.id, confirmed: true }
        : null,
    };
    setPending(command);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const receipt = await legislative<{ resourceId: string; revision: number; status: string }>(
        "saveDraft",
        command,
      );
      if (receipt.status !== "completed") {
        setError("Resultado ainda não confirmado. Use Confirmar gravação para conciliar a mesma operação.");
        return;
      }
      // The timestamp belongs to the server; re-read the confirmed version.
      setDraft((current) => ({ ...current, id: receipt.resourceId, revision: receipt.revision }));
      const options = draftDetailOptions(user?.uid, tenantId, receipt.resourceId);
      await client.cancelQueries({ queryKey: options.queryKey });
      await client.invalidateQueries({ queryKey: ["legislative", user?.uid, tenantId] });
      try {
        const saved = await client.fetchQuery({ ...options, staleTime: 0 });
        if (saved?.id === receipt.resourceId) setDraft(saved);
      } catch (cause) {
        if (legislativeAccessDenied(cause)) denyAccess();
        // The save receipt remains confirmed even if the subsequent read is unavailable.
      }
      setPending(null);
      setNotice("Minuta interna salva. Versão " + receipt.revision + ".");
    } catch (cause) {
      const normalized = normalizeCallableError(cause);
      if (!normalized.isUncertain) setPending(null);
      setError(
        normalized.isUncertain
          ? "Resultado ainda não confirmado. Use Confirmar gravação para conciliar a mesma operação."
          : normalized.message,
      );
    } finally {
      setBusy(false);
    }
  }
  if (!canRead) return <SpatialPanel padding="lg"><p role="alert">Acesso às minutas indisponível para este perfil.</p></SpatialPanel>;
  const locked = busy || importing || Boolean(pending);
  const reference = draft.officialReference;
  const officialUrl = reference && /^[1-9][0-9]{0,17}$/.test(reference.id)
    ? reference.house === "camara" ? `https://www.camara.leg.br/propostas-legislativas/${reference.id}` : `https://legis.senado.leg.br/dadosabertos/processo/${reference.id}`
    : null;
  return (
    <div className={styles.workspace} data-draft-design="figma-22-643">
      <header className={styles.heading}>
        <div><h1>Minutas de Proposição</h1><p>Elabore, revise e versione textos internos do gabinete com vínculo opcional a referências oficiais e pesquisas salvas.</p><SpatialBadge tone="tertiary">Documento interno do gabinete • Não protocolado na Casa</SpatialBadge></div>
        {canWrite && <SpatialButton size="sm" disabled={locked} onClick={newDraft} icon={<ResearchDesignIcon name="newDraft" />}>Nova minuta</SpatialButton>}
      </header>
      <div className={styles.grid}>
        <section className={styles.list} aria-label="Minutas do gabinete" aria-busy={list.isFetching}>
          <h2 className="sr-only">Minutas do gabinete</h2>
          {list.isPending ? <div role="status" aria-label="Carregando minutas"><SpatialSkeleton className={styles.skeleton}/><SpatialSkeleton className={styles.skeleton}/><SpatialSkeleton className={styles.skeleton}/></div>
          : list.isError ? <SpatialPanel padding="md"><p role="alert">Não foi possível carregar as minutas.</p><SpatialButton size="sm" variant="outline" onClick={() => void list.refetch()}>Tentar novamente</SpatialButton></SpatialPanel>
          : !list.data?.items.length ? <SpatialPanel padding="md"><h3>Nenhuma minuta registrada</h3><p>Use Nova minuta para preparar o primeiro texto do gabinete.</p></SpatialPanel>
          : <ul className={styles.cards}>{list.data.items.map(item => <li key={item.id}>
              <SpatialButton variant="outline" type="button" disabled={locked} onMouseEnter={() => prepareDraft(item.id, item.revision)} onMouseLeave={intent.cancel} onFocus={() => prepareDraft(item.id, item.revision)} onBlur={intent.cancel} onClick={() => void load(item.id, item.revision)} aria-pressed={draft.id === item.id} className={styles.card}>
                <span className={styles.cardMeta}><code>v{item.revision}</code><SpatialBadge tone={item.status === "review" ? "tertiary" : item.status === "ready" ? "secondary" : "neutral"}>{stages[item.status]}</SpatialBadge></span>
                <h3>{item.title}</h3>
                <span className={styles.cardDetail}>{item.officialReference ? `${item.officialReference.house === "camara" ? "Câmara" : "Senado"} · ID ${item.officialReference.id}` : "Sem referência oficial associada"}{item.evidenceIds?.length ? ` • ${item.evidenceIds.length} referências da pesquisa` : ""}</span>
              </SpatialButton>
            </li>)}</ul>}
          <ServerPagination page={list.page} hasMore={Boolean(list.data?.nextAfterId)} busy={list.isFetching} previous={list.previous} next={list.next} label="Páginas de minutas" />
        </section>
        <SpatialPanel className={styles.editor} aria-label="Editor da minuta">
          <form onSubmit={event => { event.preventDefault(); void save(); }}>
            <header className={styles.editorHeader}>
              <div><SpatialBadge tone="primary"><code>Versão {draft.revision}</code></SpatialBadge><h2>{draft.id ? "Etapa interna editável" : "Nova minuta"}</h2></div>
              {draft.updatedAt ? <time dateTime={draft.updatedAt}>Última gravação: {new Date(draft.updatedAt).toLocaleString("pt-BR")}</time> : <span>{draft.id ? "Horário da gravação indisponível" : "Ainda não gravada"}</span>}
            </header>
            <fieldset disabled={locked || !canWrite} className={styles.fields}>
              <label className={styles.titleField}><span>Título da minuta <span aria-hidden="true">*</span></span><SpatialInput aria-label="Título" required maxLength={200} value={draft.title} onChange={event => setDraft({...draft,title:event.target.value})}/></label>
              <label><span>Etapa interna</span><SpatialSelect value={draft.status} onChange={event => setDraft({...draft,status:event.target.value as Draft["status"]})}>{Object.entries(stages).map(([value,title]) => <option key={value} value={value}>{title}</option>)}</SpatialSelect></label>
              <section className={styles.reference} aria-label="Referência oficial associada">
                <div className={styles.referenceHeader}><h3>Referência oficial associada (opcional)</h3>{officialUrl && <a href={officialUrl} target="_blank" rel="noreferrer">Conferir na fonte oficial</a>}</div>
                <SpatialCheckbox label="Registrar referência da apresentação oficial" checked={Boolean(reference)} onChange={event => {setDraft({...draft,officialReference:event.target.checked ? {house:"camara",id:""} : null});setReferenceConfirmed(false);}}/>
                {reference && <div className={styles.referenceFields}>
                  <label><span>Casa legislativa</span><SpatialSelect value={reference.house} onChange={event => {setDraft({...draft,officialReference:{...reference,house:event.target.value as "camara"|"senado"}});setReferenceConfirmed(false);}}><option value="camara">Câmara</option><option value="senado">Senado</option></SpatialSelect></label>
                  <label><span>ID oficial da proposição</span><SpatialInput mono required pattern="[1-9][0-9]{0,17}" value={reference.id} onChange={event => {setDraft({...draft,officialReference:{...reference,id:event.target.value}});setReferenceConfirmed(false);}}/></label>
                  <SpatialCheckbox required checked={referenceConfirmed} onChange={event => setReferenceConfirmed(event.target.checked)} label="Conferi a referência oficial que corresponde a esta minuta."/>
                  <p>A associação é uma declaração da equipe e deve ser conferida na fonte oficial.</p>
                </div>}
              </section>
              {(draft.researchId || references.length > 0) && <section className={styles.research} aria-label="Referências conservadas da Pesquisa Legislativa">
                <h3>Referências conservadas da Pesquisa Legislativa</h3>
                {references.length ? <ul>{references.map(row => <li key={row.id}>{row.title} — {row.source}</li>)}</ul> : <p>{draft.evidenceIds?.length || 0} referências vinculadas à pesquisa de origem. O texto da minuta conserva as referências importadas.</p>}
                {canReadResearch && <Link href={"/pesquisa-legislativa"}>Abrir Pesquisa Legislativa</Link>}
              </section>}
              <label className={styles.bodyField} htmlFor="legislative-draft-body"><span id="legislative-draft-body-label">Texto da minuta</span><SpatialTextarea id="legislative-draft-body" aria-labelledby="legislative-draft-body-label" required maxLength={50000} value={draft.body} onChange={event => setDraft({...draft,body:event.target.value})}/></label>
            </fieldset>
            <p className={styles.help}>A etapa Pronta indica revisão interna. A apresentação à Casa legislativa é realizada pela equipe.</p>
            {importing && <p role="status">Carregando análise e referências da pesquisa…</p>}
            {busy && !pending && <p role="status">Carregando minuta…</p>}
            {error && <p role="alert" className={styles.error}>{error}</p>}
            {notice && <p role="status" className={styles.notice}>{notice}</p>}
            <div className={styles.actions}>
              {canWrite && <><SpatialButton size="sm" variant="ghost" disabled={locked} onClick={newDraft}>Nova minuta</SpatialButton><SpatialButton size="sm" type="submit" disabled={busy || importing}>{busy ? "Salvando…" : pending ? "Confirmar gravação" : "Salvar minuta"}</SpatialButton></>}
            </div>
          </form>
        </SpatialPanel>
      </div>
      <footer className={styles.footer}><span>Minutas internas do gabinete</span><span>Gravação versionada • Referências oficiais opcionais</span></footer>
    </div>
  );
}
