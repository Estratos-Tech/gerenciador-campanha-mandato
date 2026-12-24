"use client";
import {
  SpatialButton,
  SpatialEmptyState,
  SpatialSegmented,
  SpatialSkeleton,
} from "@/design-system";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Headset, Landmark, Moon, Sun, QrCode } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { IntakeLeadershipFields, emptyIntakeDetails, validateIntakeDetails } from './IntakeLeadershipFields';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Badge,
  GlassPanel,
  PageHeader,
} from "@/components/ui/SpatialPrimitives";
import { SpatialSelectField } from "@/components/ui/FormControls";
import {
  BackendCallableError,
  generateOperationId,
} from "@/lib/backend/callables";
import {
  getIntakeForm,
  getIntakeLink,
  listIntakeLinks,
  issueIntakeLink,
  listIntakeCaptures,
  listAdvisorMetrics,
  classifyIntakeCapture,
  manageIntake,
  revokeIntakeLink,
  submitIntake,
  type ConsentPolicy,
  type IntakeLink,
  type IntakeSubmission,
  type IntakeCategory,
} from "@/lib/backend/political-intake";
import {
  displayDate,
  operationButton as button,
  operationControl as control,
  operationError,
  operationMuted as muted,
  operationPrimary as primary,
  OperationFeedback,
} from "./PoliticalOperationsPrimitives";

