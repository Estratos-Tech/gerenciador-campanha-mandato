'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { SpatialButton, SpatialPanel, SpatialText } from './Spatial';

export type SpatialTabItem<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
};

/**
 * Navegação entre painéis relacionados. Use quando a troca altera o conteúdo
 * da mesma página; para mudar a URL, use SpatialLinkButton.
 */
export function SpatialTabs<T extends string>({
  label,
  value,
  items,
  onChange,
  disabled = false,
  idPrefix,
}: {
  label: string;
  value: T;
  items: readonly SpatialTabItem<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const generatedBaseId = useId().replace(/:/g, '');
  const baseId = idPrefix || generatedBaseId;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  return (
    <div className="mp-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <SpatialButton
            key={item.value}
            type="button"
            variant="outline"
            size="sm"
            role="tab"
            id={`${baseId}-tab-${item.value}`}
            aria-selected={selected}
            aria-controls={`${baseId}-panel-${item.value}`}
            tabIndex={selected ? 0 : -1}
            disabled={disabled || item.disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={event => {
              if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const nextIndex = event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? items.length - 1
                  : (index + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
              const next = items[nextIndex];
              onChange(next.value);
              tabRefs.current[next.value]?.focus();
            }}
            ref={element => { tabRefs.current[item.value] = element; }}
          >
            {item.label}
          </SpatialButton>
        );
      })}
    </div>
  );
}

export type SpatialAlertTone = 'info' | 'success' | 'warning' | 'error';

/** Mensagem de estado: alerta interrompe o fluxo; status informa uma atualização. */
export function SpatialAlert({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: SpatialAlertTone;
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mp-alert" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'} aria-live={tone === 'error' ? 'assertive' : 'polite'}>
      <div className="mp-alert-content">
        {title && <SpatialText variant="label">{title}</SpatialText>}
        <div className="mp-alert-message">{children}</div>
      </div>
      {action && <div className="mp-alert-action">{action}</div>}
    </div>
  );
}

/** Estado vazio honesto: explica a ausência de dados e oferece uma ação opcional. */
export function SpatialEmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <SpatialPanel className="mp-empty-state" data-padding="lg">
      {icon && <div className="mp-empty-state-icon" aria-hidden="true">{icon}</div>}
      <SpatialText variant="title">{title}</SpatialText>
      {description && <p>{description}</p>}
      {action && <div className="mp-empty-state-action">{action}</div>}
    </SpatialPanel>
  );
}

/** Agrupa ações relacionadas e mantém espaçamento consistente em desktop e mobile. */
export function SpatialActionGroup({
  children,
  align = 'start',
}: {
  children: ReactNode;
  align?: 'start' | 'center' | 'end' | 'between';
}) {
  return <div className="mp-action-group" data-align={align}>{children}</div>;
}

export type SpatialDialogSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Shell único para consulta, detalhe, formulário e confirmação.
 * O conteúdo específico permanece no consumidor; a superfície, foco, Escape,
 * backdrop, rolagem e ação de fechamento são compartilhados.
 */
export function SpatialDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: SpatialDialogSize;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  busy?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const titleId = useId().replace(/:/g, '');
  const descriptionId = `${titleId}-description`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  useEffect(() => {
    if (open) return;
    const target = previousFocus.current;
    if (target?.isConnected) target.focus();
  }, [open]);

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="mp-spatial-dialog"
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      aria-busy={busy}
      onCancel={event => {
        event.preventDefault();
        if (closeOnEscape) close();
      }}
      onClick={event => {
        if (closeOnBackdrop && event.target === event.currentTarget) close();
      }}
    >
      <div className="mp-spatial-dialog-inner">
        <header className="mp-spatial-dialog-header">
          <div className="min-w-0">
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <SpatialButton variant="outline" type="button" size="icon" aria-label="Fechar modal" onClick={close} disabled={busy}>
            <span aria-hidden="true">×</span>
          </SpatialButton>
        </header>
        <div className="mp-spatial-dialog-body">{children}</div>
        {footer && <footer className="mp-spatial-dialog-footer">{footer}</footer>}
      </div>
    </dialog>
  );
}
