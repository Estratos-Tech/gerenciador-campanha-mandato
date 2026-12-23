"use client";
import { SpatialButton } from "@/design-system";

import { useCallback, useEffect, useState } from "react";
import { GoogleAuthProvider, reauthenticateWithPopup } from "firebase/auth";
import { GlassPanel, Modal } from "@/components/ui/SpatialPrimitives";
import { BackendCallableError, callCallable } from "@/lib/backend/callables";
import { getFirebaseServices } from "@/lib/firebase";

type ProjectMember = { email: string; roles: string[]; conditionalRoles: string[] };
type ProjectIam = { version: 1; projectId: string; revision: string; actorEmail: string; assignableRoles: string[]; items: ProjectMember[] };
type Edit = { action: "removeProjectMember"; member: ProjectMember } |
  { action: "replaceProjectRole"; member: ProjectMember; fromRole: string; toRole: string };

const roleLabels: Record<string, string> = {
  "roles/owner": "Proprietário",
  "roles/editor": "Editor",
  "roles/viewer": "Leitor",
  "roles/firebase.admin": "Administrador do Firebase",
};
const roleLabel = (role: string) => roleLabels[role] ?? role;

export function ProjectIamPanel({ onUpdated }: { onUpdated: () => Promise<void> }) {
  const [project, setProject] = useState<ProjectIam | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const readProject = useCallback(async () => {
    const data = await callCallable<{ version: 1; action: "listProjectMembers" }, ProjectIam>(
      "mandatoPlatformIam", { version: 1, action: "listProjectMembers" },
    );
    if (data?.version !== 1 || !data.revision || !data.projectId || !Array.isArray(data.items) || !Array.isArray(data.assignableRoles)) {
      throw new Error("O backend não retornou a lista de contas do projeto.");
    }
    setProject(data);
    setNeedsRefresh(false);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await readProject();
    } catch (err) {
      setNeedsRefresh(true);
      setError(err instanceof Error ? err.message : "Não foi possível consultar o IAM do projeto.");
    } finally {
      setBusy(false);
    }
  }, [readProject]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmEdit() {
    if (!edit || !project || busy || needsRefresh) return;
    setBusy(true);
    setError("");
    setMessage("");
    const { auth } = getFirebaseServices();
    const owner = auth?.currentUser;
    let sent = false;
    try {
      if (!owner || !owner.providerData.some(provider => provider.providerId === "google.com")) {
        throw new Error("Entre com a conta Google proprietária vinculada ao seu usuário do Mandato.");
      }
      const provider = new GoogleAuthProvider();
      provider.addScope("https://www.googleapis.com/auth/cloudplatformprojects");
      provider.addScope("https://www.googleapis.com/auth/userinfo.email");
      provider.setCustomParameters({ login_hint: project.actorEmail });
      const reauth = await reauthenticateWithPopup(owner, provider);
      const googleAccessToken = GoogleAuthProvider.credentialFromResult(reauth)?.accessToken;
      if (!googleAccessToken) throw new Error("O Google não retornou a autorização para editar o projeto.");
      sent = true;
      const result = await callCallable<Record<string, unknown>, { version: 1; status: string }>("mandatoPlatformIam", {
        version: 1,
        action: edit.action,
        email: edit.member.email,
        revision: project.revision,
        googleAccessToken,
        ...(edit.action === "replaceProjectRole" ? { fromRole: edit.fromRole, toRole: edit.toRole } : {}),
      });
      if (result?.version !== 1 || result.status !== "completed") throw new Error("O servidor não confirmou a alteração.");
      setEdit(null);
      setMessage(edit.action === "removeProjectMember" ? "Acessos diretos removidos do projeto." : "Papel do projeto atualizado.");
      setNeedsRefresh(true);
      await readProject();
      await onUpdated();
    } catch (err) {
      if (sent) {
        setEdit(null);
        setNeedsRefresh(true);
      }
      const code = (err as { code?: string })?.code;
      const detail = code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request"
        ? "A autorização Google foi cancelada."
        : code === "auth/user-mismatch" ? "Selecione a mesma conta Google proprietária usada no Mandato."
          : err instanceof Error ? err.message : "Não foi possível alterar o IAM.";
      setError(sent && !(err instanceof BackendCallableError && err.code === "aborted")
        ? `${detail} Atualize a lista antes de tentar novamente.` : detail);
    } finally {
      setBusy(false);
    }
  }

  const cloudIamUrl = project ? `https://console.cloud.google.com/iam-admin/iam?project=${encodeURIComponent(project.projectId)}` : null;

  return (
    <GlassPanel className="p-gutter-lg flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-headline text-title-md">Acessos do projeto Google Cloud</h3>
        <SpatialButton variant="outline" type="button" disabled={busy} onClick={() => void load()} className="px-3 py-2 rounded bg-light-surface-variant text-label-sm disabled:opacity-50">
          {project ? "Atualizar contas" : busy ? "Consultando contas…" : "Listar contas do projeto"}
        </SpatialButton>
      </div>
      {cloudIamUrl && (
        <p className="text-body-sm">
          <a href={cloudIamUrl} target="_blank" rel="noreferrer" className="underline">Convidar proprietário no Google Cloud</a>
        </p>
      )}
      {message && <p role="status" className="text-body-sm">{message}</p>}
      {error && !edit && <p role="alert" className="text-body-sm text-light-error">{error}</p>}
      {project?.items.map(member => (
        <article key={member.email} aria-label={member.email} className="rounded atomic-border p-3 flex flex-col gap-2 text-body-sm">
          <p className="break-all font-semibold">{member.email}{member.email === project.actorEmail && " (sua conta)"}</p>
          <ul className="flex flex-col gap-1">
            {member.roles.map(role => (
              <li key={role} className="flex flex-wrap items-center gap-2">
                <span>{roleLabel(role)}</span>
                {member.email !== project.actorEmail && (
                  <SpatialButton variant="ghost"
                    type="button"
                    disabled={busy || needsRefresh}
                    onClick={() => { setError(""); setEdit({ action: "replaceProjectRole", member, fromRole: role, toRole: "" }); }}
                    className="underline disabled:opacity-50"
                  >
                    Trocar papel <span className="sr-only">{roleLabel(role)}</span>
                  </SpatialButton>
                )}
              </li>
            ))}
          </ul>
          {member.conditionalRoles.length > 0 && (
            <p className="text-light-on-surface-variant">Papéis condicionais no Google Cloud · {member.conditionalRoles.map(roleLabel).join(", ")}</p>
          )}
          {member.email !== project.actorEmail && member.roles.length > 0 && (
            <SpatialButton variant="destructive"
              type="button"
              disabled={busy || needsRefresh}
              onClick={() => { setError(""); setEdit({ action: "removeProjectMember", member }); }}
              className="self-start px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container disabled:opacity-50"
            >
              Remover acessos diretos
            </SpatialButton>
          )}
        </article>
      ))}
      {edit && project && (
        <Modal open title={edit.action === "removeProjectMember" ? "Remover acessos diretos do projeto" : "Trocar papel no projeto"} onClose={() => { if (!busy) setEdit(null); }}>
          <div className="flex flex-col gap-3 text-body-sm">
            <p>Conta <strong>{edit.member.email}</strong></p>
            {edit.action === "removeProjectMember" ? (
              <p>Acessos diretos a remover · {edit.member.roles.map(roleLabel).join(", ")}. Acessos condicionais e herdados são gerenciados no Google Cloud.</p>
            ) : (
              <label className="flex flex-col gap-1">
                Substituir {roleLabel(edit.fromRole)} por
                <select
                  value={edit.toRole}
                  disabled={busy}
                  onChange={event => setEdit({ ...edit, toRole: event.target.value })}
                  className="rounded bg-light-surface px-3 py-2 atomic-border"
                >
                  <option value="">Selecione o novo papel</option>
                  {project.assignableRoles.filter(role => role !== edit.fromRole).map(role => (
                    <option key={role} value={role}>{roleLabel(role)}</option>
                  ))}
                </select>
              </label>
            )}
            {error && <p role="alert" className="text-light-error">{error}</p>}
            <SpatialButton variant="primary"
              type="button"
              disabled={busy || (edit.action === "replaceProjectRole" && !edit.toRole)}
              onClick={() => void confirmEdit()}
              className="self-start px-3 py-2 rounded prime-gradient text-light-on-primary disabled:opacity-50"
            >
              {busy ? "Aguardando autorização Google…" : "Autorizar no Google e confirmar"}
            </SpatialButton>
          </div>
        </Modal>
      )}
    </GlassPanel>
  );
}
