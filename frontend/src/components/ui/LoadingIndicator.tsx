import type { ReactNode } from "react";

/** Estado compartilhado de espera para páginas, consultas e seções. */
export function LoadingIndicator({
  children,
  className = "",
  fullScreen = false,
  compact = false,
}: {
  children: ReactNode;
  className?: string;
  fullScreen?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-loading-indicator=""
      className={`flex w-full flex-col items-center justify-center gap-3 text-center ${fullScreen ? "min-h-dvh p-6" : compact ? "min-h-20 p-2" : "min-h-48 p-6"} ${className}`}
    >
      <span
        aria-hidden="true"
        data-loading-spinner=""
        className={`${compact ? "size-6" : "size-10"} shrink-0 rounded-full border-[3px] border-light-primary/20 border-t-light-primary motion-safe:animate-spin dark:border-dark-primary/20 dark:border-t-dark-primary`}
      />
      <span className={`${compact ? "text-label-sm" : "text-body-sm"} max-w-md text-light-on-surface-variant dark:text-dark-on-surface-variant`}>
        {children}
      </span>
    </div>
  );
}
