"use client";
import { SpatialButton } from "@/design-system";
import { useEffect, useRef, type ReactNode } from "react";
import { BackendCallableError } from "@/lib/backend/callables";
export const operationControl =
  "w-full min-w-0 rounded px-3 py-2 atomic-border bg-light-surface-variant dark:bg-dark-surface-variant text-body-sm text-light-on-surface dark:text-dark-on-surface focus-visible:outline-2 focus-visible:outline-offset-2";
export const operationButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded px-3 py-2 atomic-border text-label-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
export const operationPrimary =
  operationButton +
  " bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-soft-btn";
export const operationMuted =
  "text-light-on-surface-variant dark:text-dark-on-surface-variant";
export const displayDate = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
export function operationError(error: unknown) {
  if (error instanceof BackendCallableError) {
    if (error.isUncertain)
      return "Resultado ainda não confirmado. Tente novamente com a mesma operação antes de iniciar outra.";
    if (["unauthenticated", "permission-denied"].includes(error.code))
      return "Seu acesso a esta operação está indisponível.";
    if (error.code === "failed-precondition")
      return "Este serviço ou registro está indisponível neste momento.";
    if (error.code === "aborted")
      return "O registro foi alterado. Seu rascunho foi preservado; atualize a revisão antes de salvar.";
    if (error.code === "invalid-argument")
      return "Confira os campos e tente novamente.";
  }
  return "Não foi possível concluir. Tente novamente.";
}
export function OperationsDialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current,
      previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close.current();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[88dvh] overflow-y-auto rounded-lg p-5 atomic-border bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-soft-premium backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="font-headline text-title-md">{title}</h2>
        <SpatialButton variant="outline"
          type="button"
          disabled={busy}
          className={operationButton}
          onClick={onClose}
          aria-label="Fechar janela"
        >
          Fechar
        </SpatialButton>
      </div>
      {children}
    </dialog>
  );
}
export function OperationFeedback({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return message ? (
    <p
      role={error ? "alert" : "status"}
      className={
        "text-body-sm " +
        (error ? "text-light-error dark:text-dark-error" : operationMuted)
      }
    >
      {message}
    </p>
  ) : null;
}
