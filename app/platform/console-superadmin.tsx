import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  FileCheck2,
  Inbox,
  LoaderCircle,
  Mail,
  Pause,
  Plus,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { releaseControlSpring, releaseKeyboardSpring } from "@/components/prime/motion";
import { ConsoleTemplate } from "@/components/prime/console-template";
import { usePrimeTheme } from "@/components/prime/use-prime-theme";
import { SupportAccessPanel } from "./support-access-panel";
import { validateMandatoAccess } from "@/lib/mandato-session";
import type { MandatoAccessContext } from "@/lib/mandato-access-contract";
import {
  invitationLabels,
  officeLabels,
  operationIdPattern,
  platformError,
  validMutationReceipt,
  validatePlatformPage,
  type ActivationDetail,
  type ActivationMutation,
  type InspectionReceipt,
  type MutationReceipt,
  type OfficialIdentityOption,
  type OfficeStatus,
  type PlatformConsoleSource,
  type PlatformOffice,
  type PlatformPage,
} from "@/lib/mandato-platform-design";

type Modal = "detail" | "create" | "reissue" | "revoke" | "cancelTenant" | "result" | "inspect" | null;
const formatDate = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
function StatusBadge({ value, invitation = false }: { value: string; invitation?: boolean }) {
  const label = invitation
    ? invitationLabels[value as keyof typeof invitationLabels]
    : officeLabels[value as OfficeStatus];
  return (
    <span className={`mp-status mp-status-${value}`}>
      <span aria-hidden="true" />
      {label}
    </span>
  );
}
function Feedback({ children }: { children: ReactNode }) {
  return (
    <p className="mp-console-error" role="alert">
      {children}
    </p>
  );
}

function IdentityField({
  source,
  onSourceChange,
  options,
  busy,
  selectedId,
  onChange,
  error,
  onRetry,
}: {
  source: "camara" | "senado";
  onSourceChange: (source: "camara" | "senado") => void;
  options: OfficialIdentityOption[];
  busy: boolean;
  selectedId: string;
  onChange: (id: string) => void;
  error: string;
  onRetry: () => void;
}) {
  return (
    <>
      <div className="mp-console-field">
        <Label htmlFor="mp-identity-source">Fonte parlamentar</Label>
        <select
          id="mp-identity-source"
          value={source}
          onChange={(e) => onSourceChange(e.target.value as "camara" | "senado")}
        >
          <option value="camara">Câmara dos Deputados</option>
          <option value="senado">Senado Federal</option>
        </select>
      </div>
      <div className="mp-console-field">
        <Label htmlFor="mp-identity">Parlamentar</Label>
        <select
          id="mp-identity"
          value={selectedId}
          required
          disabled={busy || !!error}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{busy ? "Carregando catálogo…" : "Selecione no catálogo"}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} · {option.uf.toUpperCase()} · {option.party}
            </option>
          ))}
        </select>
        <p className="mp-field-hint">
          A identidade é validada na fonte oficial.
        </p>
      </div>
      {error && (
        <>
          <Feedback>{error}</Feedback>
          <Button
            variant="outline"
            className="mp-console-secondary"
            type="button"
            onClick={onRetry}
          >
            Recarregar catálogo
          </Button>
        </>
      )}
    </>
  );
}

/** C02 platform console. Access is validated before the live source can load data. */
export function ConsoleSuperadmin({
  source,
  access,
  uid,
  onSignOut = () => {},
}: {
  source: PlatformConsoleSource;
  access: MandatoAccessContext | null;
  uid: string | null;
  onSignOut?: () => void;
}) {
  const { theme, changeTheme } = usePrimeTheme();
  const valid = uid && validateMandatoAccess(access, uid);
  const platform = valid && valid.platformAdmin && valid.capabilities.includes("platform.enter");
  return (
    <ConsoleTemplate
      theme={theme}
      onThemeChange={changeTheme}
      navigationPaths={platform ? ["/administracao-plataforma"] : []}
      operationalContext={{ workspaceLabel: "Administração da plataforma", onSignOut }}
    >
      {platform ? (
        <>
          <AuthorizedConsole key={uid} source={source} theme={theme} />
          <div className="mx-auto mt-6 w-full max-w-[1480px] px-4 sm:px-7 lg:px-9">
            <SupportAccessPanel />
          </div>
        </>
      ) : (
        <section className="mp-console-panel mp-console-empty">
          <ShieldCheck aria-hidden="true" />
          <h1>Acesso restrito à plataforma</h1>
          <p>
            Entre com uma conta autorizada de administrador da plataforma para consultar os
            gabinetes.
          </p>
        </section>
      )}
    </ConsoleTemplate>
  );
}

