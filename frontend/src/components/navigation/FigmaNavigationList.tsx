import Link from 'next/link';
import type { ComponentType } from 'react';
import { ResearchDesignIcon, researchNavigationIcons } from '../screens/legislative-research/ResearchDesignIcon';
import styles from './figma-shell.module.css';

type NavigationItem = {
  label: string;
  route: string;
  icon: ComponentType<{ className?: string }>;
  disabled?: boolean;
  separated?: boolean;
};

/** Receives only items already filtered by the shell's access context. */
export function FigmaNavigationList({groups, label, pathname, collapsed = false, onNavigate}: {
  groups: {label: string; items: NavigationItem[]}[];
  label: string;
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return groups.map((group) => (
    <div key={group.label} role="group" aria-label={group.label || label} className={styles.navigationGroup}>
      {group.label && !collapsed && <h2 className={styles.groupTitle}>{group.label}</h2>}
      {group.items.filter(item => item.route !== '/producao-legislativa' || !groups.some(group => group.items.some(entry => entry.route === '/pesquisa-legislativa'))).map(item => {
        const unified = ['/pesquisa-legislativa', '/producao-legislativa'].includes(item.route);
        const itemLabel = unified ? 'Pesquisa e tramitação' : item.label;
        const Icon = item.icon;
        const designIcon = researchNavigationIcons[item.route];
        const content = <>{designIcon ? <ResearchDesignIcon name={designIcon} /> : <Icon className="w-[18px] h-[18px] shrink-0" />}{!collapsed && <span>{itemLabel}</span>}</>;
        if (item.disabled) return <div key={item.route} aria-disabled="true" title={`${item.label} (Indisponível)`} className={styles.navigationItem}>{content}</div>;
        return <Link key={item.route} href={item.route} data-separated={item.separated || undefined} onClick={onNavigate} aria-current={(unified ? ['/pesquisa-legislativa', '/producao-legislativa'].includes(pathname) : (pathname === '/' ? '/dashboard' : pathname) === item.route) ? 'page' : undefined} title={collapsed ? itemLabel : undefined} className={styles.navigationItem}>{content}</Link>;
      })}
    </div>
  ));
}