export function AdvisorIntakeView() {
  const { hasPermission } = useMandato();
  if (
    !hasPermission("politica.liderancas.read") &&
    !hasPermission("politica.liderancas.write")
  )
    return (
      <GlassPanel className="p-gutter-lg">
        <h1 className="font-headline text-headline-md">
          Sem autorização para cartão privado
        </h1>
      </GlassPanel>
    );
  return <AdvisorIntakeContent />;
}
function AdvisorIntakeContent() {
  const { hasPermission, markSessionRevoked } = useMandato();
  const router = useRouter();
  const canWrite = hasPermission("politica.liderancas.write"),
    canRead = hasPermission("politica.liderancas.read"),
    client = useQueryClient();
  const [cursors, setCursors] = useState<(string | null)[]>([null]),
    cursor = cursors.at(-1)!;
  const [linkCursors, setLinkCursors] = useState<(string | null)[]>([null]),
    [selectedLinkId, setSelectedLinkId] = useState("");
  const [captureCategory, setCaptureCategory] = useState<"all" | IntakeCategory | "unclassified">("all");
  const captures = useQuery({
    queryKey: ["intake-captures", selectedLinkId, captureCategory, cursor],
    queryFn: () => listIntakeCaptures(cursor, captureCategory === 'all' ? undefined : captureCategory, selectedLinkId),
    staleTime: 15_000,
    enabled: canRead && !!selectedLinkId,
  });
  const [classifying, setClassifying] = useState("");
  const visibleCaptures = captures.data?.items ?? [];
  async function classifyCapture(id: string, category: IntakeCategory) {
    if (!canWrite || classifying) return;
    setClassifying(id);
    try {
      await classifyIntakeCapture(generateOperationId(), id, category);
      await Promise.all([client.invalidateQueries({queryKey:['intake-captures']}), client.invalidateQueries({queryKey:['directory-captures']})]);
    } catch (e) {
      setError(operationError(e));
    } finally {
      setClassifying("");
    }
  }
  const links = useQuery({
    queryKey: ["intake-links", linkCursors.at(-1), canWrite],
    queryFn: () => listIntakeLinks(linkCursors.at(-1)!, !canWrite),
    enabled: canWrite || canRead,
    staleTime: 15_000,
  });
  function selectLink(id: string) { setSelectedLinkId(id); setCursors([null]); setCaptureCategory('all'); }
  const recovery = useQuery({
    queryKey: ["intake-link", selectedLinkId],
    queryFn: () => getIntakeLink(selectedLinkId),
    enabled: canWrite && !!selectedLinkId,
    staleTime: 0,
  });
  const link = canWrite && !recovery.isError ? (recovery.data ?? null) : null;
  const selectedSummary = links.data?.items.find(item => item.linkId === selectedLinkId) ?? link;
  const [validity, setValidity] = useState("24"),
    [confirmed, setConfirmed] = useState(false),
    [qr, setQr] = useState(""),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(""),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const [pending, setPending] = useState<
    | { kind: "issue"; id: string; expiresAt: string }
    | { kind: "revoke"; id: string; linkId: string }
    | null
  >(null);
  const working = useRef(false),
    input = useRef<HTMLInputElement>(null);
  const expired = !!link && Date.parse(link.expiresAt) <= now,
    active = link?.state === "active" && !expired;
  const url =
    link?.token && !link.tokenUnavailable && typeof window !== "undefined"
      ? `${window.location.origin}/captacao/${encodeURIComponent(link.token)}`
      : "";
  useEffect(() => {
    if (!selectedLinkId && links.data?.items.length) {
      const first =
        links.data.items.find(
          (item) =>
            item.state === "active" && Date.parse(item.expiresAt) > Date.now(),
        ) ?? links.data.items[0];
      selectLink(first.linkId);
    }
  }, [selectedLinkId, links.data]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let mounted = true;
    setQr("");
    if (url && active && confirmed)
      import("qrcode")
        .then((q) =>
          q.toDataURL(url, {
            width: 192,
            margin: 4,
            errorCorrectionLevel: "M",
          }),
        )
        .then((data) => {
          if (mounted) setQr(data);
        })
        .catch(() => {
          if (mounted)
            setError(
              "Não foi possível gerar o QR. O link continua disponível para cópia.",
            );
        });
    return () => {
      mounted = false;
    };
  }, [url, active, confirmed]);
  useEffect(() => {
    if (
      [captures.error, links.error, recovery.error].some(
        (e) =>
          e instanceof BackendCallableError &&
          ["permission-denied", "unauthenticated"].includes(e.code),
      )
    )
      markSessionRevoked();
  }, [captures.error, links.error, recovery.error, markSessionRevoked]);
  async function run(kind: "issue" | "revoke") {
    if (
      !canWrite ||
      working.current ||
      (!pending && kind === "revoke" && link?.state !== "active")
    )
      return;
    working.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    const operation =
      pending ??
      (kind === "issue"
        ? {
            kind,
            id: generateOperationId(),
            expiresAt: new Date(
              Date.now() + Number(validity) * 3600000 - 1000,
            ).toISOString(),
          }
        : { kind, id: generateOperationId(), linkId: link!.linkId });
    setPending(operation);
    try {
      if (operation.kind === "issue") {
        const issued = await issueIntakeLink(operation.id, operation.expiresAt);
        client.setQueryData(["intake-link", issued.linkId], issued);
        selectLink(issued.linkId);
        setConfirmed(false);
        setFeedback("Link emitido. Confirme a exibição para liberar o QR.");
      } else {
        await revokeIntakeLink(operation.id, operation.linkId);
        client.setQueryData<IntakeLink>(
          ["intake-link", operation.linkId],
          (old) => (old ? { ...old, state: "revoked", token: "" } : old),
        );
        setConfirmed(false);
        setQr("");
        setFeedback("Link revogado. Novas capturas foram bloqueadas.");
      }
      setPending(null);
      void client.invalidateQueries({ queryKey: ["intake-links"] });
    } catch (e) {
      if (
        e instanceof BackendCallableError &&
        ["permission-denied", "unauthenticated"].includes(e.code)
      )
        markSessionRevoked();
      setError(operationError(e));
      if (!(e instanceof BackendCallableError && e.isUncertain))
        setPending(null);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Link copiado para a área de transferência.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setFeedback(
        "A cópia automática foi bloqueada. Selecione o link e copie manualmente.",
      );
    }
  }
  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Cartão Privado do Assessor & Capturas"
        description="Emita links temporários com validade controlada e acompanhe capturas não verificadas."
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
        {canWrite && (
          <GlassPanel className="lg:col-span-5 p-gutter-md flex flex-col gap-gutter-md">
            <div className="flex justify-between gap-3">
              <div>
                <p className={"text-label-sm uppercase " + muted}>
                  Cartão Privado • Assessoria
                </p>
                <h2 className="font-headline text-title-md">
                  Links de Captação & QR
                </h2>
              </div>
              <Badge tone={active ? "secondary" : "neutral"}>
                {link
                  ? expired
                    ? "Expirado"
                    : active
                      ? "Ativo"
                      : "Revogado"
                  : "Aguardando seleção"}
              </Badge>
            </div>
            <div className="p-3 rounded-md bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 atomic-border flex flex-col gap-3">
              <SpatialSelectField
                label="Validade do link emitido"
                value={validity}
                disabled={!canWrite || busy || !!pending}
                options={[
                  { value: "24", label: "24 horas" },
                  { value: "168", label: "7 dias" },
                ]}
                onChange={setValidity}
              />
              <SpatialButton variant="primary"
                className={primary}
                disabled={!canWrite || busy || !!pending}
                onClick={() => void run("issue")}
              >
                {busy ? "Aguardando confirmação…" : "Emitir link"}
              </SpatialButton>
            </div>
            <section
              className="p-3 rounded-md bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 atomic-border flex flex-col gap-3"
              aria-labelledby="issued-links-title"
            >
              <h3 id="issued-links-title" className="text-label-lg">Links emitidos</h3>
              {links.isPending ? (
                <div role="status" aria-label="Carregando links emitidos" className="grid gap-2">
                  <SpatialSkeleton className="h-12 w-full rounded-md" />
                  <SpatialSkeleton className="h-12 w-full rounded-md" />
                </div>
              ) : links.isError ? (
                <>
                  <OperationFeedback
                    message={operationError(links.error)}
                    error
                  />
                  <SpatialButton variant="outline"
                    className={button}
                    onClick={() => void links.refetch()}
                  >
                    Tentar carregar links novamente
                  </SpatialButton>
                </>
              ) : (
                <>
                  {!links.data.items.length && (
                    <SpatialEmptyState
                      title="Nenhum link emitido nesta página."
                      description="Emita um link temporário para começar a receber capturas autorizadas."
                      icon={<QrCode />}
                    />
                  )}
                  {links.data.items.map((item) => (
                    <SpatialButton variant="outline"
                      key={item.linkId}
                      className={
                        button + " flex flex-col items-start text-left text-light-on-surface dark:text-dark-on-surface " + (selectedLinkId === item.linkId ? "border-light-primary bg-light-primary-container dark:border-dark-primary dark:bg-dark-primary-container dark:text-dark-on-primary-container" : "bg-light-surface dark:bg-dark-surface")
                      }
                      aria-pressed={selectedLinkId === item.linkId}
                      disabled={busy || !!pending}
                      onClick={() => {
                        setConfirmed(false);
                        setQr("");
                        selectLink(item.linkId);
                        setError("");
                        setFeedback("");
                      }}
                    >
                      <span>
                        {item.state === "revoked"
                          ? "Revogado"
                          : Date.parse(item.expiresAt) <= now
                            ? "Expirado"
                            : "Ativo"}{" "}
                        · {displayDate(item.expiresAt)}
                      </span>
                      <span className="font-mono text-label-sm">
                        {item.linkId.slice(0, 12)}
                      </span>
                      <span className="text-label-sm">
                        Assessor: {item.issuerDisplayName || "Nome não informado"}
                      </span>
                      <span className="text-label-sm tabular-nums">{item.received ?? '—'} recebidos · {item.accepted ?? '—'} aceitos · {item.withdrawn ?? '—'} retirados</span>
                    </SpatialButton>
                  ))}
                  <div className="flex justify-between gap-2">
                    <SpatialButton variant="outline"
                      className={button}
                      disabled={linkCursors.length === 1 || busy || !!pending}
                      onClick={() => {selectLink(''); setLinkCursors((old) => old.slice(0, -1));}}
                    >
                      Links anteriores
                    </SpatialButton>
                    <SpatialButton variant="outline"
                      className={button}
                      disabled={
                        !links.data.nextAfterLinkId || busy || !!pending
                      }
                      onClick={() => {
                        selectLink(''); setLinkCursors((old) => [
                          ...old,
                          links.data.nextAfterLinkId,
                        ]);
                      }}
                    >
                      Mais links
                    </SpatialButton>
                  </div>
                </>
              )}
            </section>
            {selectedLinkId && recovery.isPending && (
              <p role="status">Recuperando link emitido…</p>
            )}
            {recovery.isError && (
              <>
                <OperationFeedback
                  message={operationError(recovery.error)}
                  error
                />
                <SpatialButton variant="outline"
                  className={button}
                  onClick={() => void recovery.refetch()}
                >
                  Tentar recuperar link novamente
                </SpatialButton>
              </>
            )}
            {link?.tokenUnavailable && (
              <OperationFeedback message="Link indisponível para cópia devido à rotação de chave. O botão Revogar permanece disponível." />
            )}
            <section
              className="rounded-lg p-gutter-md bg-light-surface-variant/60 dark:bg-dark-surface-variant/60 atomic-border flex flex-col items-center gap-3"
              aria-labelledby="qr-display-title"
            >
              <h3 id="qr-display-title" className="sr-only">Exibição do QR Code</h3>
              <label className="flex items-start gap-2 text-body-sm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={!active || !url || busy || !!pending}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                Confirmo a exibição do QR Code para captação presencial
                autorizada.
              </label>
              {qr && active && confirmed ? (
                <img
                  src={qr}
                  width={192}
                  height={192}
                  alt="QR Code do link de captação emitido"
                />
              ) : (
                <div className="w-full min-h-40 p-4 rounded atomic-border flex flex-col items-center justify-center gap-2 text-center">
                  <QrCode aria-hidden="true" />
                  <span className="text-label-lg">QR Code oculto</span>
                  <p className={"text-body-sm " + muted}>
                    {active && url
                      ? "Marque a confirmação acima para liberar a exibição do QR."
                      : "Selecione um link ativo com token disponível ou emita um novo link para liberar o QR."}
                  </p>
                </div>
              )}
            </section>
            {link && (
              <div className="flex flex-col gap-3">
                <p className={"text-body-sm tabular-nums " + muted}>
                  Validade: {displayDate(link.expiresAt)}
                </p>
                <label className="text-label-sm flex flex-col gap-1">
                  Link emitido
                  <input
                    ref={input}
                    className={control + " font-mono"}
                    readOnly
                    value={url}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </label>
                <div className="flex gap-2 flex-wrap">
                  <SpatialButton variant="outline"
                    className={button}
                    onClick={() => void copy()}
                    disabled={!active || !url}
                  >
                    Copiar
                  </SpatialButton>
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={
                      !canWrite || link.state !== "active" || busy || !!pending
                    }
                    onClick={() => void run("revoke")}
                  >
                    Revogar link atual
                  </SpatialButton>
                </div>
                <p className={"text-body-sm " + muted}>
                  Se a cópia automática falhar, selecione o campo e copie
                  manualmente.
                </p>
              </div>
            )}
            <OperationFeedback message={feedback} />
            <OperationFeedback message={error} error />
            {pending && !busy && (
              <SpatialButton variant="primary"
                className={primary}
                onClick={() => void run(pending.kind)}
              >
                Repetir mesma operação
              </SpatialButton>
            )}
          </GlassPanel>
        )}
        {canRead && (
          <GlassPanel className="lg:col-span-7 p-gutter-md flex flex-col gap-gutter-md">
            <h2 className="font-headline text-title-md">
              Registros capturados
            </h2>
            {!canWrite && <div className="grid gap-2"><SpatialSelectField
              label="Link emitido"
              value={selectedLinkId}
              options={(links.data?.items ?? []).map(item => ({
                value: item.linkId,
                label: `${item.linkId.slice(0, 12)} · ${item.received ?? '—'} recebidos`,
              }))}
              placeholder="Selecione um link"
              onChange={selectLink}
            />
              {links.isError && <><OperationFeedback message={operationError(links.error)} error/><SpatialButton variant="outline" className={button} onClick={()=>void links.refetch()}>Tentar carregar links novamente</SpatialButton></>}
              <div className="flex gap-2"><SpatialButton variant="outline" className={button} disabled={linkCursors.length === 1} onClick={() => {selectLink(''); setLinkCursors(old => old.slice(0,-1));}}>Links anteriores</SpatialButton><SpatialButton variant="outline" className={button} disabled={!links.data?.nextAfterLinkId} onClick={() => {selectLink(''); setLinkCursors(old => [...old, links.data!.nextAfterLinkId]);}}>Mais links</SpatialButton></div></div>}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant pb-3 dark:border-dark-outline-variant">
              <span className={`text-label-sm ${muted}`}>{selectedLinkId ? `Capturas do link ${selectedLinkId.slice(0,12)}` : 'Selecione um link emitido'}</span>
              {selectedSummary && <div className="flex flex-wrap gap-1.5 tabular-nums"><Badge tone="primary">{selectedSummary.received ?? '—'} recebidos</Badge><Badge tone="secondary">{selectedSummary.accepted ?? '—'} aceitos</Badge><Badge tone="neutral">{selectedSummary.withdrawn ?? '—'} retirados</Badge></div>}
            </div>
            <SpatialSegmented
              label="Tipo de cadastro"
              value={captureCategory}
              options={[
                { value: "all", label: "Todos" },
                { value: "leadership", label: "Lideranças" },
                { value: "voter", label: "Eleitores" },
                { value: "unclassified", label: "Sem classificação" },
              ]}
              onChange={(value) => {
                setCaptureCategory(value);
                setCursors([null]);
              }}
            />
            {!selectedLinkId ? <p className={muted}>Selecione um link para consultar seus cadastros.</p> : captures.isPending ? (
              <div role="status" aria-label="Carregando capturas" className="grid gap-2">
                <SpatialSkeleton className="h-24 w-full rounded-md" />
                <SpatialSkeleton className="h-24 w-full rounded-md" />
              </div>
            ) : captures.isError ? (
              <>
                <OperationFeedback
                  message={operationError(captures.error)}
                  error
                />
                <SpatialButton variant="outline"
                  className={button}
                  onClick={() => void captures.refetch()}
                >
                  Tentar novamente
                </SpatialButton>
              </>
            ) : captures.data ? (
              <>
                {!visibleCaptures.length && (
                  <SpatialEmptyState
                    title="Nenhuma captura encontrada"
                    description="Nenhum cadastro corresponde ao link ou aos filtros desta página."
                    icon={<QrCode />}
                  />
                )}
                {visibleCaptures.map((c) => (
                  <article
                    key={c.id}
                    className="p-3 rounded atomic-border bg-light-surface-variant/50 dark:bg-dark-surface-variant/50 flex flex-wrap justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <h3 className="font-headline text-title-md">
                        {c.name ?? "Cadastro retirado"}
                      </h3>
                      <p className={"text-body-sm tabular-nums " + muted}>
                        {displayDate(c.createdAt)}
                      </p>
                      <p className={"text-label-sm " + muted}>
                        {c.category === "leadership" ? c.acceptedLeaderId ? "Liderança · Cadastro aceito" : "Liderança · Pendente de cadastro" : c.category === "voter" ? "Eleitor" : "Sem classificação"}
                      </p>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                      <Badge tone={c.state !== 'withdrawn' && c.acceptedLeaderId ? 'secondary' : 'neutral'}>{c.state === "withdrawn" ? "Retirado" : c.acceptedLeaderId ? 'Aceito' : "Não verificado"}</Badge>
                      {c.acceptedLeaderId && <Link className={button} href={`/liderancas/${encodeURIComponent(c.acceptedLeaderId)}`}>Abrir perfil</Link>}
                      {canWrite && c.category === 'leadership' && c.state === 'received' && !c.acceptedLeaderId && <SpatialButton variant="primary" type="button" className={primary} onClick={() => router.push(`/cadastro-lideranca?captura=${encodeURIComponent(c.id)}`)}>Concluir cadastro</SpatialButton>}
                      {canWrite && c.state !== "withdrawn" && !c.acceptedLeaderId && <select className={control + ' max-w-[10rem]'} value={c.category ?? ""} disabled={classifying === c.id}
                        aria-label={`Classificar ${c.name ?? "cadastro"}`} onChange={event => {
                          const value = event.target.value;
                          if (value === "leadership" || value === "voter") void classifyCapture(c.id, value);
                        }}><option value="">Classificar…</option><option value="leadership">Liderança</option><option value="voter">Eleitor</option></select>}
                    </div>
                  </article>
                ))}
                <div className="flex justify-between gap-2">
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={cursors.length === 1}
                    onClick={() => setCursors((c) => c.slice(0, -1))}
                  >
                    Anterior
                  </SpatialButton>
                  <span className="text-label-sm self-center">
                    Página {cursors.length}
                  </span>
                  <SpatialButton variant="outline"
                    className={button}
                    disabled={!captures.data.nextAfterId}
                    onClick={() =>
                      setCursors((c) => [...c, captures.data.nextAfterId])
                    }
                  >
                    Próxima
                  </SpatialButton>
                </div>
              </>
            ) : null}
          </GlassPanel>
        )}
      </div>
      {canRead && <AdvisorMetrics />}
    </div>
  );
}

