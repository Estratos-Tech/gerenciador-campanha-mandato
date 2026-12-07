import { TeamMembersV2 } from "./team-members";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SemanticText } from "@/components/prime/semantic-text";
import { Hero, WorkModal, Empty } from "@/components/prime/contract-workspace";
import {
  mandateAreas,
  type NavigationContextV2,
  type TeamSourceV2,
} from "@/lib/mandato-navigation-v2";
import {
  validMemberV2,
  validReceiptV2,
  validProfile,
  validSummary,
  validPermission,
  validV2List,
  validProfileName,
  v2Object,
  v2Revision,
  profileFailure,
  type ProfileV2,
  type ProfileSummaryV2,
  type PermissionV2,
  type V2Record,
} from "@/lib/mandato-profiles-v2";
export function TeamProfilesV2({
  source,
  context,
  onDenied,
  actorUid,
}: {
  actorUid: string;
  source: TeamSourceV2;
  context: NavigationContextV2;
  onDenied: () => void;
}) {
  const [profiles, setProfiles] = useState<ProfileSummaryV2[]>([]),
    [catalog, setCatalog] = useState<PermissionV2[]>([]),
    [policyRevision, setPolicy] = useState(context.policyRevision),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [tab, setTab] = useState(() =>
      new URLSearchParams(location.search).get("tab") === "members" ||
      !context.effectivePermissionIds.includes("gabinete.perfis.read")
        ? "members"
        : "profiles",
    ),
    [next, setNext] = useState<string | null>(null),
    [selected, setSelected] = useState<{ profile: ProfileV2 | null; origin: HTMLElement } | null>(
      null,
    ),
    [status, setStatus] = useState("active"),
    [notice, setNotice] = useState(""),
    [writing, setWriting] = useState(false),
    [conflicted, setConflicted] = useState(false),
    [pending, setPending] = useState<string | null>(() => {
      try {
        return sessionStorage.getItem(`team-v2-pending:${actorUid}:${context.tenantId}`);
      } catch {
        return null;
      }
    });
  const pendingKind = useRef<"profile" | "member" | null>(null);
  function selectTab(value: string) {
    setTab(value);
    const url = new URL(location.href);
    url.searchParams.set("tab", value);
    history.replaceState(null, "", url);
  }
  const live = useRef(true),
    generation = useRef(0);
  const has = (grant: string) => context.effectivePermissionIds.includes(grant);
  function handleError(e: unknown) {
    const f = profileFailure(e);
    setError(f.message);
    if (f.denied) {
      setProfiles([]);
      setCatalog([]);
      setSelected(null);
      onDenied();
    }
  }
  async function load(cursor?: string) {
    const id = ++generation.current;
    setBusy(true);
    setError("");
    try {
      const value = await source.request({
        version: 2,
        action: "listProfiles",
        status,
        pageSize: 20,
        ...(cursor ? { cursor } : {}),
      });
      if (!live.current || id !== generation.current) return;
      if (!validV2List(value, validSummary)) throw Error();
      let permissions: PermissionV2[] = [],
        token: string | null = null;
      const seen = new Set<string>();
      let catalogRevision: number | null = null;
      do {
        const result = await source.request({
          version: 2,
          action: "listPermissionCatalog",
          pageSize: 50,
          ...(token ? { cursor: token } : {}),
        });
        if (!live.current || id !== generation.current) return;
        if (
          !validV2List(result, validPermission) ||
          (catalogRevision !== null && catalogRevision !== result.policyRevision) ||
          result.policyRevision !== value.policyRevision
        )
          throw Error();
        catalogRevision = result.policyRevision;
        for (const p of result.items) {
          if (seen.has(p.id)) throw Error();
          seen.add(p.id);
          permissions.push(p);
        }
        if (token === result.nextCursor && token !== null) throw Error();
        token = result.nextCursor;
        if (permissions.length > 500) throw Error();
      } while (token);
      setCatalog(permissions);
      setProfiles((previous) => (cursor ? [...previous, ...value.items] : value.items));
      setNext(value.nextCursor);
      setPolicy(value.policyRevision);
      setConflicted(false);
    } catch (e) {
      if (live.current && id === generation.current) handleError(e);
    } finally {
      if (live.current && id === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    live.current = true;
    if (has("gabinete.perfis.read")) void load();
    else setBusy(false);
    return () => {
      live.current = false;
      ++generation.current;
    };
  }, [source, status, context.policyRevision]);
  async function open(profile: ProfileSummaryV2, origin: HTMLElement) {
    setError("");
    try {
      const id = generation.current,
        value = await source.request({ version: 2, action: "getProfile", profileId: profile.id });
      if (!live.current || id !== generation.current) return;
      if (
        !v2Object(value) ||
        value.version !== 2 ||
        !v2Revision(value.policyRevision) ||
        !validProfile(value.profile) ||
        value.profile.id !== profile.id
      )
        throw Error();
      setPolicy(value.policyRevision);
      setConflicted(false);
      setSelected({ profile: value.profile, origin });
    } catch (e) {
      if (live.current) handleError(e);
    }
  }
  async function mutate(input: V2Record) {
    if (writing || pending) return;
    const operationId = crypto.randomUUID();
    pendingKind.current = input.action === "assignProfiles" ? "member" : "profile";
    setWriting(true);
    setPending(operationId);
    try {
      sessionStorage.setItem(`team-v2-pending:${actorUid}:${context.tenantId}`, operationId);
    } catch {}
    setError("");
    setNotice("");
    try {
      const result = await source.request({
        version: 2,
        ...input,
        action: String(input.action),
        operationId,
        expectedPolicyRevision: input.expectedPolicyRevision ?? policyRevision,
      });
      if (
        !v2Object(result) ||
        result.version !== 2 ||
        result.operationId !== operationId ||
        result.status !== "completed" ||
        typeof result.resourceId !== "string" ||
        !result.resourceId ||
        (input.profileId !== undefined && result.resourceId !== input.profileId) ||
        (input.uid !== undefined && result.resourceId !== input.uid) ||
        !v2Revision(result.revision) ||
        !v2Revision(result.policyRevision)
      )
        throw Error();
      try {
        sessionStorage.removeItem(`team-v2-pending:${actorUid}:${context.tenantId}`);
      } catch {}
      if (!live.current) return;
      setPending(null);
      setPolicy(result.policyRevision);
      setSelected(null);
      setNotice(
        "Alteração confirmada. A política e os membros que usam este perfil serão revalidados.",
      );
      if (has("gabinete.perfis.read")) await load();
      window.dispatchEvent(new Event("prime:authorization-denied"));
    } catch (e) {
      const f = profileFailure(e);
      if (!f.uncertain) {
        try {
          sessionStorage.removeItem(`team-v2-pending:${actorUid}:${context.tenantId}`);
        } catch {}
      }
      if (!live.current) return;
      if (!f.uncertain) setPending(null);
      if (f.conflict) setConflicted(true);
      handleError(e);
      if (f.uncertain) {
        setPending(operationId);
        try {
          sessionStorage.setItem(`team-v2-pending:${actorUid}:${context.tenantId}`, operationId);
        } catch {}
      }
    } finally {
      if (live.current) setWriting(false);
    }
  }
  async function inspect() {
    if (!pending || writing) return;
    const operationId = pending.toLowerCase();
    setWriting(true);
    setError("");
    try {
      const r = await source.request({ version: 2, action: "inspectOperation", operationId });
      if (!live.current) return;
      if (
        v2Object(r) &&
        r.version === 2 &&
        r.operationId === operationId &&
        r.status === "unknown"
      ) {
        setNotice(
          "Recibo ainda desconhecido. O mesmo UUID permanece pendente; nenhuma gravação será repetida.",
        );
        return;
      }
      if (!validReceiptV2(r, operationId)) throw Error();
      let reread = false;
      if (pendingKind.current === "member") {
        const m = await source.request({ version: 2, action: "getMember", uid: r.resourceId });
        if (
          !v2Object(m) ||
          m.version !== 2 ||
          !validMemberV2(m.member) ||
          m.member.uid !== r.resourceId ||
          m.member.revision < r.revision ||
          !v2Revision(m.policyRevision) ||
          m.policyRevision < r.policyRevision
        )
          throw Error();
        reread = true;
      } else if (pendingKind.current === "profile") {
        const p = await source.request({
          version: 2,
          action: "getProfile",
          profileId: r.resourceId,
        });
        if (
          !v2Object(p) ||
          p.version !== 2 ||
          !validProfile(p.profile) ||
          p.profile.id !== r.resourceId ||
          p.profile.revision < r.revision ||
          !v2Revision(p.policyRevision) ||
          p.policyRevision < r.policyRevision
        )
          throw Error();
        reread = true;
      } else {
        // Only UUID survives reload. Read authorized collections to identify the current resource.
        if (has("gabinete.equipe.read")) {
          let cursor: string | null = null;
          const cursors = new Set<string>();
          let generation: number | null = null;
          do {
            const m = await source.request({
              version: 2,
              action: "listMembers",
              pageSize: 50,
              ...(cursor ? { cursor } : {}),
            });
            if (
              !validV2List(m, validMemberV2) ||
              (generation !== null && generation !== m.policyRevision)
            )
              throw Error();
            generation = m.policyRevision;
            if (m.items.some((m) => m.uid === r.resourceId)) {
              const current = await source.request({
                version: 2,
                action: "getMember",
                uid: r.resourceId,
              });
              if (
                !v2Object(current) ||
                !validMemberV2(current.member) ||
                current.member.uid !== r.resourceId ||
                current.member.revision < r.revision ||
                !v2Revision(current.policyRevision) ||
                current.policyRevision < r.policyRevision
              )
                throw Error();
              reread = true;
              break;
            }
            cursor = m.nextCursor;
            if (cursor && cursors.has(cursor)) throw Error();
            if (cursor) cursors.add(cursor);
          } while (cursor);
        }
        if (has("gabinete.perfis.read")) {
          try {
            const p = await source.request({
              version: 2,
              action: "getProfile",
              profileId: r.resourceId,
            });
            if (
              !v2Object(p) ||
              p.version !== 2 ||
              !validProfile(p.profile) ||
              p.profile.id !== r.resourceId ||
              p.profile.revision < r.revision ||
              !v2Revision(p.policyRevision) ||
              p.policyRevision < r.policyRevision
            )
              throw Error();
            reread = true;
          } catch (e) {
            if (!v2Object(e) || !["not-found", "functions/not-found"].includes(String(e.code)))
              throw e;
          }
        }
      }
      if (!reread) throw Error();
      if (!live.current) return;
      if (has("gabinete.perfis.read")) await load();
      if (!live.current) return;
      sessionStorage.removeItem(`team-v2-pending:${actorUid}:${context.tenantId}`);
      setPending(null);
      setSelected(null);
      pendingKind.current = null;
      setNotice(
        "Recibo histórico confirmado e recurso atual relido. Novas alterações usam a revisão vigente.",
      );
      window.dispatchEvent(new Event("prime:authorization-denied"));
    } catch (e) {
      if (live.current) handleError(e);
    } finally {
      if (live.current) setWriting(false);
    }
  }
  const canInspect = [
    "gabinete.perfis.create",
    "gabinete.perfis.update",
    "gabinete.perfis.archive",
    "gabinete.perfis.assign",
  ].some(has);
  const receiptControls = pending && (
    <>
      {!canInspect && <p>Você não possui permissão atual para consultar este recibo.</p>}
      <p>Gravação pendente. Concilie o UUID original antes de outra alteração.</p>
      <Button
        className="mp-console-secondary"
        disabled={writing || !canInspect}
        onClick={() => void inspect()}
      >
        Consultar recibo v2
      </Button>
    </>
  );
  return (
    <>
      <Hero
        eyebrow="Gestão do Gabinete · Equipe e permissões"
        title="Pessoas, perfis e responsabilidades."
        action={
          has("gabinete.perfis.read") &&
          has("gabinete.perfis.create") && (
            <Button
              className="mp-console-primary"
              disabled={busy || writing || !!pending || conflicted}
              onClick={(e) => setSelected({ profile: null, origin: e.currentTarget })}
            >
              Criar perfil
            </Button>
          )
        }
      >
        Cada perfil reúne ações registradas. A combinação dos perfis ativos define as capacidades do
        assessor.
      </Hero>
      <div className="mp-work-tabs" role="group" aria-label="Gestão de acessos">
        {has("gabinete.perfis.read") && (
          <Button
            className="mp-console-secondary"
            aria-pressed={tab === "profiles"}
            onClick={() => selectTab("profiles")}
          >
            Perfis do gabinete
          </Button>
        )}
        {has("gabinete.equipe.read") && (
          <Button
            className="mp-console-secondary"
            aria-pressed={tab === "members"}
            onClick={() => selectTab("members")}
          >
            Equipe e atribuições
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {pending && (
        <section className="mp-console-panel mp-work-section">
          <h2>Gravação sem confirmação</h2>
          <p>
            A consulta usa o UUID original. Resultado desconhecido ou erro mantém a pendência, sem
            repetir a mutação.
          </p>
          <p>
            Operação: <code>{pending}</code>
          </p>
          {receiptControls}
        </section>
      )}
      {error && (
        <p role="alert" className="mp-console-error">
          {error}
        </p>
      )}
      {busy && <p role="status">Carregando perfis e catálogo…</p>}
      {tab === "members" ? (
        <TeamMembersV2
          source={source}
          context={context}
          actorUid={actorUid}
          locked={writing || !!pending}
          writing={writing}
          conflicted={conflicted}
          feedback={error}
          receiptControls={receiptControls}
          onMutation={mutate}
          onError={handleError}
          onFresh={() => {
            setConflicted(false);
            setError("");
          }}
        />
      ) : !has("gabinete.perfis.read") ? (
        <Empty title="Perfis protegidos">Consultar perfis exige permissão própria.</Empty>
      ) : (
        <>
          <div className="mp-work-toolbar">
            <label className="mp-console-field">
              Estado dos perfis
              <select
                aria-label="Estado dos perfis"
                value={status}
                disabled={busy || writing}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Ativos</option>
                <option value="archived">Arquivados</option>
              </select>
            </label>
            <Button
              className="mp-console-secondary"
              disabled={busy || writing}
              onClick={() => void load()}
            >
              Atualizar perfis
            </Button>
          </div>
          <div className="mp-work-grid">
            {profiles.map((p) => (
              <article className="mp-console-panel mp-work-card" key={p.id}>
                <SemanticText tone={p.kind === "system" ? "information" : "neutral"}>
                  {p.kind === "system" ? "Perfil de sistema · protegido" : "Perfil personalizado"}
                </SemanticText>
                <h2>{p.name}</h2>
                <p>
                  {p.status === "active" ? "Ativo" : "Arquivado"} · revisão {p.revision}
                </p>
                <Button
                  className="mp-console-secondary"
                  disabled={writing}
                  onClick={(e) => void open(p, e.currentTarget)}
                >
                  Abrir perfil {p.name}
                </Button>
              </article>
            ))}
          </div>
          {!busy && !error && !profiles.length && (
            <Empty title="Nenhum perfil neste recorte">
              Crie um perfil personalizado ou escolha outro estado.
            </Empty>
          )}
          {next && (
            <Button disabled={busy} onClick={() => void load(next)}>
              Carregar mais perfis
            </Button>
          )}
        </>
      )}
      {selected && (
        <WorkModal
          canClose={!writing}
          title={selected.profile ? selected.profile.name : "Criar perfil personalizado"}
          description="Nome livre, ações registradas e delegação limitada às capacidades do gestor. Alterações afetam os membros vinculados ao perfil."
          origin={selected.origin}
          onClose={() => {
            if (!writing) setSelected(null);
          }}
        >
          {error && (
            <p className="mp-console-error" role="alert">
              {error}
            </p>
          )}
          {receiptControls}
          <ProfileEditor
            key={selected.profile?.id ?? "new"}
            profile={selected.profile}
            catalog={catalog}
            has={has}
            locked={writing || !!pending || conflicted}
            onSave={mutate}
          />
        </WorkModal>
      )}
    </>
  );
}
function ProfileEditor({
  profile,
  catalog,
  has,
  locked,
  onSave,
}: {
  profile: ProfileV2 | null;
  catalog: PermissionV2[];
  has: (g: string) => boolean;
  locked: boolean;
  onSave: (input: V2Record) => Promise<void>;
}) {
  const [name, setName] = useState(profile?.name ?? ""),
    [permissionIds, setPermissions] = useState(profile?.permissionIds ?? []),
    [confirm, setConfirm] = useState(false);
  const existingAllowed =
    !profile ||
    profile.permissionIds.every((id) => catalog.some((p) => p.id === id && p.delegable));
  const editable =
    (!profile || (profile.kind === "custom" && profile.status === "active" && existingAllowed)) &&
    has(profile ? "gabinete.perfis.update" : "gabinete.perfis.create");
  const archivable =
    !!profile &&
    profile.kind === "custom" &&
    profile.status === "active" &&
    existingAllowed &&
    has("gabinete.perfis.archive");
  return (
    <>
      <p className="mp-field-hint">
        {profile
          ? `Revisão do perfil: ${profile.revision}`
          : "Novo perfil · revisão atribuída pelo servidor"}
      </p>
      <form
        className="mp-work-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!editable || !validProfileName(name)) return;
          void onSave({
            action: profile ? "updateProfile" : "createProfile",
            ...(profile ? { profileId: profile.id, expectedRevision: profile.revision } : {}),
            name: name.trim().normalize("NFC"),
            permissionIds: [...permissionIds].sort(),
          });
        }}
      >
        <fieldset className="mp-work-form" disabled={locked || !editable}>
          <label>
            Nome do perfil
            <Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="mp-field-hint">
            O nome não concede acesso. É permitido criar um perfil sem ações.
          </p>
          {mandateAreas.map((area) => (
            <section className="mp-work-section" key={area.id}>
              <h2>{area.label}</h2>
              <div className="mp-permission-matrix">
                {catalog
                  .filter((p) => p.areaId === area.id)
                  .map((p) => (
                    <label key={p.id}>
                      <input
                        type="checkbox"
                        checked={permissionIds.includes(p.id)}
                        disabled={locked || !editable || !p.delegable}
                        onChange={(e) =>
                          setPermissions((ids) =>
                            e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                          )
                        }
                      />
                      <span>
                        {p.label}
                        <small>
                          {p.resource}
                          {!p.delegable ? " · não delegável neste contexto" : ""}
                        </small>
                      </span>
                    </label>
                  ))}
              </div>
            </section>
          ))}
        </fieldset>
        {editable && (
          <Button
            type="submit"
            className="mp-console-primary"
            disabled={locked || !validProfileName(name)}
          >
            Salvar perfil
          </Button>
        )}
      </form>
      {profile?.kind === "system" && (
        <p className="mp-field-hint">
          Perfil de sistema protegido. Edição e arquivo indisponíveis.
        </p>
      )}
      {profile && !existingAllowed && (
        <p className="mp-field-hint">
          Você não pode delegar todas as ações deste perfil; edição e arquivo permanecem
          indisponíveis.
        </p>
      )}
      {archivable && (
        <section className="mp-work-section">
          <h2>Arquivar perfil</h2>
          <p>
            Somente após remover membros ativos e convites pendentes válidos. O servidor verifica
            uso, revisão e proteção do último gestor.
          </p>
          <label>
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
              disabled={locked}
            />
            Confirmo o pedido de arquivo
          </label>
          <Button
            className="mp-console-secondary"
            disabled={locked || !confirm}
            onClick={() =>
              void onSave({
                action: "archiveProfile",
                profileId: profile!.id,
                expectedRevision: profile!.revision,
              })
            }
          >
            Arquivar perfil
          </Button>
        </section>
      )}
    </>
  );
}
