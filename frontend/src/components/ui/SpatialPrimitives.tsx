"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function CursorCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  }

  return (
    <article
      ref={ref}
      onMouseMove={handleMouseMove}
      className={`cursor-card bg-light-surface/75 card-surface rounded-lg shadow-soft-premium atomic-border backdrop-blur-xl ${className}`}
    >
      {children}
    </article>
  );
}

export function GlassPanel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-light-surface/75 card-surface rounded-lg shadow-soft-premium atomic-border backdrop-blur-xl ${className}`}
    >
      {children}
    </section>
  );
}

export type BadgeTone = "primary" | "secondary" | "tertiary" | "error" | "neutral";

const TONE_MAP: Record<BadgeTone, string> = {
  primary:
    "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container",
  secondary:
    "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container",
  tertiary:
    "bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container",
  error:
    "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container",
  neutral:
    "bg-light-surface-variant dark:bg-dark-surface-variant text-light-on-surface-variant dark:text-dark-on-surface-variant",
};

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-label-sm tabular-nums ${TONE_MAP[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function AvatarInitials({
  name,
  size = "md",
  tone = "primary",
}: {
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  tone?: "primary" | "secondary" | "tertiary" | "neutral";
}) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const sizeClass =
    size === "sm"
      ? "w-7 h-7 text-[10px]"
      : size === "lg"
        ? "w-12 h-12 text-label-lg"
        : size === "xl"
          ? "w-16 h-16 text-headline-md"
          : "w-9 h-9 text-label-sm";

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full shrink-0 inline-flex items-center justify-center font-headline font-bold ${TONE_MAP[tone]} ring-2 ring-white/70 dark:ring-dark-surface`}
    >
      {initials || "MP"}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-2xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[88dvh] flex flex-col rounded-lg bg-light-surface/95 dialog-surface backdrop-blur-xl shadow-soft-premium atomic-border overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-variant/30 dark:bg-dark-surface-variant/30 flex items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {title}
            </h2>
            {subtitle && (
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant text-light-outline hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        {eyebrow && (
          <span className="text-label-sm uppercase text-light-primary dark:text-dark-primary">
            {eyebrow}
          </span>
        )}
        <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface mt-0.5">
          {title}
        </h1>
        {description && (
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1 max-w-3xl">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