function AdvisorMetrics() {
  const [pages, setPages] = useState<(string|null)[]>([null]);
  const query = useQuery({queryKey:['intake-metrics',pages.at(-1)], queryFn:()=>listAdvisorMetrics(pages.at(-1) ?? null), staleTime:15_000});
  return <GlassPanel className="grid gap-3 p-gutter-md"><h2 className="font-headline text-title-md">Captação por assessor</h2>
    <p className={`text-label-sm ${muted}`}>Recebidos e aceitos são totais históricos. Retirados identificam cadastros retirados pelo participante.</p>
    {query.isPending ? <div role="status" aria-label="Carregando indicadores" className="grid gap-2"><SpatialSkeleton className="h-10 w-full rounded-md" /><SpatialSkeleton className="h-10 w-full rounded-md" /></div> : query.isError ? <div className="grid gap-2"><OperationFeedback message={operationError(query.error)} error/><SpatialButton variant="outline" className={button} onClick={()=>void query.refetch()}>Tentar novamente</SpatialButton></div> : <>
      <div className="overflow-x-auto"><table className="w-full text-body-sm"><thead className={`text-label-sm ${muted}`}><tr><th scope="col" className="text-left p-2">Assessor</th>{['Recebidos','Aceitos','Retirados'].map(label=><th key={label} scope="col" className="text-right p-2">{label}</th>)}</tr></thead><tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">{query.data.items.map(item=><tr key={item.issuerUid}><th scope="row" className="text-left p-2 font-medium">{item.displayName || `Assessor ${item.issuerUid.slice(0,8)}`}</th>{[item.received,item.accepted,item.withdrawn].map((value,index)=><td key={index} className="text-right p-2 tabular-nums">{value}</td>)}</tr>)}</tbody></table></div>
      <div className="flex justify-between gap-2"><SpatialButton variant="outline" className={button} disabled={pages.length === 1} onClick={()=>setPages(old=>old.slice(0,-1))}>Anterior</SpatialButton><span className="self-center text-label-sm">Página {pages.length}</span><SpatialButton variant="outline" className={button} disabled={!query.data.nextAfterAdvisorId} onClick={()=>setPages(old=>[...old,query.data.nextAfterAdvisorId])}>Próxima</SpatialButton></div>
    </>}
  </GlassPanel>;
}

