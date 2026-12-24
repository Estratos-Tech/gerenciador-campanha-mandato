"use client";

import {useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {SpatialIcon} from "@/design-system";
import { SpatialButton, type SpatialButtonSize } from "@/design-system";

export function DropdownPanel({
  label,
  panelLabel,
  children,
  className = "",
  panelClassName = "",
  disabled = false,
  icon,
  onOpen,
  onClose,
  onTriggerIntent,
  onTriggerIntentEnd,
  align = "start",
  fixedHeight,
  panelWidth = "26rem",
  matchTriggerWidth = false,
  size = "md",
}: {
  align?: "start" | "center";
  fixedHeight?: number;
  panelWidth?: string;
  matchTriggerWidth?: boolean;
  label: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  panelClassName?: string;
  disabled?: boolean;
  icon?: boolean;
  panelLabel?: string;
  onOpen?: () => void;
  onClose?: () => void;
  onTriggerIntent?: () => void;
  onTriggerIntentEnd?: () => void;
  size?: SpatialButtonSize;
}) {
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState({ left: 8, top: 64, maxHeight: 500, width: 360 });
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null),
    id = useId();
  const close = (restore = false) => {
    setOpen(false);
    onClose?.();
    if (restore) trigger.current?.focus();
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current!.getBoundingClientRect(),
        width = Math.min(panel.current?.offsetWidth ?? 360, innerWidth - 16);
      setPosition({
        left: Math.max(
          8,
          Math.min(
            align === "center"
              ? rect.left + (rect.width - width) / 2
              : rect.left,
            innerWidth - width - 8,
          ),
        ),
        top: Math.min(rect.bottom + 8, innerHeight - 120),
        maxHeight: Math.max(40, innerHeight - rect.bottom - 16),
        width: rect.width,
      });
    };
    place();
    const first = panel.current?.querySelector<HTMLElement>(
      "input:not([disabled]),button:not([disabled]),a[href]",
    );
    (first ?? panel.current)?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        close(
          !(event.target as HTMLElement).closest(
            "button,input,select,textarea,a[href],[tabindex]",
          ),
        );
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  return (
    <>
      <SpatialButton
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label={panelLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={`mp-button ${className || "inline-flex min-h-10 items-center justify-between gap-3"}`}
        variant="outline"
        size={size}
        onMouseEnter={onTriggerIntent}
        onMouseLeave={onTriggerIntentEnd}
        onFocus={onTriggerIntent}
        onBlur={onTriggerIntentEnd}
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            onOpen?.();
          }
        }}
      >
        {label}
        {!icon && <SpatialIcon name="menuChevron"/>}
      </SpatialButton>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-modal="false"
            aria-label={
              panelLabel ||
              (typeof label === "string" ? label : "Painel de opções")
            }
            tabIndex={-1}
            style={{
              position: "fixed",
              ...position,
              width: matchTriggerWidth ? position.width : `min(${panelWidth},calc(100vw - 16px))`,
              ...(fixedHeight
                ? { height: Math.min(fixedHeight, position.maxHeight) }
                : {}),
              zIndex: "var(--mp-z-dropdown, 100)",
            }}
            className={`mp-panel overflow-y-auto overscroll-contain rounded-lg atomic-border bg-light-surface/95 dialog-surface p-3 text-light-on-surface shadow-soft-premium backdrop-blur-xl dark:text-dark-on-surface ${panelClassName}`}
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const options = Array.from(
                panel.current?.querySelectorAll<HTMLElement>(
                  'input:not([disabled]),button:not([disabled]),a[href],[tabindex="0"]',
                ) ?? [],
              ).filter((option) => option.getClientRects().length > 0);
              if (event.shiftKey && document.activeElement === options[0]) {
                event.preventDefault();
                close(true);
              } else if (
                !event.shiftKey &&
                document.activeElement === options.at(-1)
              ) {
                event.preventDefault();
                close(true);
              }
            }}
          >
            {typeof children === "function"
              ? children(() => close())
              : children}
          </div>,
          document.body,
        )}
    </>
  );
}

export function CheckboxDropdown({
  label,
  selected,
  children,
  searchable = false,
  disabled = false,
}: {
  label: string;
  selected: string[];
  children: ReactNode;
  searchable?: boolean;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  return (
    <DropdownPanel
      disabled={disabled}
      label={`${label} · ${selected.length ? selected.slice(0, 2).join(", ") + (selected.length > 2 ? ` +${selected.length - 2}` : "") : "Todos"}`}
    >
      <div className="space-y-3">
        <strong className="text-label-sm">{label}</strong>
        {searchable && (
          <input
            type="search"
            aria-label={`Buscar ${label.toLowerCase()}`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-sm atomic-border bg-light-surface-variant/60 px-3 py-2 text-body-sm dark:bg-dark-surface-variant"
            placeholder="Buscar opções"
          />
        )}
        <div
          className="checkbox-dropdown-options max-h-72 space-y-1 overflow-y-auto"
          ref={(node) => {
            node?.querySelectorAll<HTMLElement>("label").forEach((option) => {
              option.style.display =
                !!search &&
                !(option.textContent ?? "")
                  .toLocaleLowerCase("pt-BR")
                  .includes(search.toLocaleLowerCase("pt-BR"))
                  ? "none"
                  : "";
            });
          }}
        >
          <fieldset className="min-w-0 border-0 p-0">{children}</fieldset>
        </div>
      </div>
    </DropdownPanel>
  );
}
