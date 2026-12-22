import Link from 'next/link';
import type { ComponentType } from 'react';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ResearchDesignIcon, researchNavigationIcons } from '../screens/legislative-research/ResearchDesignIcon';
import styles from './figma-shell.module.css';
import { useWorkspaceNavigationPrefetch } from '../useWorkspaceNavigationPrefetch';

type NavigationItem = {
  label: string;
  route: string;
  icon: ComponentType<{ className?: string }>;
  disabled?: boolean;
  separated?: boolean;
  active?: boolean;
  children?: NavigationItem[];
};

function ThematicGroup({name, children}: {name: string; children: ReactNode}) {
  const [open, setOpen] = useState(true);
  return <details className={styles.navigationGroup} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className={styles.groupToggle} aria-label={`Submenu ${name}`}><span>{name}</span><ChevronDown className={styles.groupChevron} aria-hidden="true" /></summary>
    <div className={styles.groupItems} role="group" aria-label={name}>{children}</div>
  </details>;
}

/** Receives only items already filtered by the shell's access context. */
export function FigmaNavigationList({groups, label, pathname, collapsed = false, onNavigate}: {
  groups: {label: string; items: NavigationItem[]}[];
  label: string;
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const workspace = useWorkspaceNavigationPrefetch();
  return groups.map((group) => {
    const items = group.items.map(item => {
        const unified = item.route === '/pesquisa-legislativa';
        const itemLabel = unified ? 'Pesquisa e tramitação' : item.label;
        const Icon = item.icon;
        const designIcon = researchNavigationIcons[item.route];
        const content = <>{designIcon ? <ResearchDesignIcon name={designIcon} /> : <Icon className="w-[18px] h-[18px] shrink-0" />}{!collapsed && <span>{itemLabel}</span>}</>;
        const isCurrent = item.active ?? (unified ? pathname === '/pesquisa-legislativa' : (pathname === '/' ? '/dashboard' : pathname) === item.route);
        const itemLink = item.disabled
          ? <div aria-disabled="true" title={`${item.label} (Indisponível)`} className={styles.navigationItem}>{content}</div>
          : <Link href={item.route} data-separated={item.separated || undefined} onMouseEnter={() => workspace.prepare(item.route)} onMouseLeave={workspace.cancel} onFocus={() => workspace.prepare(item.route)} onBlur={workspace.cancel} onClick={onNavigate} aria-current={isCurrent ? 'page' : undefined} title={collapsed ? itemLabel : undefined} className={styles.navigationItem}>{content}</Link>;
        if (!item.children?.length || collapsed) return <div key={item.route}>{itemLink}</div>;
        return <div key={item.route} className={styles.navigationBranch}>
          {itemLink}
          <div className={styles.navigationSubmenu} role="group" aria-label={`Submenus de ${itemLabel}`}>
            {item.children.map(child => {
              const ChildIcon = child.icon;
              const childCurrent = child.active ?? pathname === child.route;
              const childContent = <>{<ChildIcon className="w-[16px] h-[16px] shrink-0" />}{<span>{child.label}</span>}</>;
              if (child.disabled) return <div key={child.route} aria-disabled="true" title={`${child.label} (Indisponível)`} className={styles.navigationSubitem}>{childContent}</div>;
              return <Link key={child.route} href={child.route} onMouseEnter={() => workspace.prepare(child.route)} onMouseLeave={workspace.cancel} onFocus={() => workspace.prepare(child.route)} onBlur={workspace.cancel} onClick={onNavigate} aria-current={childCurrent ? 'page' : undefined} className={styles.navigationSubitem}>{childContent}</Link>;
            })}
          </div>
        </div>;
      });
    if (!group.label || collapsed || group.items.length === 1) return <div key={group.label} role="group" aria-label={group.label || label} className={styles.navigationGroup}>{group.label && !collapsed && <h2 className={styles.groupTitle}>{group.label}</h2>}{items}</div>;
    return <ThematicGroup key={group.label} name={group.label}>{items}</ThematicGroup>;
  });
}
