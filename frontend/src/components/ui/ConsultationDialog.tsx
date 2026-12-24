"use client";
import { SpatialButton } from "@/design-system";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
export function ConsultationDialog({
  title,
  subtitle,
  close,
  children,
  toolbar,
  footer,
  compact = false,
}: {
  title: string;
  subtitle: string;
  close: () => void;
  children: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      aria-describedby={id + "-sub"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          close();
      }}
      className={`fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] ${compact ? "max-w-lg" : "max-w-2xl"} overflow-hidden rounded-lg atomic-border bg-light-surface/95 dialog-surface p-0 text-light-on-surface shadow-soft-premium backdrop-blur-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm dark:text-dark-on-surface`}
    >
      <div className="flex max-h-[85dvh] min-h-0 flex-col">
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-light-outline-variant bg-light-surface-variant/30 px-gutter-md py-3.5 dark:border-dark-outline-variant dark:bg-dark-surface-variant/30">
          <div>
            <h2 id={id} className="font-headline text-title-md">
              {title}
            </h2>
            <p
              id={id + "-sub"}
              className="mt-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              {subtitle}
            </p>
          </div>
          <SpatialButton variant="outline"
            type="button"
            aria-label="Fechar janela"
            onClick={close}
            className="shrink-0 rounded-full p-1.5 text-light-outline transition-colors hover:bg-light-surface-variant hover:text-light-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:text-dark-outline dark:hover:bg-dark-surface-variant dark:hover:text-dark-on-surface dark:focus-visible:outline-dark-primary"
          >
            <X size={18} />
          </SpatialButton>
        </header>
        {toolbar && (
          <div className="shrink-0 border-b border-light-outline-variant/60 px-gutter-md py-2.5 dark:border-dark-outline-variant/60">
            {toolbar}
          </div>
        )}
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain break-words p-gutter-md text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {children}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-light-outline-variant bg-light-surface-variant/20 px-gutter-md py-3 dark:border-dark-outline-variant dark:bg-dark-surface-variant/20">
          {footer && <div className="mr-auto">{footer}</div>}
          <SpatialButton variant="primary"
            type="button"
            className="prime-gradient rounded px-4 py-1.5 text-label-sm text-light-on-primary shadow-soft-btn"
            onClick={close}
          >
            Fechar
          </SpatialButton>
        </footer>
      </div>
    </dialog>
  );
}
