'use client';

import Link, { type LinkProps } from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { SpatialButton, type SpatialButtonVariant, type SpatialButtonSize } from './Spatial';

export type SpatialIconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: ReactNode;
  label?: string;
  size?: Extract<SpatialButtonSize, 'sm' | 'md' | 'icon'>;
  variant?: SpatialButtonVariant;
  loading?: boolean;
};

/**
 * Ação sem texto visível. O rótulo acessível é obrigatório na prática: ele deve
 * dizer o efeito da ação ("Filtrar emendas"), não apenas o nome do ícone.
 */
export function SpatialIconButton({ icon, label, 'aria-label': ariaLabel, size = 'icon', ...props }: SpatialIconButtonProps) {
  return (
    <SpatialButton
      {...props}
      size={size}
      aria-label={ariaLabel ?? label}
    >
      {icon}
    </SpatialButton>
  );
}

export type SpatialLinkButtonProps = Omit<React.ComponentProps<typeof Link>, 'className' | 'children'> & {
  children: ReactNode;
  className?: string;
  variant?: SpatialButtonVariant;
  size?: SpatialButtonSize;
  icon?: ReactNode;
};

/**
 * Navegação interna com aparência de botão. Mantém a semântica de link para
 * teclado, leitor de tela, abrir em nova aba e prefetch do Next.js.
 */
export function SpatialLinkButton({ children, className = '', variant = 'primary', size = 'md', icon, ...props }: SpatialLinkButtonProps) {
  return (
    <Link
      {...(props as LinkProps)}
      className={`mp-button ${className}`}
      data-variant={variant}
      data-size={size}
    >
      {icon}
      {children}
    </Link>
  );
}

export type SpatialToggleButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-pressed'> & {
  children: ReactNode;
  pressed: boolean;
  onPressedChange?: (pressed: boolean) => void;
  variant?: SpatialButtonVariant;
  size?: SpatialButtonSize;
};

/**
 * Controle binário ou filtro selecionável. `pressed` é estado de domínio e
 * `aria-pressed` torna a seleção perceptível sem depender somente da cor.
 */
export function SpatialToggleButton({ pressed, onPressedChange, onClick, children, variant = 'outline', size = 'sm', ...props }: SpatialToggleButtonProps) {
  return (
    <SpatialButton
      {...props}
      variant={variant}
      size={size}
      aria-pressed={pressed}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented) onPressedChange?.(!pressed);
      }}
    >
      {children}
    </SpatialButton>
  );
}
