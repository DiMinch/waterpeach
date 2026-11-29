"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export type WorkspaceNavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  badge?: number;
};

type WorkspaceMobileNavProps = {
  items: WorkspaceNavItem[];
  activeId: string;
  label: string;
  onSelect?: (id: string) => void;
};

export function WorkspaceMobileNav({
  items,
  activeId,
  label,
  onSelect,
}: WorkspaceMobileNavProps) {
  return (
    <nav className="workspace-mobile-nav" aria-label={label}>
      {items.map(({ id, label: itemLabel, icon: Icon, href, badge }) => {
        const active = activeId === id;
        const content = (
          <>
            <Icon size={21} strokeWidth={2} aria-hidden="true" />
            <span>{itemLabel}</span>
            {badge != null && badge > 0 && (
              <b
                className="workspace-nav-badge"
                aria-label={`${badge} mục cần xem`}
              >
                {badge > 9 ? "9+" : badge}
              </b>
            )}
          </>
        );

        return href ? (
          <Link
            key={id}
            href={href}
            className={active ? "is-active" : undefined}
            aria-current={active ? "page" : undefined}
          >
            {content}
          </Link>
        ) : (
          <button
            key={id}
            type="button"
            className={active ? "is-active" : undefined}
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect?.(id)}
          >
            {content}
          </button>
        );
      })}
    </nav>
  );
}
