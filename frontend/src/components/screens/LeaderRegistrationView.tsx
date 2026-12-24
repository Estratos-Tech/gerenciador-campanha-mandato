"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { useMandato } from "@/components/MandatoProvider";
import { GlassPanel, PageHeader } from "@/components/ui/SpatialPrimitives";
import { generateOperationId, normalizeCallableError } from "@/lib/backend/callables";
import { offices, stateCodes } from "@/lib/backend/political-directory";
import {
  createLeader, emptyLeaderDraft, inspectLeaderCreation, leaderDraftFromFields, leadershipWrite, validateLeaderDraft,
  type LeaderCreation, type LeaderDraft, type LeaderReceipt,
} from "@/lib/backend/leader-registration";

const subdued = "text-light-on-surface-variant dark:text-dark-on-surface-variant";
const line = "border-light-outline-variant dark:border-dark-outline-variant";
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-label-sm atomic-border focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primary = `${button} prime-gradient text-light-on-primary dark:text-dark-on-primary`;
const control = "w-full min-w-0 rounded-lg px-3 py-2 atomic-border text-body-sm bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-offset-2";
const sectionTitle = "mb-3 font-semibold text-label-sm text-light-primary dark:text-dark-primary";
const sortedStates = Object.keys(stateCodes).sort();
const steps = ["Preenchimento", "Revisão", "Recibo"];

function Stepper({ step }: { step: number }) {
  return <GlassPanel className="px-3 py-2">
    <ol aria-label="Etapas do cadastro" className="flex flex-wrap gap-2">
      {steps.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined}
        className={`rounded-md px-3 py-1.5 text-label-sm ${index === step
          ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container"
          : subdued}`}>{index + 1}. {label}</li>)}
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
  return <div className={`grid min-w-0 gap-1 ${wide ? "sm:col-span-2" : ""}`}>
    <label htmlFor={`ap02-${field}`} className="text-label-sm">{label}</label>
    {children}
  </div>;
}

