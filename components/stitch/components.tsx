import './loading.css';
import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

export function Icon({ name }: { name: string }) {
  return <span className="material-symbols-outlined shrink-0" aria-hidden="true">{name}</span>;
}

export function Button({ variant = 'primary', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet'; children: ReactNode;
}) {
  const variants = {
    primary: 'prime-gradient text-light-on-primary dark:text-dark-on-primary shadow-soft-btn',
    secondary: 'bg-light-surface/75 dark:bg-dark-surface/75 border border-light-outline-variant dark:border-dark-outline-variant',
    quiet: 'hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant',
  };
  return <button {...props} type={props.type ?? 'button'} className={`stitch-button ${variants[variant]} ${props.className ?? ''}`}>{children}</button>;
}

export function Card({ title, children, className = '', hideTitle = false }: { title: string; children: ReactNode; className?: string; hideTitle?: boolean }) {
  return <section className={`stitch-card stitch-panel rounded-lg bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-xl shadow-soft-premium atomic-border p-gutter-lg ${className}`}>
    {!hideTitle && <h2 className="font-headline text-headline-md mb-5">{title}</h2>}{children}
  </section>;
}

export function DialogExample() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  function close() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.current?.close();
      return;
    }
    setClosing(true);
  }
  return <><Button variant="secondary" onClick={() => dialog.current?.showModal()}><Icon name="open_in_new"/>Abrir modal</Button>
    <dialog ref={dialog} data-closing={closing} onCancel={event => { event.preventDefault(); close(); }} onClose={() => setClosing(false)} onAnimationEnd={event => {
      if (closing && event.target === event.currentTarget && event.animationName === 'stitch-dialog-exit') {
        dialog.current?.close();
        setClosing(false);
      }
    }} className="stitch-dialog rounded-lg bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-soft-premium p-gutter-lg" onClick={event => {
      if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
      }
    }}>
      <h2 className="font-headline text-headline-lg">Revisar seleção</h2>
      <p className="text-body-md my-5">Confira os itens selecionados antes de confirmar.</p>
      <form method="dialog" onSubmit={event => { event.preventDefault(); close(); }} className="flex justify-end gap-2"><Button variant="secondary" type="submit">Voltar</Button><Button type="submit">Confirmar</Button></form>
    </dialog>
  </>;
}

export function StitchPageLoading({ label = 'Carregando…', size = 'page', className = '' }: { label?: string; size?: 'page' | 'compact' | 'viewport'; className?: string }) {
  return <div role="status" aria-live="polite" aria-busy="true" className={`stitch-page-loading is-${size} ${className}`}>
    <span className="stitch-page-spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>;
}
