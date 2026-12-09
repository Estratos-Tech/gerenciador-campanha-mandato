import stitchColors from "../../components/stitch/colors.json";
import type { CSSProperties } from "react";
import {
  useEffect,
  useRef,
  useState,
  useId,
  forwardRef,
  type ReactNode,
  type ComponentProps,
  type ButtonHTMLAttributes,
} from "react";
import { X, ArrowLeft, ArrowRight } from "lucide-react";
import { Button as StitchButton, StitchPageLoading } from "../../components/stitch/components";
import {
  confirmedOperation,
  failure,
  object,
  type ContractSource,
  type Service,
  type Wire,
} from "../../lib/mandato-workbench";
import "./suite.css";
import "./fidelity.css";
export const stitchColorVariables = Object.fromEntries(
  Object.entries(stitchColors).map(([key, value]) => [`--sc-${key}`, value]),
) as CSSProperties;
export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  const primary = props.className?.includes("sp-console-primary");
  return (
    <StitchButton {...props} variant={primary ? "primary" : "secondary"}>
      {props.children}
    </StitchButton>
  );
}
export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>((props, ref) => (
  <input {...props} ref={ref} className={`stitch-input ${props.className ?? ""}`} />
));
export function SemanticText({
  children,
  tone = "neutral",
  as = "span",
}: {
  children: ReactNode;
  tone?: string;
  as?: "p" | "span";
}) {
  const Element = as;
  return <Element className={`sp-badge sp-tone-${tone}`}>{children}</Element>;
}
export function Hero({
  eyebrow,
  title,
  children,
  action,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="sp-hero">
      <div>
        <p className="sp-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </header>
  );
}
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sp-console-panel sp-empty">
      <h2>{title}</h2>
      <p>{children}</p>
    </section>
  );
}
export function useResource<T>(
  load: () => Promise<unknown>,
  valid: (v: unknown) => v is T,
  dependencies: readonly unknown[],
) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [denied, setDenied] = useState(false),
    [revision, setRevision] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    if (denied) {
      setData(null);
      setLoading(false);
      return;
    }
    const id = ++generation.current;
    setData(null);
    setError("");
    setLoading(true);
    Promise.resolve()
      .then(load)
      .then((v) => {
        if (id !== generation.current) return;
        if (!valid(v)) throw Error("Invalid projection");
        setData(v);
      })
      .catch((e) => {
        if (id !== generation.current) return;
        const f = failure(e);
        setError(f.message);
        if (f.denied) setDenied(true);
      })
      .finally(() => {
        if (id === generation.current) setLoading(false);
      });
    return () => {
      ++generation.current;
    };
  }, [...dependencies, revision, denied]);
  return { data, error, loading, denied, reload: () => setRevision((n) => n + 1) };
}
export function ResourceState({
  loading,
  error,
  reload,
  denied,
}: {
  loading: boolean;
  error: string;
  reload: () => void;
  denied: boolean;
}) {
  return (
    <>
      {loading && <StitchPageLoading label="Carregando…" />}
      {error && (
        <p role="alert" className="sp-console-error">
          {error}
        </p>
      )}
      {error && !denied && (
        <Button className="sp-console-secondary" onClick={reload}>
          Recarregar dados
        </Button>
      )}
    </>
  );
}
/** A timed-out mutation is locked until an explicit receipt inspection confirms it. Never replay unknown writes. */
export function useOperation(
  source: ContractSource,
  service: Service,
  onCompleted: (receipt: Wire) => void,
  inspectAction = "inspectOperation",
) {
  const [busy, setBusy] = useState(false),
    [pending, setPending] = useState<string | null>(null),
    [message, setMessage] = useState(""),
    [denied, setDenied] = useState(false),
    [conflict, setConflict] = useState(false);
  const live = useRef(true),
    serial = useRef(0);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      ++serial.current;
    };
  }, []);
  function accept(v: unknown, id: string) {
    if (!confirmedOperation(v, service, id)) throw Error("Unconfirmed receipt");
    if (v.status === "failed") {
      setMessage(
        "A operação falhou. O recibo foi confirmado; uma nova tentativa exige uma nova ação.",
      );
      setPending(null);
      return;
    }
    setPending(null);
    setMessage(
      v.status === "partial"
        ? "Operação concluída com cobertura parcial."
        : "Alteração confirmada.",
    );
    onCompleted(v);
  }
  async function run(fields: Wire) {
    if (busy || pending || denied || conflict) return;
    const operationId = crypto.randomUUID(),
      id = ++serial.current;
    setBusy(true);
    setMessage("");
    try {
      const v = await source.request(service, {
        version: 1,
        ...fields,
        action: String(fields.action),
        operationId,
      });
      if (live.current && id === serial.current) accept(v, operationId);
    } catch (e) {
      if (!live.current || id !== serial.current) return;
      const f = failure(e);
      setMessage(f.message);
      setDenied(f.denied);
      setConflict(f.conflict);
      if (f.ambiguous) setPending(operationId);
    } finally {
      if (live.current && id === serial.current) setBusy(false);
    }
  }
  async function inspect() {
    if (!pending || busy) return;
    const operationId = pending,
      id = ++serial.current;
    setBusy(true);
    try {
      const v = await source.request(service, { version: 1, action: inspectAction, operationId });
      if (!live.current || id !== serial.current) return;
      if (object(v) && ["unknown", "processing"].includes(String(v.status))) {
        setMessage(
          v.status === "processing"
            ? "Operação em andamento. Consulte o recibo novamente."
            : "Resultado desconhecido. A gravação permanece bloqueada para evitar duplicação.",
        );
      } else accept(v, operationId);
    } catch (e) {
      if (live.current && id === serial.current) {
        const f = failure(e);
        setMessage(f.message);
        setDenied(f.denied);
      }
    } finally {
      if (live.current && id === serial.current) setBusy(false);
    }
  }
  return {
    run,
    inspect,
    busy,
    pending,
    message,
    denied,
    conflict,
    locked: busy || !!pending || denied || conflict,
  };
}
export function OperationState({ operation }: { operation: ReturnType<typeof useOperation> }) {
  return (
    <>
      {operation.busy && <p role="status">Confirmando operação…</p>}
      {operation.message && (
        <p
          role={operation.denied || operation.conflict ? "alert" : "status"}
          className="sp-work-message"
        >
          {operation.message}
        </p>
      )}
      {operation.pending && (
        <Button
          className="sp-console-secondary"
          disabled={operation.busy}
          onClick={operation.inspect}
        >
          Consultar recibo
        </Button>
      )}
      {operation.conflict && (
        <p className="sp-field-hint">
          Feche e reabra o registro para obter a revisão atual. O texto digitado pode ser copiado
          antes de sair.
        </p>
      )}
    </>
  );
}
export function Pager({
  next,
  back,
  onNext,
  onBack,
  label = "registros",
}: {
  next: string | null;
  back: boolean;
  onNext: () => void;
  onBack: () => void;
  label?: string;
}) {
  if (!next && !back) return null;
  return (
    <nav className="sp-console-pagination" aria-label={`Paginação de ${label}`}>
      <span>Até 20 {label} por página · posição atual, sem total exaustivo</span>
      <div>
        <Button
          className="sp-console-icon"
          disabled={!back}
          onClick={onBack}
          aria-label={`Página anterior de ${label}`}
        >
          <ArrowLeft />
        </Button>
        <Button
          className="sp-console-icon"
          disabled={!next}
          onClick={onNext}
          aria-label={`Próxima página de ${label}`}
        >
          <ArrowRight />
        </Button>
      </div>
    </nav>
  );
}
export function useCursor() {
  const [anchors, setAnchors] = useState<(string | undefined)[]>([undefined]);
  return {
    afterId: anchors.at(-1),
    back: anchors.length > 1,
    reset: () => setAnchors([undefined]),
    next: (id: string) => setAnchors((a) => [...a, id]),
    previous: () => setAnchors((a) => (a.length > 1 ? a.slice(0, -1) : a)),
  };
}

export function WorkModal({
  title,
  description,
  children,
  onClose,
  origin,
  canClose = true,
}: {
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
  origin: HTMLElement | null;
  canClose?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    titleId = useId(),
    descriptionId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      if (origin?.isConnected) origin.focus();
    };
  }, [origin]);
  function close() {
    if (canClose) {
      dialog.current?.close();
      onClose();
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="sp-dialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="sp-dialog-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          <p id={descriptionId}>{description}</p>
        </div>
        <Button disabled={!canClose} aria-label="Fechar janela" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="sp-dialog-body">{children}</div>
    </dialog>
  );
}
