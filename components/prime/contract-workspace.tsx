import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, X, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDialogOrigin } from "./use-dialog-origin";
import { ConsoleTemplate } from "./console-template";
import { usePrimeTheme } from "./use-prime-theme";
import {
  confirmedOperation,
  failure,
  object,
  type ContractSource,
  type Service,
  type Wire,
} from "@/lib/mandato-workbench";
import "./workbench.css";
export function ContractFrame({
  children,
  navigationPaths,
  onNavigate,
}: {
  children: ReactNode;
  navigationPaths: readonly string[];
  onNavigate: (path: string) => void;
}) {
  const { theme, changeTheme } = usePrimeTheme();
  return (
    <ConsoleTemplate
      area="workspace"
      theme={theme}
      onThemeChange={changeTheme}
      navigationPaths={navigationPaths}
      onNavigate={onNavigate}
    >
      {children}
    </ConsoleTemplate>
  );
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
    <section className="mp-console-panel mp-console-hero mp-work-hero">
      <div>
        <p className="mp-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </section>
  );
}
export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mp-console-panel mp-console-empty">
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
      {loading && (
        <p role="status" className="mp-inline-progress">
          <LoaderCircle className="mp-spinner" />
          Carregando…
        </p>
      )}
      {error && (
        <p role="alert" className="mp-console-error">
          {error}
        </p>
      )}
      {error && !denied && (
        <Button className="mp-console-secondary" onClick={reload}>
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
          className="mp-work-message"
        >
          {operation.message}
        </p>
      )}
      {operation.pending && (
        <Button
          className="mp-console-secondary"
          disabled={operation.busy}
          onClick={operation.inspect}
        >
          Consultar recibo
        </Button>
      )}
      {operation.conflict && (
        <p className="mp-field-hint">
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
  return (
    <nav className="mp-console-pagination" aria-label={`Paginação de ${label}`}>
      <span>Até 20 {label} por página · posição atual, sem total exaustivo</span>
      <div>
        <Button
          className="mp-console-icon"
          disabled={!back}
          onClick={onBack}
          aria-label={`Página anterior de ${label}`}
        >
          <ArrowLeft />
        </Button>
        <Button
          className="mp-console-icon"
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
  canClose=true,
}: {
  canClose?:boolean;
  title: string;
  description: string;
  children: ReactNode;
  onClose: () => void;
  origin: HTMLElement | null;
}) {
  const [open, setOpen] = useState(true);
  const { popupRef, trigger } = useDialogOrigin();
  trigger.current = origin;
  const { theme } = usePrimeTheme();
  return (
    <Dialog
      open={open}
      onOpenChange={value=>{if(value||canClose)setOpen(value);}}
      onOpenChangeComplete={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        ref={popupRef}
        showCloseButton={false}
        className="mp-theme mp-console-surface mp-console-dialog mp-work-dialog"
        overlayClassName="mp-console-backdrop"
        data-mp-theme={theme}
      >
        <header className="mp-console-dialog-header">
          <p className="mp-eyebrow">Gabinete · registro interno</p>
          <DialogClose render={<Button className="mp-console-icon" aria-label="Fechar janela" disabled={!canClose} />}>
            <X />
          </DialogClose>
        </header>
        <DialogTitle className="mp-console-dialog-title">{title}</DialogTitle>
        <DialogDescription className="mp-dialog-description">{description}</DialogDescription>
        <div className="mp-dialog-body">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
