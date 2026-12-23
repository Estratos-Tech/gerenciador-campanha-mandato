"use client";
import { SpatialButton, SpatialInput, SpatialLinkButton, SpatialSelect } from "@/design-system";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { AvatarInitials, GlassPanel } from "@/components/ui/SpatialPrimitives";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { acceptIntakeCapture, getIntakeCapture, type IntakeLeadershipDetails } from "@/lib/backend/political-intake";
import { intakeDetailsDraft, validateIntakeDetails } from "./IntakeLeadershipFields";
import { operationError } from "./PoliticalOperationsPrimitives";
import { offices, stateCodes } from "@/lib/backend/political-directory";
import {
  createLeader, emptyLeaderDraft, inspectLeaderCreation, leaderDraftFromFields, leadershipWrite, validateLeaderDraft,
  type LeaderCreation, type LeaderDraft, type LeaderReceipt,
} from "@/lib/backend/leader-registration";

const subdued = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const line = "border-light-outline-variant dark:border-dark-outline-variant";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-label-sm atomic-border focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primary = `${button} bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-soft-btn`;
const sectionTitle = "mb-3 font-semibold text-label-sm text-light-primary dark:text-dark-primary";
const sortedStates = Object.keys(stateCodes).sort();
const steps = ["Identificação", "Território", "Origem"];

