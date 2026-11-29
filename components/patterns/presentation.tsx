import { Children, cloneElement, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { AlertCircle, CheckCircle, Info, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Surface({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('b2-surface', className)} {...props} />;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <header className="b2-page-header"><div><h1>{title}</h1>{description && <p className="b2-helper">{description}</p>}</div>{actions}</header>;
}

export function Toolbar({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('b2-toolbar', className)} {...props} />;
}

/** One control per field; generated IDs associate persistent label, help and error. */
export function Field({ label, help, error, children }: { label: ReactNode; help?: ReactNode; error?: ReactNode; children: ReactElement<ComponentProps<'input'>> }) {
  const generatedId = useId();
  const child = Children.only(children);
  const id = child.props.id || generatedId;
  const describedBy = [child.props['aria-describedby'], help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return <div className="b2-field"><label htmlFor={id}>{label}</label>{isValidElement(child) && cloneElement(child, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : child.props['aria-invalid'] })}{help && <p id={`${id}-help`} className="b2-helper">{help}</p>}{error && <p id={`${id}-error`} className="b2-field-error">{error}</p>}</div>;
}

export function Metric({ label, value, context }: { label: ReactNode; value: ReactNode; context: ReactNode }) {
  return <div className="b2-metric"><p className="b2-helper">{label}</p><strong className="b2-metric-value">{value}</strong><p className="b2-helper">{context}</p></div>;
}

export function StatusMessage({ kind, title, children, action }: { kind: 'loading' | 'empty' | 'error' | 'success' | 'partial'; title: string; children?: ReactNode; action?: ReactNode }) {
  const Icon = kind === 'loading' ? LoaderCircle : kind === 'error' ? AlertCircle : kind === 'success' ? CheckCircle : Info;
  return <div className="b2-state" role={kind === 'error' ? 'alert' : 'status'} aria-busy={kind === 'loading' || undefined}><Icon aria-hidden="true" className={kind === 'loading' ? 'b2-spin' : undefined} /><div><h2>{title}</h2>{children && <div className="b2-helper">{children}</div>}{action}</div></div>;
}

export function Provenance({ source, published, consulted, children }: { source: ReactNode; published?: ReactNode; consulted?: ReactNode; children?: ReactNode }) {
  return <aside className="b2-provenance b2-helper" aria-label="Fonte e limites dos dados"><p><strong>Fonte:</strong> {source}</p>{published && <p>Publicado em: {published}</p>}{consulted && <p>Consultado em: {consulted}</p>}{children}</aside>;
}

export function ContextualLink({ className, ...props }: ComponentProps<'a'>) {
  return <a className={cn('b2-context-link', className)} {...props} />;
}

export function Disclosure({ title, children, ...props }: Omit<ComponentProps<'details'>, 'title'> & { title: ReactNode }) {
  return <details className="b2-disclosure" {...props}><summary>{title}</summary><div className="b2-disclosure-body">{children}</div></details>;
}

export function OverlayBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('b2-overlay-body', className)} {...props} />;
}
