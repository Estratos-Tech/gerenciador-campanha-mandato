import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { WorkModal, Empty } from "@/components/prime/contract-workspace";
import type { TeamSourceV2, NavigationContextV2 } from "@/lib/mandato-navigation-v2";
import {
  validMemberV2,
  validSummary,
  validV2List,
  v2Object,
  v2Revision,
  profileFailure,
  type TeamMemberV2,
  type ProfileSummaryV2,
  type V2Record,
} from "@/lib/mandato-profiles-v2";
export function TeamMembersV2({
  source,
  context,
  actorUid,
  locked,
  writing,
  conflicted,
  feedback,
  receiptControls,
  onMutation,
  onError,
  onFresh,
}: {
  source: TeamSourceV2;
  context: NavigationContextV2;
  actorUid: string;
  locked: boolean;
  writing: boolean;
  conflicted: boolean;
  feedback: string;
  receiptControls: ReactNode;
  onMutation: (q: V2Record) => Promise<void>;
  onError: (e: unknown) => void;
  onFresh: () => void;
}) {
  const [members, setMembers] = useState<TeamMemberV2[]>([]),
    [active, setActive] = useState("all"),
    [policy, setPolicy] = useState<number | null>(null),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<{ uid: string; origin: HTMLElement } | null>(null),
    generation = useRef(0),
    live = useRef(true);
  const read = context.effectivePermissionIds.includes("gabinete.equipe.read"),
    assign = context.effectivePermissionIds.includes("gabinete.perfis.assign");
  async function load(cursor?: string) {
    const id = ++generation.current;
    setBusy(true);
    setError("");
    if (!cursor) {
      setMembers([]);
      setNext(null);
    }
    try {
      const v = await source.request({
        version: 2,
        action: "listMembers",
        pageSize: 20,
        ...(active === "all" ? {} : { active: active === "active" }),
        ...(cursor ? { cursor } : {}),
      });
      if (!live.current || id !== generation.current) return;
      if (
        !validV2List(v, validMemberV2) ||
        new Set(v.items.map((m) => m.uid)).size !== v.items.length
      )
        throw Error();
      if (cursor && v.policyRevision !== policy) throw Object.assign(Error(), { code: "aborted" });
      setMembers((rows) => (cursor ? [...rows, ...v.items] : v.items));
      setPolicy(v.policyRevision);
      setNext(v.nextCursor);
    } catch (e) {
      if (!live.current || id !== generation.current) return;
      const f = profileFailure(e);
      setError(f.message);
      setMembers([]);
      setNext(null);
      if (f.denied) onError(e);
    } finally {
      if (live.current && id === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    live.current = true;
    if (read) void load();
    else setBusy(false);
    return () => {
      live.current = false;
      ++generation.current;
    };
  }, [source, active, context.policyRevision, read]);
  if (!read)
    return (
      <Empty title="Equipe protegida">
        Consultar membros exige gabinete.equipe.read. A permissão de atribuir perfis não substitui
        essa leitura.
      </Empty>
    );
  return (
    <>
      <div className="mp-work-toolbar">
        <label className="mp-console-field">
          Estado dos membros
          <select
            aria-label="Estado dos membros"
            value={active}
            disabled={busy}
            onChange={(e) => setActive(e.target.value)}
          >
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </select>
        </label>
        <Button className="mp-console-secondary" disabled={busy} onClick={() => void load()}>
          Atualizar equipe
        </Button>
      </div>
      {busy && <p role="status">Carregando equipe…</p>}
      {error && (
        <p role="alert" className="mp-console-error">
          {error}
        </p>
      )}
      <div className="mp-work-grid">
        {members.map((m) => (
          <article className="mp-console-panel mp-work-card" key={m.uid}>
            <h2>{m.displayName}</h2>
            <p>
              {m.active ? "Ativo" : "Inativo"} · {m.profileIds.length} perfis vinculados · revisão{" "}
              {m.revision}
            </p>
            {m.uid === actorUid && <p>Seu próprio cadastro · atribuições protegidas</p>}
            <Button
              className="mp-console-secondary"
              onClick={(e) => setSelected({ uid: m.uid, origin: e.currentTarget })}
            >
              Ver membro {m.displayName}
            </Button>
          </article>
        ))}
      </div>
      {!busy && !error && !members.length && (
        <Empty title="Nenhum membro neste recorte">Confira o filtro de atividade.</Empty>
      )}
      {next && (
        <Button disabled={busy} onClick={() => void load(next)}>
          Carregar mais membros
        </Button>
      )}
      {selected && (
        <WorkModal
          title="Perfis do membro"
          description="A atribuição substitui o conjunto de perfis, preservando os perfis atuais que você não pode delegar. Não cria conta nem altera o vínculo do gabinete."
          origin={selected.origin}
          canClose={!writing}
          onClose={() => setSelected(null)}
        >
          <MemberEditor
            key={selected.uid}
            uid={selected.uid}
            source={source}
            actorUid={actorUid}
            assign={assign}
            locked={locked}
            onMutation={onMutation}
            onError={onError}
            onFresh={onFresh}
            conflicted={conflicted}
          />
          {feedback && (
            <p className="mp-console-error" role="alert">
              {feedback}
            </p>
          )}
          {receiptControls}
        </WorkModal>
      )}
    </>
  );
}
function MemberEditor({
  uid,
  source,
  actorUid,
  assign,
  locked,
  onMutation,
  onError,
  onFresh,
  conflicted,
}: {
  uid: string;
  source: TeamSourceV2;
  actorUid: string;
  assign: boolean;
  locked: boolean;
  conflicted: boolean;
  onMutation: (q: V2Record) => Promise<void>;
  onError: (e: unknown) => void;
  onFresh: () => void;
}) {
  const [member, setMember] = useState<TeamMemberV2 | null>(null),
    [choices, setChoices] = useState<ProfileSummaryV2[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [policy, setPolicy] = useState<number | null>(null),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    generation = useRef(0),
    live = useRef(true);
  async function read(cursor?: string) {
    const id = ++generation.current;
    setBusy(true);
    setError("");
    if (!cursor) {
      setMember(null);
      setChoices([]);
      setNext(null);
    }
    try {
      if (cursor) {
        const v = await source.request({
          version: 2,
          action: "listAssignableProfiles",
          pageSize: 50,
          cursor,
        });
        if (!live.current || id !== generation.current) return;
        if (
          !validV2List(v, validSummary) ||
          v.items.some((p) => p.status !== "active") ||
          v.policyRevision !== policy
        )
          throw Object.assign(Error(), { code: "aborted" });
        setChoices((c) => [...c, ...v.items]);
        setNext(v.nextCursor);
        return;
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        const v = await source.request({ version: 2, action: "getMember", uid });
        if (!live.current || id !== generation.current) return;
        if (
          !v2Object(v) ||
          v.version !== 2 ||
          !v2Revision(v.policyRevision) ||
          !validMemberV2(v.member) ||
          v.member.uid !== uid
        )
          throw Error();
        if (!assign || !v.member.active || uid === actorUid) {
          setMember(v.member);
          setSelected(v.member.profileIds);
          setPolicy(v.policyRevision);
          onFresh();
          return;
        }
        const p = await source.request({
          version: 2,
          action: "listAssignableProfiles",
          pageSize: 50,
        });
        if (!live.current || id !== generation.current) return;
        if (
          !validV2List(p, validSummary) ||
          p.items.some((p) => p.status !== "active") ||
          new Set(p.items.map((p) => p.id)).size !== p.items.length
        )
          throw Error();
        if (p.policyRevision !== v.policyRevision) {
          if (attempt === 0) continue;
          throw Object.assign(Error(), { code: "aborted" });
        }
        setMember(v.member);
        setSelected(v.member.profileIds);
        setPolicy(v.policyRevision);
        setChoices(p.items);
        setNext(p.nextCursor);
        onFresh();
        return;
      }
    } catch (e) {
      if (live.current && id === generation.current) {
        const f = profileFailure(e);
        setError(f.message);
        if (f.denied) onError(e);
        if (f.conflict) setMember(null);
      }
    } finally {
      if (live.current && id === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    live.current = true;
    void read();
    return () => {
      live.current = false;
      ++generation.current;
    };
  }, [source, uid]);
  const editable = member?.active && member.uid !== actorUid && assign;
  const preserved = member?.profileIds.filter((id) => !choices.some((p) => p.id === id)) ?? [];
  return (
    <div className="mp-member-editor">
      {busy && <p role="status">Conferindo membro e perfis atribuíveis…</p>}
      {error && (
        <p role="alert" className="mp-console-error">
          {error}
        </p>
      )}
      <Button
        className="mp-console-secondary"
        disabled={busy || locked}
        onClick={() => void read()}
      >
        Reler membro e perfis
      </Button>
      {member && !busy && (
        <>
          <h2>{member.displayName}</h2>
          <p>
            {member.active ? "Membro ativo" : "Membro inativo"} · revisão {member.revision} ·
            política {policy}
          </p>
          {!editable ? (
            <p className="mp-field-hint">
              {!member.active
                ? "Membro inativo: atribuições somente para leitura."
                : member.uid === actorUid
                  ? "Suas próprias atribuições não podem ser alteradas nesta tela."
                  : "Você possui leitura, sem permissão para atribuir perfis."}
            </p>
          ) : (
            <form
              className="mp-work-form"
              onSubmit={(e) => {
                e.preventDefault();
                void onMutation({
                  action: "assignProfiles",
                  uid: member.uid,
                  profileIds: [...new Set([...selected, ...preserved])].sort(),
                  expectedRevision: member.revision,
                  expectedPolicyRevision: policy,
                });
              }}
            >
              <fieldset className="mp-work-form" disabled={locked || busy || !!error}>
                {choices.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={(e) =>
                        setSelected((old) =>
                          e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id),
                        )
                      }
                    />
                    {p.name}
                    {p.kind === "system" ? " · sistema" : ""}
                  </label>
                ))}
                {preserved.map((id, i) => (
                  <label key={id}>
                    <input type="checkbox" checked disabled />
                    Perfil atual {i + 1} · preservado, fora da seleção delegável carregada
                  </label>
                ))}
              </fieldset>
              {next && (
                <Button disabled={busy || locked} onClick={() => void read(next)}>
                  Carregar mais perfis atribuíveis
                </Button>
              )}
              <Button
                className="mp-console-primary"
                type="submit"
                disabled={locked || conflicted || busy || !!error}
              >
                Salvar atribuição
              </Button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
