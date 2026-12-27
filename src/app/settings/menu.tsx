"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/icon";
import { PageTitle } from "./ui";

export type MenuItem = { href: string; title: string; text: string; icon: IconName; /** Something is missing or wrong there. */ warning?: string };
export type MenuGroup = { title: string; items: MenuItem[] };

/** Overview of an area: groups of links, one page per topic. */
export function Menu({ title, intro, groups, children }: { title: string; intro?: React.ReactNode; groups: MenuGroup[]; children?: React.ReactNode }) {
  return (
    <main className="zeit-settings-page mx-auto max-w-3xl">
      <h1 className="mt-2 text-3xl font-bold">{title}</h1>
      {intro}
      {groups.map((group) => (
        <nav key={group.title} aria-label={group.title} className="mt-7">
          <h2 className="px-1 text-sm font-bold text-[var(--muted)]">{group.title}</h2>
          <ul className="zeit-menu">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>
                  <span className="zeit-menu-icon"><Icon name={item.icon} size={20} /></span>
                  <span className="min-w-0 flex-1"><strong>{item.title}</strong><span className="zeit-menu-text">{item.text}</span>{item.warning && <span className="zeit-menu-warning">{item.warning}</span>}</span>
                  <Icon name="chevron" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ))}
      {children}
    </main>
  );
}

/** One topic. A section with the same title as the page does not repeat it. */
export function TopicPage({ title, back, children }: { title: string; back: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <main className="zeit-settings-page mx-auto max-w-3xl">
      <Link href={back.href}>← {back.label}</Link>
      <h1 className="text-3xl font-bold">{title}</h1>
      <PageTitle value={title}>{children}</PageTitle>
    </main>
  );
}