export function CadastroLiderancaView() {
  const router = useRouter();
  const { leaderRegistration, hasPermission } = useMandato();
  const session = leaderRegistration.current;
  const [draft, setDraft] = useState(() => session.pending ? leaderDraftFromFields(session.pending.fields) : emptyLeaderDraft);
  const [step, setStep] = useState(session.pending ? 1 : 0);
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState<keyof LeaderDraft>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(Boolean(session.pending));
  const [retryAllowed, setRetryAllowed] = useState(false);
  const running = useRef(false);
  const completed = useRef(false);
  const mounted = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function moveTo(next: number) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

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
    setStep(0);
    requestAnimationFrame(() => document.getElementById(`ap02-${result.field}`)?.focus());
    return null;
  }

  function review(event: FormEvent) {
    event.preventDefault();
    if (!validation()) return;
    setError("");
    moveTo(1);
  }

  async function run(mode: "send" | "inspect" | "repeat") {
    if (running.current || completed.current || !hasPermission(leadershipWrite) || leaderRegistration.current !== session) return;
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
    options: { maxLength: number; type?: "tel" | "email"; inputMode?: "numeric"; placeholder?: string }) {
    return <input id={`ap02-${field}`} className={control} value={draft[field]} {...options}
      required={field === "name"} aria-invalid={invalidField === field || undefined}
      aria-describedby={invalidField === field ? "ap02-error" : undefined}
      onChange={event => change(field, event.target.value)} />;
  }

  const notice = error && <p id="ap02-error" role="alert"
    className="rounded-lg bg-light-error-container px-4 py-3 text-body-sm text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container">{error}</p>;

  return <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-gutter-lg">
    <PageHeader title="Cadastro de Liderança" description="Preencha os dados declarados pelo gabinete e revise antes de confirmar."
      actions={<Link href="/diretorio-liderancas" className={button}><ArrowLeft size={16} aria-hidden="true" /> Voltar ao diretório</Link>} />
    <Stepper step={step} />
    <GlassPanel className="p-gutter-md">
      <div className={`mb-5 border-b pb-3 ${line}`}>
        <h2 ref={heading} tabIndex={-1} className="font-headline text-title-md">
          {step === 0 ? "Preenchimento dos dados declarados" : "Revisão antes de confirmar"}
        </h2>
        <p className={`mt-1 text-body-sm ${subdued}`}>{step === 0
          ? "Nome completo e situação são obrigatórios." : "Confira os dados. Você pode voltar e editar o rascunho antes de confirmar."}</p>
      </div>
      {step === 0 ? <form className="flex flex-col gap-5" onSubmit={review} noValidate autoComplete="off">
        <fieldset>
          <legend className={sectionTitle}>Identificação e situação</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field field="name" label="Nome completo" wide>{textInput("name", { maxLength: 200 })}</Field>
            <Field field="active" label="Situação inicial">
              <select id="ap02-active" className={control} value={String(draft.active)} onChange={event => change("active", event.target.value === "true")}>
                <option value="true">Ativa</option><option value="false">Inativa</option>
              </select>
            </Field>
          </div>
        </fieldset>
        <div className={`border-t pt-4 ${line}`}>
          <fieldset>
            <legend className={sectionTitle}>Cargo declarado e território</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field field="officeDeclared" label="Cargo declarado">
                <select id="ap02-officeDeclared" className={control} value={draft.officeDeclared}
                  onChange={event => change("officeDeclared", event.target.value as LeaderDraft["officeDeclared"])}>
                  <option value="">Não declarado</option>
                  {Object.entries(offices).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
              <Field field="partyDeclared" label="Partido declarado">{textInput("partyDeclared", { maxLength: 20, placeholder: "Ex.: PSD" })}</Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field field="uf" label="UF">
                <select id="ap02-uf" className={control} value={draft.uf} onChange={event => change("uf", event.target.value as LeaderDraft["uf"])}>
                  <option value="">Não declarada</option>
                  {sortedStates.map(uf => <option key={uf}>{uf}</option>)}
                </select>
              </Field>
              <Field field="municipalityCodeDeclared" label="Código IBGE (7 dígitos)">
                {textInput("municipalityCodeDeclared", { maxLength: 7, inputMode: "numeric", placeholder: "Ex.: 3509502" })}
              </Field>
              <Field field="municipalityNameDeclared" label="Município declarado">{textInput("municipalityNameDeclared", { maxLength: 120 })}</Field>
            </div>
          </fieldset>
        </div>
        <div className={`border-t pt-4 ${line}`}>
          <fieldset>
            <legend className={sectionTitle}>Contatos opcionais declarados</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field field="phone" label="Telefone (opcional)">{textInput("phone", { type: "tel", maxLength: 30 })}</Field>
              <Field field="email" label="E-mail (opcional)">{textInput("email", { type: "email", maxLength: 254 })}</Field>
            </div>
            <p className={`mt-3 text-body-sm ${subdued}`}>Os contatos ficam no gabinete. O cadastro não cria uma conta de acesso.</p>
          </fieldset>
        </div>
        {notice}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={button} onClick={() => { setDraft(emptyLeaderDraft); setError(""); setInvalidField(undefined); }}>Limpar rascunho</button>
          <button type="submit" className={primary}>Revisar dados</button>
        </div>
      </form> : <div className="flex flex-col gap-5" aria-busy={busy}>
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
            <button type="button" disabled={busy} className={primary} onClick={() => void run("inspect")}>Consultar recibo</button>
            {retryAllowed && <button type="button" disabled={busy} className={button} onClick={() => void run("repeat")}>Reenviar o mesmo pedido</button>}
          </> : <>
            <button type="button" disabled={busy} className={button} onClick={() => { setError(""); moveTo(0); }}>Editar dados</button>
            <button type="button" disabled={busy} className={primary} onClick={() => void run("send")}>{busy ? "Confirmando…" : "Confirmar cadastro"}</button>
          </>}
        </div>
      </div>}
    </GlassPanel>
  </div>;
}

export function LeaderCreationReceipt({ receipt }: { receipt: LeaderReceipt }) {
  return <div className="grid w-full gap-3">
    <Stepper step={2} />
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