function Stepper({ step, maxStep, onChange }: { step: number; maxStep: number; onChange: (step: number) => void }) {
  return <GlassPanel className="px-3 py-2">
    <ol aria-label="Etapas do cadastro" className="flex flex-wrap gap-2">
      {steps.map((label, index) => <li key={label} className="rounded-md">
        <SpatialButton
          variant="outline"
          size="sm"
          type="button"
          disabled={index > maxStep}
          aria-current={index === step ? "step" : undefined}
          aria-label={`Etapa ${index + 1}: ${label}`}
          onClick={() => onChange(index)}
          className={index === step ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container" : subdued}
        >{index + 1}. {label}</SpatialButton>
      </li>)}
    </ol>
  </GlassPanel>;
}

function Summary({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
    {rows.map(([label, value]) => <div key={label} className="min-w-0">
      <dt className={`text-label-sm ${subdued}`}>{label}</dt>
      <dd className="break-words text-body-sm">{value || "Não informado"}</dd>
    </div>)}
  </dl>;
}

function Field({ field, label, children, wide }: { field: keyof LeaderDraft; label: string; children: ReactNode; wide?: boolean }) {
  return <div className={`mp-form-field min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
    <label htmlFor={`ap02-${field}`} className="text-label-sm">{label}</label>
    {children}
  </div>;
}

function PendingField({ id, label, description, select = false }: { id: string; label: string; description: string; select?: boolean }) {
  return <div className="mp-form-field min-w-0">
    <label htmlFor={id} className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{label}</label>
    {select ? <SpatialSelect id={id} disabled aria-disabled="true" value=""><option value="">Aguardando integração</option></SpatialSelect> :
      <SpatialInput id={id} disabled aria-disabled="true" value="Aguardando integração" readOnly />}
    <span className="text-label-sm text-light-outline dark:text-dark-outline">{description}</span>
  </div>;
}

export function CadastroLiderancaView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { leaderRegistration, hasPermission } = useMandato();
  const session = leaderRegistration.current;
  const intakeCaptureId = searchParams.get("captura");
  const intakeMode = Boolean(intakeCaptureId);
  const intakeCaptureQuery = useQuery({
    queryKey: ["intake-capture", intakeCaptureId],
    queryFn: () => getIntakeCapture(intakeCaptureId!),
    enabled: intakeMode && hasPermission(leadershipWrite),
    staleTime: 0,
  });
  const intakeCapture = intakeCaptureQuery.data;
  const intakeDetailsLocked = intakeMode && Boolean(intakeCapture?.details);
  const [draft, setDraft] = useState(() => session.pending ? leaderDraftFromFields(session.pending.fields) : emptyLeaderDraft);
  const [formStep, setFormStep] = useState(session.pending ? 2 : 0);
  const [reviewing, setReviewing] = useState(Boolean(session.pending));
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<keyof LeaderDraft>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(Boolean(session.pending));
  const [retryAllowed, setRetryAllowed] = useState(false);
  const running = useRef(false);
  const intakeOperation = useRef<{ id: string; details?: IntakeLeadershipDetails } | null>(null);
  const intakeInitialized = useRef(false);
  const completed = useRef(false);
  const mounted = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!intakeCapture || intakeInitialized.current) return;
    const details = intakeDetailsDraft(intakeCapture.details);
    setDraft({
      ...emptyLeaderDraft,
      name: intakeCapture.name ?? "",
      phone: intakeCapture.phone ?? "",
      email: intakeCapture.email ?? "",
      ...details,
    });
    intakeInitialized.current = true;
  }, [intakeCapture]);

  function change<K extends keyof LeaderDraft>(field: K, value: LeaderDraft[K]) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setError("");
    setInvalidField(undefined);
  }

  function validation() {
    const result = validateLeaderDraft(draft);
    if ("fields" in result) return result.fields;
    setError(result.error);
    setInvalidField(result.field);
    const errorStep = ["uf", "municipalityCodeDeclared", "municipalityNameDeclared"].includes(result.field) ? 1 : 0;
    setFormStep(errorStep);
    setReviewing(false);
    requestAnimationFrame(() => document.getElementById(`ap02-${result.field}`)?.focus());
    return null;
  }

  function review(event?: FormEvent) {
    event?.preventDefault();
    if (!validation()) return;
    setError("");
    setReviewing(true);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function run(mode: "send" | "inspect" | "repeat") {
    if (running.current || completed.current || !hasPermission(leadershipWrite) || leaderRegistration.current !== session) return;
    if (intakeMode) {
      if (!intakeCaptureId || !intakeCapture || !intakeCapture.serviceConsent) return;
      let operation = intakeOperation.current;
      if (mode === "send") {
        if (operation) return;
        const checked = validateIntakeDetails({
          officeDeclared: draft.officeDeclared,
          partyDeclared: draft.partyDeclared,
          uf: draft.uf,
          municipalityCodeDeclared: draft.municipalityCodeDeclared,
          municipalityNameDeclared: draft.municipalityNameDeclared,
        });
        if (checked.error) { setError(checked.error); return; }
        operation = {
          id: generateOperationId(),
          ...(intakeCapture.details ? {} : { details: checked.details }),
        };
        intakeOperation.current = operation;
      }
      if (!operation) return;
      running.current = true;
      setBusy(true);
      setError("");
      try {
        const leaderId = await acceptIntakeCapture(intakeCaptureId, operation.id, operation.details);
        await Promise.all([
          ["intake-captures"], ["intake-links"], ["intake-link"], ["intake-metrics"], ["directory-captures"], ["leader-directory"],
        ].map(queryKey => queryClient.invalidateQueries({ queryKey })));
        if (mounted.current) router.replace(`/liderancas/${encodeURIComponent(leaderId)}`);
      } catch (failure) {
        const issue = normalizeCallableError(failure);
        if (!issue.isUncertain) intakeOperation.current = null;
        setError(operationError(failure));
        setPending(issue.isUncertain);
      } finally {
        running.current = false;
        setBusy(false);
      }
      return;
    }

    let operation = session.pending;
    if (mode === "send") {
      if (operation) return;
      const fields = validation();
      if (!fields) return;
      operation = { version: 1, action: "createLeader", operationId: generateOperationId(), fields };
      session.receipt = null;
    }
    if (!operation || mode === "repeat" && !retryAllowed) return;

    session.pending = operation;
    running.current = true;
    setBusy(true);
    setError("");
    setRetryAllowed(false);
    try {
      const receipt = await (mode === "inspect" ? inspectLeaderCreation(operation.operationId) : createLeader(operation));
      if (leaderRegistration.current !== session) return;
      if (receipt) {
        completed.current = true;
        session.pending = null;
        session.receipt = receipt;
        if (mounted.current) router.replace(`/liderancas/${encodeURIComponent(receipt.resourceId)}`);
      } else if (mounted.current) {
        setRetryAllowed(true);
        setError("O recibo ainda não está disponível. Você pode consultar novamente ou reenviar o mesmo pedido.");
      }
    } catch (failure) {
      if (leaderRegistration.current !== session) return;
      const issue = normalizeCallableError(failure);
      const uncertain = mode !== "send" || issue.isUncertain || issue.reason === "IDEMPOTENCY_CONFLICT";
      if (!uncertain) session.pending = null;
      if (mounted.current) {
        setPending(uncertain);
        setError(uncertain
          ? "Não foi possível confirmar o resultado. Consulte o recibo antes de reenviar."
          : issue.code === "permission-denied" || issue.code === "unauthenticated"
            ? "Seu acesso ao cadastro está indisponível. Os dados digitados foram preservados."
            : "O cadastro foi recusado. Os dados digitados foram preservados para revisão.");
      }
    } finally {
      running.current = false;
      if (!completed.current && leaderRegistration.current === session && mounted.current) setBusy(false);
    }
  }

  function textInput(field: keyof Omit<LeaderDraft, "active" | "officeDeclared" | "uf">,
    options: { maxLength: number; type?: "tel" | "email"; inputMode?: "numeric"; placeholder?: string; ariaLabel?: string; disabled?: boolean }) {
    const { ariaLabel, ...inputOptions } = options;
    return <SpatialInput id={`ap02-${field}`} value={draft[field]} {...inputOptions}
      aria-label={ariaLabel}
      required={field === "name"} aria-invalid={invalidField === field || undefined}
      aria-describedby={invalidField === field ? "ap02-error" : undefined}
      onChange={event => change(field, event.target.value)} />;
  }

  const notice = error && <p id="ap02-error" role="alert"
    className="rounded-lg bg-light-error-container px-4 py-3 text-body-sm text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">{error}</p>;

  function changeStep(next: number) {
    if (next <= formStep) {
      setError("");
      setInvalidField(undefined);
      setFormStep(next);
      setReviewing(false);
    }
  }

  function nextFormStep() {
    if (formStep === 0 && !validation()) return;
    if (formStep < steps.length - 1) {
      setError("");
      setInvalidField(undefined);
      setFormStep(current => current + 1);
    } else {
      review();
    }
  }

  if (intakeMode && intakeCaptureQuery.isPending) {
    return <div className="mx-auto flex w-full min-w-0 max-w-[832px] flex-col gap-gutter-md"><GlassPanel className="p-gutter-md"><p role="status">Carregando captura para concluir o cadastro…</p></GlassPanel></div>;
  }
  if (intakeMode && intakeCaptureQuery.isError) {
    return <div className="mx-auto flex w-full min-w-0 max-w-[832px] flex-col gap-gutter-md"><GlassPanel className="grid gap-3 p-gutter-md"><h1 className="font-headline text-title-lg">Não foi possível carregar a captura</h1><p role="alert" className={subdued}>Confira o acesso ao cadastro e tente novamente.</p><SpatialButton variant="outline" type="button" className={button} onClick={() => void intakeCaptureQuery.refetch()}>Tentar novamente</SpatialButton></GlassPanel></div>;
  }
  return <div className="mx-auto flex w-full min-w-0 max-w-[832px] flex-col gap-gutter-md">
    <div className="flex flex-col gap-1">
      {process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.startsWith("demo-") && <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-light-tertiary-container px-2.5 py-0.5 text-label-sm text-light-on-tertiary-container dark:bg-dark-tertiary-container dark:text-dark-on-tertiary-container">TEST • Dados sintéticos</span>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-prose">
          <h1 className="font-headline text-title-lg leading-tight sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">Cadastro de Nova Liderança</h1>
          <p className="mt-1 text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">{intakeMode ? "Confira a captura recebida, complete os dados territoriais e conclua o cadastro da liderança." : "Registre os dados da liderança, vincule ao município e organização e defina a origem do contato para compor o histórico do mandato."}</p>
        </div>
        <Link href="/diretorio-liderancas" className={button+" max-sm:hidden"}><ArrowLeft size={16} aria-hidden="true" /> Voltar ao diretório</Link>
      </div>
    </div>
    <Stepper step={formStep} maxStep={formStep} onChange={changeStep} />
    {!reviewing ? <form className="flex flex-col gap-gutter-md" onSubmit={event => { event.preventDefault(); nextFormStep(); }} noValidate autoComplete="off">
      {formStep === 0 && <section className="rounded-lg bg-light-surface p-gutter-md shadow-soft-premium atomic-border dark:bg-dark-surface">
        <h2 className="mb-4 font-headline text-title-md">1. Identificação &amp; Foto (Carômetro)</h2>
        <div className="mb-4 flex flex-wrap items-center gap-gutter-md rounded bg-light-surface-variant/40 p-3 dark:bg-dark-surface-variant/40">
          <AvatarInitials name={draft.name || "Nova Liderança"} size="xl" />
          <div className="min-w-[200px] flex-1">
            <p className="text-label-lg">Foto para identificação no Carômetro</p>
            <p className={`text-body-sm ${subdued}`}>Opcional no cadastro inicial; ajuda no reconhecimento antes de visitas e marcação no acervo.</p>
          </div>
          <SpatialButton variant="outline" type="button" className={button} disabled title="Upload de foto ainda não possui contrato conectado">Enviar foto · Aguardando integração</SpatialButton>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field field="name" label="Nome completo">{textInput("name", { maxLength: 200, placeholder: "Ex.: Dra. Beatriz Almeida", disabled: intakeMode })}</Field>
          <Field field="officeDeclared" label="Cargo / Papel Político">
            <SpatialSelect id="ap02-officeDeclared" aria-label="Cargo declarado" value={draft.officeDeclared} disabled={intakeDetailsLocked}
              onChange={event => change("officeDeclared", event.target.value as LeaderDraft["officeDeclared"])}>
              <option value="">Não declarado</option>
              {Object.entries(offices).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </SpatialSelect>
          </Field>
          <Field field="partyDeclared" label="Partido declarado">{textInput("partyDeclared", { maxLength: 20, placeholder: "Ex.: PSD", disabled: intakeDetailsLocked })}</Field>
          <Field field="active" label="Situação inicial">
            <SpatialSelect id="ap02-active" value={String(draft.active)} disabled={intakeMode} onChange={event => change("active", event.target.value === "true")}>
              <option value="true">Ativa</option><option value="false">Inativa</option>
            </SpatialSelect>
          </Field>
          <Field field="phone" label="Telefone (opcional)">{textInput("phone", { type: "tel", maxLength: 30, placeholder: "(19) 99999-0000", disabled: intakeMode })}</Field>
          <Field field="email" label="E-mail (opcional)">{textInput("email", { type: "email", maxLength: 254, placeholder: "contato@entidade.org.br", disabled: intakeMode })}</Field>
        </div>
      </section>}
      {formStep === 1 && <section className="rounded-lg bg-light-surface p-gutter-md shadow-soft-premium atomic-border dark:bg-dark-surface">
        <h2 className="mb-4 font-headline text-title-md">2. Território, Organização &amp; Pautas</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field field="municipalityNameDeclared" label="Município">{textInput("municipalityNameDeclared", { maxLength: 120, placeholder: "Ex.: Campinas", ariaLabel: "Município declarado", disabled: intakeDetailsLocked })}</Field>
          <Field field="uf" label="UF">
            <SpatialSelect id="ap02-uf" value={draft.uf} disabled={intakeDetailsLocked} onChange={event => change("uf", event.target.value as LeaderDraft["uf"])}>
              <option value="">Não declarada</option>{sortedStates.map(uf => <option key={uf}>{uf}</option>)}
            </SpatialSelect>
          </Field>
          <Field field="municipalityCodeDeclared" label="Código IBGE (7 dígitos)">{textInput("municipalityCodeDeclared", { maxLength: 7, inputMode: "numeric", placeholder: "Ex.: 3509502", disabled: intakeDetailsLocked })}</Field>
        </div>
        <div className="mt-3 grid gap-3">
          <PendingField id="ap02-organization" label="Organização / Entidade vinculada" description="Aguardando integração com o cadastro de organizações." />
          <PendingField id="ap02-topics" label="Temas de atuação" description="Seleção de temas aguarda contrato de pautas." />
        </div>
      </section>}
      {formStep === 2 && <section className="rounded-lg bg-light-surface p-gutter-md shadow-soft-premium atomic-border dark:bg-dark-surface">
        <h2 className="mb-4 font-headline text-title-md">3. Origem do Registro &amp; Consentimento</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <PendingField id="ap02-origin" label="Como conheceu / Origem" description="Origem permanece apenas visual até a integração." select />
          <PendingField id="ap02-assessor" label="Assessor responsável" description="Atribuição de assessor aguarda contrato." select />
        </div>
        <label className={`mt-3 flex cursor-not-allowed items-start gap-2.5 text-body-sm ${subdued}`}>
          <input type="checkbox" disabled className="mt-0.5" aria-label="Consentimento LGPD indisponível" />
          <span>Consentimento institucional será habilitado quando o contrato de consentimento estiver conectado.</span>
        </label>
      </section>}
      {notice}
      {intakeMode && intakeCapture && <p className={`rounded-lg border p-3 text-body-sm ${line} ${subdued}`}>Origem: captura do assessor · {intakeCapture.name}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        <SpatialLinkButton href="/diretorio-liderancas" variant="destructive" className={button}>Cancelar</SpatialLinkButton>
        {formStep > 0 && <SpatialButton variant="outline" type="button" className={button} onClick={() => changeStep(formStep - 1)}>Voltar</SpatialButton>}
        <SpatialButton variant="primary" type="submit" aria-label={formStep === 2 ? "Revisar dados" : "Próxima etapa"} className={primary}>{formStep === 2 ? "Revisar cadastro" : "Próxima etapa"}</SpatialButton>
      </div>
    </form> : <GlassPanel className="grid gap-5 p-gutter-md" aria-busy={busy}>
        <div className={`border-b pb-3 ${line}`}>
          <h2 ref={heading} tabIndex={-1} className="font-headline text-title-md">Revisão antes de confirmar</h2>
          <p className={`mt-1 text-body-sm ${subdued}`}>Confira os dados. Você pode voltar e editar o rascunho antes de confirmar.</p>
        </div>
        <Summary rows={[
          ["Nome completo", draft.name], ["Situação inicial", draft.active ? "Ativa" : "Inativa"],
          ["Cargo declarado", draft.officeDeclared && offices[draft.officeDeclared]], ["Partido declarado", draft.partyDeclared.trim().toUpperCase()],
          ["UF", draft.uf], ["Código IBGE", draft.municipalityCodeDeclared], ["Município declarado", draft.municipalityNameDeclared],
          ["Telefone", draft.phone], ["E-mail", draft.email],
        ]} />
        <p className={`rounded-lg border p-3 text-body-sm ${line} ${subdued}`}>
          Os dados ficam registrados como declaração do gabinete.
        </p>
        {notice}
        <div className="flex flex-wrap justify-end gap-2">
          {pending ? <>
            <SpatialButton variant="primary" type="button" disabled={busy} className={primary} onClick={() => void run(intakeMode ? "repeat" : "inspect")}>{intakeMode ? "Repetir aceite" : "Consultar recibo"}</SpatialButton>
            {!intakeMode && retryAllowed && <SpatialButton variant="outline" type="button" disabled={busy} className={button} onClick={() => void run("repeat")}>Reenviar o mesmo pedido</SpatialButton>}
          </> : <>
            <SpatialButton variant="outline" type="button" disabled={busy} className={button} onClick={() => { setError(""); setReviewing(false); setFormStep(0); }}>Editar dados</SpatialButton>
            <SpatialButton variant="primary" type="button" disabled={busy} className={primary} onClick={() => void run("send")}>{busy ? "Confirmando…" : intakeMode ? "Aceitar cadastro" : "Confirmar cadastro"}</SpatialButton>
          </>}
        </div>
      </GlassPanel>}
  </div>;
}

export function LeaderCreationReceipt({ receipt }: { receipt: LeaderReceipt }) {
  return <div className="grid w-full gap-3">
    <Stepper step={2} maxStep={2} onChange={() => undefined} />
    <GlassPanel className="grid gap-3 p-gutter-md">
      <h2 className="flex items-center gap-2 font-headline text-title-md">
        <CheckCircle2 size={18} aria-hidden="true" /> Cadastro confirmado
      </h2>
      <Summary rows={[
        ["Protocolo da operação", receipt.operationId], ["ID da liderança", receipt.resourceId],
        ["Revisão", receipt.revision],
      ]} />
    </GlassPanel>
  </div>;
}