export function PublicIntakeView({ token }: { token: string }) {
  const { darkMode, toggleDarkMode } = useMandato();
  const [policy, setPolicy] = useState<ConsentPolicy | null>(null),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [category, setCategory] = useState<IntakeCategory | "">(""),
    [service, setService] = useState(false),
    [whatsapp, setWhatsapp] = useState(false),
    [emailConsent, setEmailConsent] = useState(false);
  const [pending, setPending] = useState<IntakeSubmission | null>(null),
    [result, setResult] = useState<{
      managementToken: string;
      withdrawn: boolean;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(""),
    [error, setError] = useState("");
  const working = useRef(false);
  const [leadershipDetails, setLeadershipDetails] = useState(emptyIntakeDetails);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setPolicy(null);
    getIntakeForm(token)
      .then((p) => {
        if (current) {
          setPolicy(p);
          setLoadError("");
        }
      })
      .catch(() => {
        if (current)
          setLoadError(
            "Este link de captação expirou, foi revogado ou está indisponível. Solicite um novo link ao assessor responsável.",
          );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [token, attempt]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!policy || working.current) return;
    const validation = category === 'leadership' ? validateIntakeDetails(leadershipDetails) : undefined;
    if (!pending && validation?.error) { setError(validation.error); return; }
    working.current = true;
    setBusy(true);
    setError("");
    const submission = pending ?? {
      token,
      submissionId: generateOperationId(),
      name: name.trim(),
      phone: phone.trim() || null,
      email: email.trim() || null,
      category: category as IntakeCategory,
      ...(category === 'leadership' && validation?.details ? {details: validation.details} : {}),
      consentVersion: policy.version,
      consents: { service, whatsapp, email: emailConsent },
    };
    setPending(submission);
    try {
      setResult(await submitIntake(submission));
      setPending(null);
      setName("");
      setPhone("");
      setEmail("");
      setCategory("");
      setLeadershipDetails(emptyIntakeDetails);
    } catch (err) {
      setError(err instanceof BackendCallableError && err.code === "already-exists"
        ? "Já existe um cadastro com este contato na fila de atendimento."
        : operationError(err));
      if (!(err instanceof BackendCallableError && err.isUncertain))
        setPending(null);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function manage(withdraw: boolean) {
    if (!result || working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await manageIntake(
        result.managementToken,
        withdraw ? undefined : ["whatsapp", "email"],
      );
      if (withdraw) setResult({ ...result, withdrawn: true });
      setFeedback(
        withdraw ? "Cadastro retirado." : "Consentimentos opcionais revogados.",
      );
    } catch (err) {
      setError(operationError(err));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="min-h-screen flex flex-col frosted-screen-container">
      <header className="sticky top-0 z-30 h-16 bg-light-surface/85 dark:bg-dark-surface/85 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant px-gutter-md md:px-gutter-lg flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-soft-btn shrink-0">
            <Landmark aria-hidden size={22} />
          </span>
          <div className="flex flex-col min-w-0">
            <span className="font-headline text-title-md leading-none">
              Mandato Prime
            </span>
            <span className={"text-label-sm leading-none mt-0.5 " + muted}>
              Formulário Público de Captação
            </span>
          </div>
        </div>
        <SpatialButton variant="outline"
          type="button"
          className={button}
          aria-label={darkMode ? "Ativar modo claro" : "Ativar modo escuro"}
          onClick={toggleDarkMode}
        >
          {darkMode ? <Sun size={18} /> : <Moon size={18} />}
        </SpatialButton>
      </header>
      <main className="flex-1 w-full max-w-4xl mx-auto p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-lg justify-center">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-start">
          <GlassPanel className="md:col-span-5 p-gutter-md flex flex-col gap-2 items-center text-center">
            <span className="w-16 h-16 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
              <Headset aria-hidden size={22} />
            </span>
            <h1 className="font-headline text-headline-md">
              Cadastro para atendimento do gabinete
            </h1>
            <span className={"text-body-sm " + muted}>
              Origem: Link da assessoria
            </span>
          </GlassPanel>
          <GlassPanel className="md:col-span-7 p-gutter-md flex flex-col gap-4">
            {loading ? (
              <p role="status">Carregando formulário…</p>
            ) : loadError ? (
              <>
                <h2 className="font-headline text-title-md">
                  Link indisponível ou revogado
                </h2>
                <OperationFeedback error message={loadError} />
                <SpatialButton variant="outline"
                  className={button}
                  onClick={() => setAttempt((a) => a + 1)}
                >
                  Tentar novamente
                </SpatialButton>
              </>
            ) : result ? (
              <>
                <h2 className="font-headline text-title-md">
                  {result.withdrawn
                    ? "Cadastro retirado"
                    : "Cadastro registrado com sucesso"}
                </h2>
                <p className={"text-body-sm " + muted}>
                  {result.withdrawn
                    ? "Os dados do cadastro foram retirados."
                    : "Seus dados foram salvos para conferência do gabinete. Nenhuma mensagem automática foi enviada."}
                </p>
                {!result.withdrawn && (
                  <div className="flex flex-wrap gap-2">
                    <SpatialButton variant="outline"
                      disabled={busy}
                      className={button}
                      onClick={() => void manage(false)}
                    >
                      Revogar opcionais (WhatsApp/E-mail)
                    </SpatialButton>
                    <SpatialButton variant="outline"
                      disabled={busy}
                      className={button}
                      onClick={() => void manage(true)}
                    >
                      Retirar cadastro
                    </SpatialButton>
                  </div>
                )}
                <p className={"text-body-sm " + muted}>
                  Mantenha esta página aberta para gerenciar este cadastro.
                </p>
              </>
            ) : (
              policy && (
                <form onSubmit={submit} className="flex flex-col gap-4">
                  <h2 className="font-headline text-title-md">
                    Cadastro de Atendimento
                  </h2>
                  <p className={"text-body-sm " + muted}>
                    Informe seu nome e pelo menos um canal de contato. As
                    autorizações para mensagens são opcionais.
                  </p>
                  <fieldset
                    disabled={busy || !!pending}
                    className="flex flex-col gap-3"
                  >
                    <div className="grid gap-1"><span className="text-label-sm">Tipo de cadastro</span><div role="group" aria-label="Tipo de cadastro" className="grid grid-cols-2 gap-1 rounded atomic-border bg-light-surface-variant p-1 dark:bg-dark-surface-variant">
                      {([['leadership','Liderança'],['voter','Eleitor']] as const).map(([value,label])=><SpatialButton variant="primary" key={value} type="button" aria-pressed={category===value} className={`rounded-sm py-2 text-label-lg ${category===value?'bg-light-surface text-light-primary shadow-soft-btn dark:bg-dark-surface dark:text-dark-primary':muted}`} onClick={()=>setCategory(value)}>{label}</SpatialButton>)}
                    </div></div>
                    <label className="text-label-sm flex flex-col gap-1">
                      Nome completo
                      <input
                        required
                        maxLength={200}
                        autoComplete="name"
                        className={control}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    {category === 'leadership' && <IntakeLeadershipFields value={leadershipDetails} onChange={setLeadershipDetails} section="identity"/>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="text-label-sm flex flex-col gap-1">
                        Telefone (com DDI e DDD)
                        <input
                          type="tel"
                          pattern="\+?[0-9]{10,15}"
                          autoComplete="tel"
                          placeholder="5511999990000"
                          className={control}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          required={!email.trim()}
                        />
                      </label>
                      <label className="text-label-sm flex flex-col gap-1">
                        E-mail
                        <input
                          type="email"
                          maxLength={254}
                          autoComplete="email"
                          placeholder="nome@exemplo.com"
                          className={control}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required={!phone.trim()}
                        />
                      </label>
                    </div>
                    {category === 'leadership' && <IntakeLeadershipFields value={leadershipDetails} onChange={setLeadershipDetails} section="territory"/>}
                    {(
                      [
                        {
                          key: "service",
                          checked: service,
                          set: setService,
                          label: policy.service,
                        },
                        {
                          key: "whatsapp",
                          checked: whatsapp,
                          set: setWhatsapp,
                          label: policy.whatsapp,
                        },
                        {
                          key: "email",
                          checked: emailConsent,
                          set: setEmailConsent,
                          label: policy.email,
                        },
                      ] as const
                    ).map((c) => (
                      <label
                        key={c.key}
                        className={
                          "flex items-start gap-2.5 p-3 rounded atomic-border text-body-sm " +
                          (c.key === "service"
                            ? "bg-light-surface-variant/60 dark:bg-dark-surface-variant/60"
                            : "")
                        }
                      >
                        <input
                          type="checkbox"
                          required={c.key === "service"}
                          checked={c.checked}
                          onChange={(e) => c.set(e.target.checked)}
                        />
                        <span>
                          {c.label}
                          {c.key === "service"
                            ? " (Obrigatório)"
                            : " (Opcional)"}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <SpatialButton variant="primary"
                    className={primary}
                    disabled={
                      busy ||
                      (!pending &&
                        (!service ||
                          !category ||
                          !name.trim() ||
                          (!phone.trim() && !email.trim()) ||
                          (whatsapp && !phone.trim()) ||
                          (emailConsent && !email.trim())))
                    }
                  >
                    {busy
                      ? "Registrando…"
                      : pending
                        ? "Repetir mesmo cadastro"
                        : "Registrar cadastro"}
                  </SpatialButton>
                </form>
              )
            )}
            <OperationFeedback message={feedback} />
            <OperationFeedback message={error} error />
          </GlassPanel>
        </div>
      </main>
      <footer
        className={
          "bg-light-surface/85 dark:bg-dark-surface/85 border-t border-light-outline-variant dark:border-dark-outline-variant px-gutter-lg py-3 text-label-sm " +
          muted
        }
      >
        Mandato Prime • Formulário Público de Captação
      </footer>
    </div>
  );
}
