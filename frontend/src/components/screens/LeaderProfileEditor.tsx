"use client";
import { SpatialButton } from "@/design-system";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PencilLine, X } from "lucide-react";
import { offices, stateCodes, type LeaderProfile } from "@/lib/backend/political-directory";
import { emptyLeaderDraft, validateLeaderDraft, type LeaderDraft } from "@/lib/backend/leader-registration";
import type { ProfileEntry, ProfileRequest } from "@/lib/backend/leader-profile";

export const profileButton = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-label-sm atomic-border focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
export const profilePrimary = `${profileButton} prime-gradient text-light-on-primary dark:text-dark-on-primary`;
export const profileControl = "w-full min-w-0 rounded-lg px-3 py-2 atomic-border text-body-sm bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-offset-2";
export const profileMuted = "text-light-on-surface-variant dark:text-dark-on-surface-variant";

export type EditorKind = "identity" | "note" | "visit" | "demand" | "event" | "unlink" | "removeNote";

const titles: Record<EditorKind, string> = {
  identity: "Editar dados declarados", note: "Editar anotação", removeNote: "Remover anotação", visit: "Registrar Atendimento",
  demand: "Registro de demanda", event: "Vincular evento", unlink: "Desvincular referência",
};
export const visitLabels = { planned: "Planejada", recorded: "Registrada", cancelled: "Cancelada" };
export const demandLabels = { open: "Aberta", in_progress: "Em andamento", closed: "Encerrada", cancelled: "Cancelada" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function Field({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return <div className="grid min-w-0 gap-1">
    <label htmlFor={`ap03-${name}`} className="text-label-sm">{label}</label>
    {children}
  </div>;
}

export function LeaderProfileEditor({ kind, leader, entry, busy, locked, cancel, submit, notice }: {
  kind: EditorKind; leader: LeaderProfile; entry?: ProfileEntry; busy: boolean; locked: boolean;
  notice?: ReactNode; cancel: () => void; submit: (request: ProfileRequest) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const [error, setError] = useState("");
  const [status, setStatus] = useState(entry?.fields?.status || (kind === "visit" ? "planned" : "open"));
  const fields = entry?.fields;

  function addInput(name: string, label: string, defaultValue = "", options: { required?: boolean; maxLength?: number; type?: string; inputMode?: "numeric" } = {}) {
    return <Field name={name} label={label}><input id={`ap03-${name}`} name={name} className={profileControl} defaultValue={defaultValue} {...options} /></Field>;
  }

  function textarea(name: string, label: string, defaultValue = "") {
    return <Field name={name} label={label}><textarea id={`ap03-${name}`} name={name} className={profileControl} defaultValue={defaultValue} rows={3} required maxLength={5000} /></Field>;
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locked) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const write = (callable: ProfileRequest["callable"], action: string, data: Record<string, unknown>) => submit({ callable, action: { action, ...data } });
    if (kind === "identity") {
      const result = validateLeaderDraft({
        ...emptyLeaderDraft, name: value("name"), active: value("active") === "true",
        officeDeclared: value("office") as LeaderDraft["officeDeclared"], partyDeclared: value("party"),
        uf: value("uf") as LeaderDraft["uf"], municipalityCodeDeclared: value("ibge"), municipalityNameDeclared: value("city"),
      });
      if ("error" in result) return setError(result.error);
      return write("mandatoPolitical", "saveLeader", { fields: result.fields });
    }
    if (kind === "removeNote") return write("mandatoPolitical", "removeLeaderNote", { noteId:entry?.id });
    if (kind === "note") {
      const body = value("body");
      if (!body) return setError("Escreva a anotação antes de salvar.");
      return write("mandatoPolitical", "editLeaderNote", { noteId:entry?.id, body });
    }
    if (kind === "unlink") return write("mandatoPoliticalRelations", "unlinkRelation", { relationId: entry?.id });
    if (kind === "event") {
      const eventId = value("eventId");
      if (!uuid.test(eventId)) return setError("Informe o identificador completo do evento.");
      return write("mandatoPoliticalRelations", "linkEvent", { eventId });
    }
    const subject = value("subject"), body = value("body"), resolution = status === "closed" ? value("resolution") : null;
    if (!subject || !body || status === "closed" && !resolution) return setError("Preencha o assunto, o relato e, se encerrada, a resolução.");
    const common = { subject, body, status };
    if (kind === "visit") return write("mandatoPoliticalRelations", "saveVisit", {
      visitId: entry?.id, fields: { ...common, date: value("date") },
    });
    return write("mandatoPoliticalRelations", "saveDemand", {
      demandId: entry?.id, fields: { ...common, dueOn: value("dueOn") || null, resolution },
    });
  }

  return <dialog ref={dialog} aria-labelledby="leader-edit-title"
    onCancel={event => { event.preventDefault(); if (!busy && !locked) cancel(); }}
    className="atomic-border fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-lg bg-light-surface p-0 text-light-on-surface shadow-soft-premium backdrop:bg-light-on-background/35 backdrop:backdrop-blur-sm dark:bg-dark-surface dark:text-dark-on-surface dark:backdrop:bg-dark-background/70">
    <header className="flex items-center gap-2.5 border-b border-light-outline-variant px-gutter-lg py-gutter-md dark:border-dark-outline-variant">
      <span className="grid size-9 shrink-0 place-items-center rounded bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container"><PencilLine size={20}/></span>
      <div className="min-w-0 flex-1"><h2 id="leader-edit-title" className="font-headline text-title-md">{titles[kind]}</h2>
        <p className={profileMuted + " break-words text-label-sm"}>{[leader.name,leader.municipalityNameDeclared].filter(Boolean).join(" • ")}</p></div>
      <SpatialButton variant="outline" type="button" disabled={busy || locked} aria-label="Fechar modal" onClick={cancel} className="grid size-8 place-items-center rounded hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant"><X size={18}/></SpatialButton>
    </header>
    {notice}
    <form onSubmit={save} autoComplete="off">
      <fieldset disabled={busy || locked} className="grid min-w-0 gap-3 p-gutter-lg disabled:opacity-70">
        {kind === "identity" && <>
          {addInput("name", "Nome completo", leader.name, { required: true, maxLength: 200 })}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field name="active" label="Situação"><select className={profileControl} id="ap03-active" name="active" defaultValue={String(leader.active)}>
              <option value="true">Ativa</option><option value="false">Inativa</option>
            </select></Field>
            <Field name="office" label="Cargo declarado"><select className={profileControl} id="ap03-office" name="office" defaultValue={leader.officeDeclared ?? ""}>
              <option value="">Não declarado</option>
              {Object.entries(offices).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></Field>
            {addInput("party", "Partido declarado", leader.partyDeclared ?? "", { maxLength: 20 })}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field name="uf" label="UF"><select className={profileControl} id="ap03-uf" name="uf" defaultValue={leader.uf ?? ""}>
              <option value="">Não declarada</option>
              {Object.keys(stateCodes).sort().map(uf => <option key={uf}>{uf}</option>)}
            </select></Field>
            {addInput("ibge", "Código IBGE (7 dígitos)", leader.municipalityCodeDeclared ?? "", { maxLength: 7, inputMode: "numeric" })}
            {addInput("city", "Município declarado", leader.municipalityNameDeclared ?? "", { maxLength: 120 })}
          </div>
        </>}
        {kind === "note" && textarea("body", "Anotação", entry?.body)}
        {kind === "removeNote" && <p className="text-body-sm">Remover esta anotação{entry?.hasPhoto ? " e a foto anexada" : ""} do perfil?</p>}
        {(kind === "visit" || kind === "demand") && <>
          {addInput("subject", "Assunto", fields?.subject, { required: true, maxLength: 200 })}
          <div className="grid gap-3 sm:grid-cols-2">
            {kind === "visit" ? addInput("date", "Data da visita", fields?.date ?? "", { type: "date", required: true })
              : addInput("dueOn", "Prazo", fields?.dueOn ?? "", { type: "date" })}
            <Field name="status" label="Situação do registro">
              <select id="ap03-status" name="status" className={profileControl} value={status} onChange={event => setStatus(event.target.value)}>
                {Object.entries(kind === "visit" ? visitLabels : demandLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
          </div>
          {textarea("body", kind === "visit" ? "Descrição" : "Relato", fields?.body)}
          {status === "closed" && textarea("resolution", "Resolução", fields?.resolution ?? "")}
        </>}
        {kind === "event" && addInput("eventId", "Identificador do evento", "", { required: true, maxLength: 36 })}
        {kind === "unlink" && <p className={profileMuted}>A desvinculação será registrada no histórico do perfil.</p>}
      </fieldset>
      {error && <p role="alert" className="text-body-sm">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-light-outline-variant bg-light-surface-variant/50 px-gutter-lg py-gutter-md dark:border-dark-outline-variant dark:bg-dark-surface-variant/50">
        <SpatialButton variant="outline" type="button" disabled={busy || locked} className={profileButton} onClick={cancel}>Cancelar</SpatialButton>
        <SpatialButton variant="primary" type="submit" disabled={busy || locked} className="rounded bg-light-primary px-4 py-2 text-label-sm font-semibold text-light-on-primary shadow-soft-btn dark:bg-dark-primary dark:text-dark-on-primary">{busy ? "Salvando…" : kind === "unlink" ? "Confirmar desvinculação" : kind === "removeNote" ? "Confirmar remoção" : "Salvar"}</SpatialButton>
      </div>
    </form>
  </dialog>;
}