function AuthorizedConsole({
  source,
  theme,
}: {
  source: PlatformConsoleSource;
  theme: "light" | "dark";
}) {
  const [status, setStatus] = useState<OfficeStatus | undefined>();
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [page, setPage] = useState<PlatformPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [denied, setDenied] = useState("");
  const [modal, setModalState] = useState<Modal>(null);
  const modalOrigin = useRef<HTMLElement | null>(null);
  function setModal(next: Modal) {
    // Preserve the original trigger across steps within the same dialog.
    if (!modal && next) modalOrigin.current = document.activeElement instanceof HTMLElement
      ? document.activeElement : null;
    setModalState(next);
  }
  const positionMotionOrigin = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const trigger = modalOrigin.current;
    const rect = trigger?.isConnected ? trigger.getBoundingClientRect() : null;
    const x = rect ? rect.left + rect.width / 2 - window.innerWidth / 2 : 0;
    const y = rect ? rect.top + rect.height / 2 - window.innerHeight / 2 : 0;
    node.style.setProperty("--mp-origin-x", `calc(50% ${x < 0 ? "-" : "+"} ${Math.abs(x)}px)`);
    node.style.setProperty("--mp-origin-y", `calc(50% ${y < 0 ? "-" : "+"} ${Math.abs(y)}px)`);
    // Sublinear distance response: a large panel settles more slowly than a toggle.
    node.style.setProperty("--mp-panel-duration", `${Math.round(Math.min(360, 240 + Math.sqrt(Math.hypot(x, y)) * 4))}ms`);
  }, []);
  const [closing, setClosing] = useState(false);
  const [selected, setSelected] = useState<PlatformOffice | null>(null);
  const [detail, setDetail] = useState<ActivationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<MutationReceipt | null>(null);
  const [copyState, setCopyState] = useState("");
  const [operation, setOperation] = useState<string | null>(null);
  const [inspection, setInspection] = useState<InspectionReceipt | null>(null);
  const [inspectId, setInspectId] = useState("");
  const [identitySource, setIdentitySource] = useState<"camara" | "senado">("camara");
  const [catalog, setCatalog] = useState<OfficialIdentityOption[]>([]);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [identityId, setIdentityId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [hours, setHours] = useState(48);
  const [review, setReview] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!modal || closing) return;
    const frame = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [modal, closing]);
  const alive = useRef(true),
    detailSequence = useRef(0),
    mutationLock = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      ++detailSequence.current;
    };
  }, []);

  function handleFailure(value: unknown) {
    const failure = platformError(value);
    if (failure.accessDenied) {
      setDenied(failure.message);
      setPage(null);
      setDetail(null);
      setReceipt(null);
      setRecipient("");
      setCatalog([]);
      setOperation(null);
      setInspection(null);
      setModal(null);
    }
    return failure;
  }
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setListError("");
    setPage(null);
    source
      .listTenants({
        version: 1,
        action: "listTenants",
        pageSize: 5,
        ...(status ? { status } : {}),
        ...(cursors[cursors.length - 1]
          ? { cursor: cursors[cursors.length - 1] }
          : {}),
      })
      .then((result) => {
        if (cancelled || !alive.current) return;
        if (!validatePlatformPage(result)) throw Error("Invalid platform projection");
        setPage(result);
      })
      .catch((value) => {
        if (!cancelled && alive.current) setListError(handleFailure(value).message);
      })
      .finally(() => {
        if (!cancelled && alive.current) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, status, cursors, refresh]);

  useEffect(() => {
    if (modal !== "create" || closing) return;
    let cancelled = false;
    setCatalogBusy(true);
    setCatalogError("");
    setCatalog([]);
    source
      .loadIdentityCatalog(identitySource)
      .then((options) => {
        if (!cancelled && alive.current) setCatalog(options);
      })
      .catch((value) => {
        if (!cancelled && alive.current) setCatalogError(handleFailure(value).message);
      })
      .finally(() => {
        if (!cancelled && alive.current) setCatalogBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, identitySource, catalogAttempt, modal, closing]);

  function closeModal() {
    if (mutationLock.current) return;
    ++detailSequence.current;
    setClosing(true);
  }
  function completeClose() {
    // Keep the presented content intact until Base UI finishes the exit transition.
    setModal(null);
    setClosing(false);
    setReceipt(null);
    setCopyState("");
    setError("");
    setInspection(null);
    setRecipient("");
    setIdentityId("");
    setReview(false);
  }
  function openCreate() {
    if (operation) return;
    setModal("create");
    setError("");
    setReview(false);
    setRecipient("");
    setIdentityId("");
    setHours(48);
    setReceipt(null);
  }
  async function loadDetail(office: PlatformOffice) {
    const request = ++detailSequence.current;
    setSelected(office);
    setDetail(null);
    setDetailLoading(true);
    setError("");
    setStatusNotice("");
    setModal("detail");
    setReceipt(null);
    try {
      const value = await source.getTenantActivation({
        version: 1,
        action: "getTenantActivation",
        tenantId: office.id,
      });
      if (!alive.current || request !== detailSequence.current) return;
      if (
        value.tenantId !== office.id ||
        (value.invitation &&
          (!Object.hasOwn(invitationLabels, value.invitation.state) ||
            !Number.isSafeInteger(value.invitation.revision) ||
            value.invitation.revision < 0 ||
            !Number.isFinite(Date.parse(value.invitation.expiresAt))))
      )
        throw Error("Invalid activation detail");
      setDetail(value);
    } catch (value) {
      if (alive.current && request === detailSequence.current)
        setError(handleFailure(value).message);
    } finally {
      if (alive.current && request === detailSequence.current) setDetailLoading(false);
    }
  }
  async function mutate(
    input:
      | Omit<Extract<ActivationMutation, { action: "createActivation" }>, "version" | "operationId">
      | Omit<
          Extract<ActivationMutation, { action: "reissueActivation" }>,
          "version" | "operationId"
        >
      | Omit<
          Extract<ActivationMutation, { action: "revokeInvitation" }>,
          "version" | "operationId"
        >,
  ) {
    if (mutationLock.current || operation) return;
    mutationLock.current = true;
    setBusy(true);
    setError("");
    const operationId = crypto.randomUUID();
    try {
      const result = await source.mutate({
        ...input,
        version: 1,
        operationId,
      } as ActivationMutation);
      if (!alive.current) return;
      if (
        !validMutationReceipt(result, operationId) ||
        (input.action !== "revokeInvitation" && (!result.invitationId || !result.expiresAt))
      )
        throw Error("Unconfirmed receipt");
      setReceipt(result);
      setModal("result");
      setDetail(null);
      setCopyState("");
      setRecipient("");
      setCursors([undefined]);
      setRefresh((n) => n + 1);
    } catch (value) {
      if (!alive.current) return;
      const failure = handleFailure(value);
      if (failure.accessDenied) return;
      const definite = [
        "INVALID_REQUEST",
        "OFFICIAL_IDENTITY_UNAVAILABLE",
        "OFFICIAL_IDENTITY_ALREADY_BOUND",
        "IDENTITY_ALREADY_BOUND",
        "TENANT_UNAVAILABLE",
        "INVITATION_UNAVAILABLE",
        "REVISION_CONFLICT",
        "IDEMPOTENCY_CONFLICT",
        "POLICY_UNAVAILABLE",
      ].includes(failure.reason || "");
      if (definite) setError(failure.message);
      else {
        setOperation(operationId);
        setInspectId(operationId);
        setInspection(null);
        setError("");
        setModal("inspect");
      }
    } finally {
      mutationLock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function changeTenantStatus(nextStatus: "active" | "paused" | "cancelled") {
    if (!selected || mutationLock.current || busy || selected.status === "cancelled") return;
    mutationLock.current = true;
    setBusy(true);
    setError("");
    const operationId = crypto.randomUUID();
    try {
      const result = await source.mutate({
        version: 1,
        action: "setTenantStatus",
        operationId,
        tenantId: selected.id,
        status: nextStatus,
        expectedRevision: selected.revision,
      });
      if (!validMutationReceipt(result, operationId) || result.resourceId !== selected.id)
        throw Error("Unconfirmed tenant status receipt");
      const updated = { ...selected, status: nextStatus, revision: result.revision };
      setSelected(updated);
      setPage(current => current ? { ...current, items: current.items.map(item => item.id === selected.id ? updated : item) } : current);
      setCursors([undefined]);
      setRefresh(n => n + 1);
      setModal("detail");
      setStatusNotice(nextStatus === "cancelled"
        ? "Gabinete cancelado. Os dados e o histórico foram preservados; a identidade parlamentar pode ser usada em um novo cadastro."
        : nextStatus === "paused" ? "Gabinete pausado. O acesso operacional está suspenso." : "Gabinete reativado.");
    } catch (value) {
      if (alive.current) {
        const failure = handleFailure(value);
        if (failure.accessDenied) return;
        const definite = ["INVALID_REQUEST", "TENANT_UNAVAILABLE", "TENANT_STATUS_CONFLICT", "TENANT_CANNOT_BE_CANCELLED", "IDEMPOTENCY_CONFLICT", "POLICY_UNAVAILABLE"].includes(failure.reason || "");
        if (definite) setError(failure.message);
        else {
          setOperation(operationId);
          setInspectId(operationId);
          setInspection(null);
          setError("");
          setModal("inspect");
        }
      }
    } finally {
      mutationLock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function inspect() {
    if (mutationLock.current || !operationIdPattern.test(inspectId)) return;
    mutationLock.current = true;
    setBusy(true);
    setError("");
    setInspection(null);
    const id = inspectId.toLowerCase();
    try {
      const result = await source.inspectOperation({
        version: 1,
        action: "inspectOperation",
        operationId: id,
      });
      if (!alive.current) return;
      if (
        result.version !== 1 ||
        result.operationId !== id ||
        !["completed", "unknown"].includes(result.status) ||
        (result.status === "completed" &&
          (!validMutationReceipt(result, id) ||
            (result.invitationState !== undefined && !Object.hasOwn(invitationLabels, result.invitationState))))
      )
        throw Error("Unconfirmed inspection");
      // An inspection can never recover or expose an invitation token.
      setInspection(
        result.status === "unknown"
          ? { version: 1, operationId: id, status: "unknown" }
          : {
              version: 1,
              operationId: id,
              status: "completed",
              resourceId: result.resourceId,
              revision: result.revision,
              invitationId: result.invitationId,
              expiresAt: result.expiresAt,
              ...(result.invitationState ? { invitationState: result.invitationState } : {}),
            },
      );
      if (result.status === "completed") {
        if (operation === id) setOperation(null);
        setCursors([undefined]);
        setRefresh((n) => n + 1);
      }
    } catch (value) {
      if (alive.current) setError(handleFailure(value).message);
    } finally {
      mutationLock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function copyLink() {
    if (closing || !receipt?.token) return;
    const request = detailSequence.current;
    try {
      await navigator.clipboard.writeText(
        `${location.origin}/ativar-mandato#convite=${receipt.token}`,
      );
      if (alive.current && request === detailSequence.current)
        setCopyState("Link copiado. Compartilhe somente com o responsável convidado.");
    } catch {
      if (alive.current && request === detailSequence.current) setCopyState("Não foi possível copiar o link. Tente novamente.");
    }
  }
  const identity = catalog.find((item) => item.id === identityId);
  const currentInvite = detail?.invitation;
  const canReissue =
    selected?.status === "onboarding" && currentInvite && currentInvite.state !== "accepted";
  const panelTitle =
    modal === "create"
      ? review
        ? "Confira o convite"
        : "Um novo gabinete"
      : modal === "reissue"
        ? "Reemitir convite"
        : modal === "revoke"
          ? "Revogar este convite?"
        : modal === "cancelTenant"
          ? "Cancelar gabinete?"
          : modal === "result"
            ? receipt?.invitationId
              ? "Convite criado com cuidado."
              : "Operação concluída."
            : modal === "inspect"
              ? "Consultar resultado"
              : "Detalhes do gabinete";

  if (denied)
    return (
      <section className="mp-console-panel mp-console-empty">
        <ShieldCheck aria-hidden="true" />
        <h1>Acesso indisponível</h1>
        <Feedback>{denied}</Feedback>
      </section>
    );
  return (
    <>
      <header className="mp-console-intro">
        <div>
          <p className="mp-eyebrow">Console Superadmin</p>
          <h1>
            Gabinetes da plataforma<span>.</span>
          </h1>
          <p>Acompanhe cada começo. Conecte novos mandatos.</p>
        </div>
        <Button className="mp-console-primary" onClick={openCreate} disabled={!!operation}>
          <Plus aria-hidden="true" />
          Novo gabinete
        </Button>
      </header>
      <section className="mp-console-hero mp-console-panel">
        <div>
          <span className="mp-hero-pill">
            <Sparkles aria-hidden="true" />
            Gestão que aproxima
          </span>
          <h2>
            Um novo gabinete.
            <br />
            <em>Um novo começo.</em>
          </h2>
          <p>
            Convide o responsável e acompanhe a ativação,
            <br className="mp-desktop-break" /> do primeiro link ao gabinete pronto para atuar.
          </p>
        </div>
        <div className="mp-console-orbit" aria-hidden="true">
          <div className="mp-orbit-ring" />
          <div className="mp-orbit-ring mp-orbit-ring-two" />
          <div className="mp-orbit-sphere" />
          <span className="mp-orbit-point" />
        </div>
      </section>
      {operation && (
        <div className="mp-operation-banner" role="status">
          <Clock3 aria-hidden="true" />
          <p>
            <strong>Uma operação aguarda confirmação.</strong>
            <span>Consulte o resultado antes de criar outro convite.</span>
          </p>
          <Button
            className="mp-console-secondary"
            onClick={() => {
              setInspectId(operation);
              setInspection(null);
              setError("");
              setModal("inspect");
            }}
          >
            Consultar resultado
          </Button>
        </div>
      )}
      <div className="mp-console-grid">
        <section
          className="mp-console-panel mp-office-panel"
          aria-labelledby="mp-office-list-title"
        >
          <div className="mp-panel-heading">
            <div>
              <h2 id="mp-office-list-title">Gabinetes</h2>
              <p>Implantação e acesso em uma só visão.</p>
            </div>
            <Button
              variant="ghost"
              className="mp-console-icon"
              aria-label="Atualizar gabinetes"
              disabled={loading}
              onClick={() => {
                setCursors([undefined]);
                setRefresh((n) => n + 1);
              }}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          </div>
          <div
            className="mp-status-filters"
            role="group"
            aria-label="Filtrar gabinetes por situação"
          >
            {(
              [
                [undefined, "Todos"],
                ["onboarding", "Em implantação"],
                ["active", "Ativos"],
                ["paused", "Pausados"],
                ["cancelled", "Cancelados"],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={label}
                aria-pressed={status === value}
                onClick={() => {
                  setStatus(value);
                  setCursors([undefined]);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {loading ? (
            <div className="mp-console-empty" role="status">
              <LoaderCircle className="mp-spinner" aria-hidden="true" />
              <p>Carregando gabinetes…</p>
            </div>
          ) : listError ? (
            <div className="mp-console-empty">
              <Feedback>{listError}</Feedback>
              <Button
                className="mp-console-secondary"
                onClick={() => {
                  setCursors([undefined]);
                  setRefresh((n) => n + 1);
                }}
              >
                Recomeçar consulta
              </Button>
            </div>
          ) : !page?.items.length ? (
            <div className="mp-console-empty">
              <Inbox aria-hidden="true" />
              <h3>Nenhum gabinete por aqui.</h3>
              <p>
                {status
                  ? "Não há gabinetes nesta situação."
                  : "Comece criando um convite de ativação."}
              </p>
              {status && (
                <Button
                  className="mp-console-secondary"
                  onClick={() => {
                    setStatus(undefined);
                    setCursors([undefined]);
                  }}
                >
                  Ver todos os gabinetes
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="mp-office-columns" aria-hidden="true">
                <span>Gabinete</span>
                <span>Situação</span>
                <span>Cadastro</span>
                <span />
              </div>
              <ul className="mp-office-list">
                {page.items.map((office) => (
                  <li key={office.id}>
                    <div className="mp-office-identity">
                      <span className="mp-office-mark" aria-hidden="true">
                        <Building2 />
                      </span>
                      <div>
                        <h3>{office.displayName}</h3>
                        <small>{office.id}</small>
                      </div>
                    </div>
                    <StatusBadge value={office.status} />
                    <span className="mp-office-revision">
                      {office.revision === null
                        ? "Revisão a reconciliar"
                        : `Revisão ${office.revision}`}
                    </span>
                    <Button
                      variant="ghost"
                      className="mp-console-icon"
                      aria-label={`Ver detalhes de ${office.displayName}`}
                      onClick={() => void loadDetail(office)}
                    >
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!loading && !listError && !!page?.items.length && (
            <div className="mp-console-pagination">
              <span>
                Página {cursors.length} · {page.items.length}{" "}
                {page.items.length === 1 ? "gabinete" : "gabinetes"}
              </span>
              <div>
                <Button
                  className="mp-console-icon"
                  variant="ghost"
                  aria-label="Página anterior"
                  disabled={cursors.length === 1}
                  onClick={() => setCursors((items) => items.slice(0, -1))}
                >
                  <ArrowLeft aria-hidden="true" />
                </Button>
                <Button
                  className="mp-console-icon"
                  variant="ghost"
                  aria-label="Próxima página"
                  disabled={!page.nextCursor}
                  onClick={() => {
                    if (page.nextCursor) setCursors((items) => [...items, page.nextCursor!]);
                  }}
                >
                  <ArrowRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </section>
        <aside className="mp-console-guidance">
          <section className="mp-console-panel mp-consult-card">
            <CircleHelp aria-hidden="true" />
            <h3>Uma resposta ficou pendente?</h3>
            <p>Consulte a referência da operação antes de tentar criar outro convite.</p>
            <button
              type="button"
              onClick={() => {
                setInspectId(operation || "");
                setInspection(null);
                setError("");
                setModal("inspect");
              }}
            >
              Consultar operação
              <ArrowRight aria-hidden="true" />
            </button>
          </section>
        </aside>
      </div>
      <Dialog
        open={modal !== null && !closing}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
        onOpenChangeComplete={(open) => { if (!open && closing) completeClose(); }}
      >
        <DialogContent
          showCloseButton={false}
          ref={positionMotionOrigin}
          overlayClassName="mp-console-backdrop"
          onPointerUpCapture={releaseControlSpring}
          onKeyUpCapture={releaseKeyboardSpring}
          className="mp-theme mp-console-surface mp-console-dialog"
          data-mp-theme={theme}
        >
          <header className="mp-console-dialog-header">
            <span className="mp-dialog-symbol" aria-hidden="true">
              {modal === "result" ? (
                <CheckCircle2 />
              ) : modal === "inspect" ? (
                <Clock3 />
              ) : (
                <Building2 />
              )}
            </span>
            <DialogClose
              disabled={busy}
              render={
                <Button variant="ghost" className="mp-console-icon" aria-label="Fechar painel" />
              }
            >
              <X aria-hidden="true" />
            </DialogClose>
          </header>
          <p className="mp-eyebrow">
            {modal === "detail" || modal === "cancelTenant" ? "Visão administrativa" : "Convite de ativação"}
          </p>
          <DialogTitle ref={titleRef} tabIndex={-1} className="mp-console-dialog-title">{panelTitle}</DialogTitle>
          <DialogDescription className="mp-dialog-description">
            {modal === "create"
              ? "Uma identidade parlamentar, um gabinete e um responsável convidado."
              : modal === "inspect"
                ? "Acompanhe uma operação sua, sem repetir a solicitação."
                : modal === "detail"
                  ? "Situação do gabinete e do convite atual."
                  : modal === "cancelTenant"
                    ? "O acesso será encerrado e os dados preservados. A identidade parlamentar poderá ser usada em um novo gabinete."
                  : modal === "result"
                    ? "Confirmação desta operação na prévia com dados sintéticos."
                    : "Confira o efeito desta ação antes de confirmar."}
          </DialogDescription>
          <div className="mp-dialog-body">
            {modal === "cancelTenant" && selected && (
              <div className="mp-console-form">
                <p>O gabinete perderá o acesso operacional. Dados, vínculos e histórico serão mantidos para auditoria. Depois do cancelamento, você poderá cadastrar outro gabinete para o mesmo parlamentar.</p>
                {error && <Feedback>{error}</Feedback>}
                <div className="mp-dialog-actions">
                  <Button variant="outline" className="mp-console-secondary" disabled={busy} onClick={() => { setError(""); setModal("detail"); }}>Voltar</Button>
                  <Button className="mp-console-primary" disabled={busy} onClick={() => void changeTenantStatus("cancelled")}>
                    {busy && <LoaderCircle className="mp-spinner" aria-hidden="true" />} Confirmar cancelamento
                  </Button>
                </div>
              </div>
            )}
            {modal === "detail" && (
              <>
                {statusNotice && <div className="mp-success-note" role="status"><CheckCircle2 aria-hidden="true" /><p>{statusNotice}</p></div>}
                {selected && (
                  <div className="mp-detail-identity">
                    <span className="mp-office-mark">
                      <Building2 aria-hidden="true" />
                    </span>
                    <div>
                      <h3>{selected.displayName}</h3>
                      <small>{selected.id}</small>
                    </div>
                    <StatusBadge value={selected.status} />
                  </div>
                )}
                {detailLoading ? (
                  <p role="status" className="mp-inline-progress">
                    <LoaderCircle className="mp-spinner" aria-hidden="true" />
                    Consultando convite…
                  </p>
                ) : (
                  detail && (
                    <>
                      <div className="mp-detail-section">
                        <p className="mp-eyebrow">Convite atual</p>
                        {currentInvite ? (
                          <>
                            <StatusBadge value={currentInvite.state} invitation />
                            <dl className="mp-console-dl">
                              <div>
                                <dt>Validade</dt>
                                <dd>{formatDate(currentInvite.expiresAt)} (Brasília)</dd>
                              </div>
                              <div>
                                <dt>Revisão do convite</dt>
                                <dd>{currentInvite.revision}</dd>
                              </div>
                            </dl>
                            {currentInvite.state === "pending" && (
                              <p className="mp-field-hint">
                                O aceite ainda não foi confirmado. Criar um convite não ativa o
                                gabinete.
                              </p>
                            )}
                            {currentInvite.state === "accepted" && (
                              <p className="mp-field-hint">
                                Aceite confirmado. A conclusão da configuração e a entrada
                                operacional têm validações próprias.
                              </p>
                            )}
                            {currentInvite.state !== "accepted" && (
                              <p className="mp-field-hint">
                                O destinatário é preservado ao reemitir. O endereço não é exposto
                                nesta consulta.
                              </p>
                            )}
                          </>
                        ) : (
                          <div className="mp-no-invite">
                            <Mail aria-hidden="true" />
                            <p>Nenhum convite de ativação registrado para este gabinete.</p>
                          </div>
                        )}
                      </div>
                      <p className="mp-field-hint">
                        {selected?.revision === null
                          ? "O cadastro legado não tem uma revisão válida. A revisão do convite é independente e será conferida em cada ação."
                          : `Revisão do cadastro: ${selected?.revision}.`}
                      </p>
                      {currentInvite && !operation && (
                        <div className="mp-dialog-actions">
                          {canReissue && (
                            <Button
                              className="mp-console-primary"
                              onClick={() => {
                                setModal("reissue");
                                setHours(48);
                                setError("");
                              }}
                            >
                              <RefreshCw aria-hidden="true" />
                              Reemitir convite
                            </Button>
                          )}
                          {currentInvite.state === "pending" && (
                            <Button
                              variant="outline"
                              className="mp-console-secondary"
                              onClick={() => {
                                setModal("revoke");
                                setError("");
                              }}
                            >
                              Revogar convite
                            </Button>
                          )}
                        </div>
                      )}
                      {!operation && selected?.status !== "cancelled" && (
                        <div className="mp-dialog-actions">
                          {selected?.status === "active" ? (
                            <Button variant="outline" className="mp-console-secondary" disabled={busy} onClick={() => void changeTenantStatus("paused")}>
                              <Pause aria-hidden="true" /> Pausar gabinete
                            </Button>
                          ) : selected?.status === "paused" ? (
                            <Button className="mp-console-primary" disabled={busy} onClick={() => void changeTenantStatus("active")}>
                              <Play aria-hidden="true" /> Reativar gabinete
                            </Button>
                          ) : null}
                          <Button variant="outline" className="mp-console-secondary" disabled={busy} onClick={() => { setError(""); setModal("cancelTenant"); }}>
                            Cancelar gabinete
                          </Button>
                        </div>
                      )}
                    </>
                  )
                )}
                {error && (
                  <>
                    <Feedback>{error}</Feedback>
                    {selected && (
                      <Button
                        className="mp-console-secondary"
                        onClick={() => void loadDetail(selected)}
                      >
                        Recarregar detalhes
                      </Button>
                    )}
                  </>
                )}
              </>
            )}
            {modal === "create" && (
              <form
                className="mp-console-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!identity || busy) return;
                  if (!review) setReview(true);
                  else
                    void mutate({
                      action: "createActivation",
                      identity: { source: identity.source, id: identity.id },
                      recipient: recipient.trim(),
                      expiresInHours: hours,
                    });
                }}
              >
                {review && identity ? (
                  <>
                    <div className="mp-review-note">
                      <FileCheck2 aria-hidden="true" />
                      <p>
                        Confira o responsável e a identidade parlamentar antes de criar o convite.
                      </p>
                    </div>
                    <dl className="mp-console-dl">
                      <div>
                        <dt>Parlamentar</dt>
                        <dd>{identity.name}</dd>
                      </div>
                      <div>
                        <dt>Identidade de referência</dt>
                        <dd>
                          {identity.source === "camara" ? "Câmara dos Deputados" : "Senado Federal"}{" "}
                          · {identity.uf.toUpperCase()} · {identity.party}
                        </dd>
                      </div>
                      <div>
                        <dt>Responsável convidado</dt>
                        <dd>{recipient}</dd>
                      </div>
                      <div>
                        <dt>Validade do convite</dt>
                        <dd>{hours} horas</dd>
                      </div>
                      <div>
                        <dt>Estado inicial do gabinete</dt>
                        <dd>Em implantação</dd>
                      </div>
                    </dl>
                    <p className="mp-field-hint">
                      Esta ação cria um link de ativação. Não representa entrega de e-mail nem
                      liberação operacional.
                    </p>
                  </>
                ) : (
                  <>
                    <IdentityField
                      source={identitySource}
                      onSourceChange={(next) => {
                        setIdentitySource(next);
                        setIdentityId("");
                      }}
                      options={catalog}
                      busy={catalogBusy}
                      selectedId={identityId}
                      onChange={setIdentityId}
                      error={catalogError}
                      onRetry={() => setCatalogAttempt((n) => n + 1)}
                    />
                    <div className="mp-console-field">
                      <Label htmlFor="mp-recipient">E-mail do responsável</Label>
                      <Input
                        id="mp-recipient"
                        required
                        type="email"
                        autoComplete="off"
                        maxLength={254}
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        placeholder="responsavel@exemplo.com.br"
                      />
                    </div>
                    <ExpiryField hours={hours} onChange={setHours} />
                  </>
                )}
                {error && <Feedback>{error}</Feedback>}
                <div className="mp-dialog-actions">
                  {review && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      className="mp-console-secondary"
                      onClick={() => {
                        setReview(false);
                        setError("");
                      }}
                    >
                      Voltar
                    </Button>
                  )}
                  <Button
                    type="submit"
                    className="mp-console-primary"
                    disabled={busy || !identity || catalogBusy || (review && !!error)}
                  >
                    {busy ? (
                      <>
                        <LoaderCircle className="mp-spinner" aria-hidden="true" />
                        Criando…
                      </>
                    ) : (
                      <>
                        {review ? "Criar convite" : "Revisar convite"}
                        <ArrowRight aria-hidden="true" />
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
            {(modal === "reissue" || modal === "revoke") && currentInvite && (
              <form
                className="mp-console-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (modal === "reissue")
                    void mutate({
                      action: "reissueActivation",
                      invitationId: currentInvite.id,
                      expectedRevision: currentInvite.revision,
                      expiresInHours: hours,
                    });
                  else
                    void mutate({
                      action: "revokeInvitation",
                      invitationId: currentInvite.id,
                      expectedRevision: currentInvite.revision,
                    });
                }}
              >
                <div className="mp-review-note">
                  <ShieldCheck aria-hidden="true" />
                  <p>
                    {modal === "reissue"
                      ? "O link anterior será revogado. O novo convite manterá o mesmo destinatário."
                      : "O link deixará de aceitar novos acessos. O histórico do convite será preservado."}
                  </p>
                </div>
                <p className="mp-confirm-office">{selected?.displayName}</p>
                {modal === "reissue" && <ExpiryField hours={hours} onChange={setHours} />}
                <p className="mp-field-hint">
                  A ação confirma a revisão atual do convite: {currentInvite.revision}.
                </p>
                {error && <Feedback>{error}</Feedback>}
                <div className="mp-dialog-actions">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="mp-console-secondary"
                    onClick={() => selected && void loadDetail(selected)}
                  >
                    Voltar aos detalhes
                  </Button>
                  {error ? (
                    <Button
                      type="button"
                      className="mp-console-primary"
                      onClick={() => selected && void loadDetail(selected)}
                    >
                      Recarregar detalhes
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      disabled={busy}
                      className={modal === "revoke" ? "mp-console-danger" : "mp-console-primary"}
                    >
                      {busy ? <LoaderCircle className="mp-spinner" aria-hidden="true" /> : null}
                      {modal === "reissue" ? "Confirmar reemissão" : "Confirmar revogação"}
                    </Button>
                  )}
                </div>
              </form>
            )}
            {modal === "result" && receipt && (
              <>
                <div className="mp-success-note">
                  <CheckCircle2 aria-hidden="true" />
                  <p>
                    {receipt.invitationId
                      ? "O convite está pronto. O gabinete permanece em implantação."
                      : "O convite foi revogado. O gabinete e seu histórico foram preservados."}
                  </p>
                </div>
                {receipt.expiresAt && (
                  <dl className="mp-console-dl">
                    <div>
                      <dt>Válido até</dt>
                      <dd>{formatDate(receipt.expiresAt)} (Brasília)</dd>
                    </div>
                  </dl>
                )}
                {receipt.token ? (
                  <div className="mp-copy-card">
                    <span className="mp-guide-icon">
                      <Link2 aria-hidden="true" />
                    </span>
                    <h3>Um link, um novo começo.</h3>
                    <p>
                      Copie agora e compartilhe somente com o responsável convidado. O link deixa de
                      ser exibido ao fechar este painel.
                    </p>
                    <Button className="mp-console-primary" disabled={closing} onClick={() => void copyLink()}>
                      <Copy aria-hidden="true" />
                      Copiar link de ativação
                    </Button>
                    {copyState && (
                      <p role="status" className="mp-copy-status">
                        {copyState}
                      </p>
                    )}
                  </div>
                ) : (
                  receipt.invitationId && (
                    <p className="mp-field-hint">
                      O link não está disponível neste recibo. Uma consulta não recupera o token;
                      reemita pelo detalhe do gabinete se precisar de um novo link.
                    </p>
                  )
                )}
                <p className="mp-operation-reference">
                  Referência da operação<code>{receipt.operationId}</code>
                </p>
                <Button className="mp-console-secondary" onClick={closeModal}>
                  <Check aria-hidden="true" />
                  Concluir
                </Button>
              </>
            )}
            {modal === "inspect" && (
              <form
                className="mp-console-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void inspect();
                }}
              >
                {operation && (
                  <div className="mp-review-note">
                    <Clock3 aria-hidden="true" />
                    <p>
                      A resposta da operação ficou incerta. Consulte antes de enviar outra
                      solicitação.
                    </p>
                  </div>
                )}
                <div className="mp-console-field">
                  <Label htmlFor="mp-operation-id">Referência da operação</Label>
                  <Input
                    id="mp-operation-id"
                    required
                    value={inspectId}
                    readOnly={!!operation}
                    pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"
                    autoComplete="off"
                    placeholder="UUID da operação"
                    onChange={(event) => {
                      setInspectId(event.target.value.trim());
                      setInspection(null);
                    }}
                  />
                </div>
                {inspection?.status === "unknown" && (
                  <div className="mp-review-note" role="status">
                    <Clock3 aria-hidden="true" />
                    <p>
                      Ainda sem confirmação. Isso não significa falha definitiva. Consulte novamente
                      antes de realizar outra operação.
                    </p>
                  </div>
                )}
                {inspection?.status === "completed" && (
                  <div className="mp-success-note" role="status">
                    <CheckCircle2 aria-hidden="true" />
                    <div>
                      <strong>Operação confirmada.</strong>
                      <p>
                        {inspection.invitationState
                          ? `Estado atual do convite: ${invitationLabels[inspection.invitationState]}.`
                          : "A alteração de situação do gabinete foi confirmada."} Revisão confirmada no recibo: {inspection.revision}.
                      </p>
                      <p>O link não é recuperado por esta consulta.</p>
                    </div>
                  </div>
                )}
                {error && <Feedback>{error}</Feedback>}
                <Button
                  type="submit"
                  className="mp-console-primary"
                  disabled={busy || !operationIdPattern.test(inspectId)}
                >
                  {busy ? (
                    <LoaderCircle className="mp-spinner" aria-hidden="true" />
                  ) : (
                    <RefreshCw aria-hidden="true" />
                  )}
                  {inspection?.status === "unknown" ? "Consultar novamente" : "Consultar resultado"}
                </Button>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
function ExpiryField({ hours, onChange }: { hours: number; onChange: (value: number) => void }) {
  return (
    <div className="mp-console-field">
      <Label htmlFor="mp-expiry">Validade em horas</Label>
      <Input
        id="mp-expiry"
        type="number"
        required
        min={1}
        max={168}
        step={1}
        value={Number.isNaN(hours) ? "" : hours}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
      <p className="mp-field-hint">De 1 a 168 horas. Padrão: 48 horas.</p>
    </div>
  );
}
