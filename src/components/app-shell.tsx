"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BrandLogo } from "@/components/brand";
import { Icon, type IconName } from "@/components/icon";
import { decorFor } from "@/domain/decor/decor";
import { apiFetch, errorText } from "@/lib/api-client";
import { currentPushSubscription } from "@/lib/push";
import { signOutAndClear } from "@/lib/sign-out";
import { useOnline } from "@/lib/use-online";

type Item = { href: string; label: string; icon: IconName };

const mainItems: Item[] = [
  { href: "/", label: "Übersicht", icon: "clock" },
  { href: "/calendar", label: "Kalender", icon: "calendar" },
  { href: "/reports", label: "Auswertungen", icon: "chart" },
  { href: "/settings", label: "Einstellungen", icon: "settings" },
];
const moreItems: Item[] = [
  { href: "/security", label: "Sicherheit", icon: "shield" },
  { href: "/diagnostics", label: "Fehlerbericht", icon: "report" },
];
const employerItem: Item = { href: "/employer", label: "Mitarbeitende", icon: "users" };
const adminItem: Item = { href: "/admin", label: "Administration", icon: "server" };

/** Pieces falling behind the logo; styles and pictures are in globals.css. */
const fall = <div className="zeit-decor-fall" aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <i key={index} />)}</div>;
const never = () => () => undefined;

/** Navigation around every page of a signed-in account: a sidebar, on phones a bar at the bottom. */
export function AppShell({ decor: allowed, userId, isAdmin, employer, notice, children }: { decor: { seasons: boolean; holidays: boolean }; userId: string; isAdmin: boolean; employer: boolean; notice: "request" | "password" | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const online = useOnline();
  // Mere decoration, so the day of the device is enough. The server does not know it.
  const decor = useSyncExternalStore(never, () => decorFor(new Date(), allowed), () => null);
  const [error, setError] = useState("");
  const more = [...(isAdmin && employer ? [employerItem] : []), ...moreItems, ...(isAdmin ? [adminItem] : [])];
  const isActive = ({ href }: Item) => href === "/" ? pathname === "/" : pathname.startsWith(href);
  const link = (item: Item, className: string) => (
    <Link key={item.href} href={item.href} aria-current={isActive(item) ? "page" : undefined} className={className}><Icon name={item.icon} size={20} /><span>{item.label}</span></Link>
  );

  // A new sign-in on this device takes over its push messages, so that they end with this one.
  useEffect(() => {
    void currentPushSubscription()
      .then((subscription) => subscription && apiFetch("/api/v1/notifications/push", { method: "PATCH", body: { endpoint: subscription.endpoint } }))
      .catch(() => undefined);
  }, [userId]);

  async function signOut() {
    setError("");
    try { await signOutAndClear(); } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Abmeldung fehlgeschlagen.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  async function confirmReset() {
    try { await apiFetch("/api/v1/assignment", { method: "POST", body: { action: "password_seen" } }); router.refresh(); }
    catch (reason) { setError(errorText(reason)); }
  }

  const status = <span className={"zeit-connection" + (online ? "" : " is-offline")}><i />{online ? "Verbunden" : "Offline"}</span>;

  return (
    <div className="zeit-app zeit-shell" data-account={userId} data-decor={decor ?? undefined}>
      <aside className="zeit-sidebar">
        {decor && fall}
        <BrandLogo variant="compact" className="zeit-sidebar-brand" />
        <nav className="zeit-nav" aria-label="Hauptnavigation">{[...mainItems, ...more].map((item) => link(item, "zeit-nav-link"))}</nav>
        <div className="zeit-sidebar-bottom">
          {status}
          <button onClick={signOut} className="zeit-nav-link"><Icon name="logout" size={20} /><span>Abmelden</span></button>
        </div>
      </aside>
      <div className="zeit-main">
        <header className="zeit-mobile-header">
          {decor && fall}
          <BrandLogo variant="compact" />
          {status}
          <button onClick={signOut} className="zeit-mobile-signout"><Icon name="logout" size={16} /> Abmelden</button>
        </header>
        {error && <p role="alert" className="zeit-shell-error">{error}</p>}
        {notice === "request" && <p role="status" className="zeit-shell-notice">Dein Arbeitgeber möchte dieses Konto verwalten. <Link href="/assignment">Anfrage ansehen</Link></p>}
        {notice === "password" && <p role="status" className="zeit-shell-notice">Dein Passwort wurde zurückgesetzt. Warst du das nicht, ändere es sofort unter <Link href="/security">Sicherheit</Link>. <button onClick={() => void confirmReset()}>Das war ich</button></p>}
        {children}
      </div>
      <nav className="zeit-tabbar" aria-label="Hauptnavigation">
        {mainItems.map((item) => link(item, "zeit-tab"))}
        <details key={pathname}>
          <summary className="zeit-tab" aria-current={more.some(isActive) ? "page" : undefined}><Icon name="more" size={20} /><span>Mehr</span></summary>
          <div className="zeit-tab-menu">{more.map((item) => link(item, "zeit-nav-link"))}</div>
        </details>
      </nav>
    </div>
  );
}
