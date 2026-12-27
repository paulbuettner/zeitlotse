"use client";

import { useEffect, useState } from "react";
import { useAccount } from "@/components/account";
import { ThemeSettings } from "@/components/theme-settings";
import { useTimeFormat } from "@/components/time-format";
import { apiFetch, errorText } from "@/lib/api-client";
import { TopicPage } from "./menu";
import { AccessLogSection } from "./sections/access-log-section";
import { DeleteAccountSection } from "./sections/delete-account-section";
import { EntryKindsSection } from "./sections/entry-kinds-section";
import { ExportSection } from "./sections/export-section";
import { InstallSection } from "./sections/install-section";
import { LabourHintsSection } from "./sections/labour-hints-section";
import { ProfileSection } from "./sections/profile-section";
import { QuickStampSection } from "./sections/quick-stamp-section";
import { ReportDetailsSection } from "./sections/report-details-section";
import { ScheduleSection } from "./sections/schedule-section";
import { TimeEntrySection } from "./sections/time-entry-section";
import { TimeFormatSection } from "./sections/time-format-section";
import type { Profile, Run } from "./types";

export function SettingsClient({ slug, title, timezone }: { slug: string; title: string; timezone: string }) {
  const timeFormat = useTimeFormat();
  const { managedBy } = useAccount();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const needsProfile = ["profile", "labour-hints", "entry-kinds"].includes(slug);

  useEffect(() => { if (needsProfile) void apiFetch<Profile>("/api/v1/profile").then(setProfile).catch((error: unknown) => setMessage(errorText(error))); }, [needsProfile]);

  const run: Run = async (task) => {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() || "Änderung gespeichert."); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  };
  const props = { timezone, busy, run };

  return (
    <TopicPage title={title} back={{ href: "/settings", label: "Einstellungen" }}>
      {/* Sticky, because some forms are far below the top. */}
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      {slug === "schedules" && <ScheduleSection key={timeFormat} {...props} />}
      {slug === "entries" && <TimeEntrySection {...props} />}
      {slug === "entry-kinds" && profile && !managedBy && <EntryKindsSection {...props} profile={profile} />}
      {slug === "quick-stamp" && <QuickStampSection {...props} />}
      {slug === "labour-hints" && profile && <LabourHintsSection {...props} profile={profile} />}
      {slug === "display" && <><ThemeSettings /><TimeFormatSection {...props} /></>}
      {slug === "install" && <InstallSection {...props} />}
      {slug === "profile" && <><ProfileSection {...props} profile={profile} />{profile && <ReportDetailsSection {...props} profile={profile} />}</>}
      {slug === "privacy" && <><AccessLogSection timezone={timezone} /><ExportSection />{!managedBy && <DeleteAccountSection {...props} />}</>}
    </TopicPage>
  );
}
