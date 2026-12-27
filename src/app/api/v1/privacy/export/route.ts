import { accountCode } from "@/lib/account-code";
import { NO_STORE, readRoute, withTransaction } from "@/server/api";

export const runtime = "nodejs";

/** Everything stored about the own account, except secrets. A new table with user data belongs here as well. */
export const GET = readRoute("Der Datenexport konnte nicht erstellt werden.", async ({ userId }) => {
  // One query after another on one connection: all at once would take every connection of the app. The fixed
  // snapshot keeps the parts consistent with each other.
  const data = await withTransaction(async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const rows = async (sql: string) => (await client.query(sql, [userId])).rows;
    return {
      profile: await rows("SELECT id, name, email, image, timezone, federal_state, employer, personnel_number, time_card_number, time_format, role, email_verified, two_factor_enabled, onboarded_at, labour_hints, minor_until, entry_kinds, employer_from, employer_informed_at, employer_requested_at, password_reset_at, created_at, updated_at FROM app_users WHERE id = $1"),
      schedules: await rows("SELECT * FROM work_schedules WHERE user_id = $1 ORDER BY valid_from"),
      workdays: await rows("SELECT * FROM workdays WHERE user_id = $1 ORDER BY local_date"),
      entries: await rows("SELECT * FROM time_entries WHERE user_id = $1 ORDER BY starts_at"),
      absences: await rows("SELECT * FROM absences WHERE user_id = $1 ORDER BY starts_on"),
      templates: await rows("SELECT * FROM school_day_templates WHERE user_id = $1 ORDER BY valid_from"),
      schoolDays: await rows("SELECT * FROM school_days WHERE user_id = $1 ORDER BY local_date"),
      ledger: await rows("SELECT * FROM ledger_entries WHERE user_id = $1 ORDER BY created_at"),
      audit: await rows("SELECT action, entity_type, entity_id, reason, details, created_at, COALESCE(details->>'actorName', CASE WHEN actor_user_id = user_id THEN 'Du selbst' END) AS actor, actor_user_id FROM audit_events WHERE user_id = $1 ORDER BY created_at"),
      // Metadata only: tokens and key material are secrets, not disclosure content.
      sessions: await rows("SELECT created_at, updated_at, expires_at, ip_address, user_agent FROM session WHERE user_id = $1 ORDER BY created_at"),
      passkeys: await rows("SELECT name, device_type, backed_up, created_at FROM passkey WHERE user_id = $1 ORDER BY created_at"),
      standbyDays: await rows("SELECT * FROM standby_days WHERE user_id = $1 ORDER BY local_date"),
      calendarLinks: await rows("SELECT name, created_at FROM calendar_links WHERE user_id = $1 ORDER BY created_at"),
      notificationSettings: await rows("SELECT * FROM notification_settings WHERE user_id = $1"),
      notifications: await rows("SELECT o.event, o.local_date, o.status, o.attempts, o.created_at, o.finished_at, m.title, m.body FROM notification_outbox o LEFT JOIN admin_messages m ON m.id = o.message_id WHERE o.user_id = $1 ORDER BY o.created_at"),
      pushDevices: await rows("SELECT CASE WHEN ntfy IS NULL THEN 'browser' ELSE 'ntfy' END AS kind, created_at FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at"),
      vacationEntitlements: await rows("SELECT year, days, carried_days FROM vacation_entitlements WHERE user_id = $1 ORDER BY year"),
      dayNotes: await rows("SELECT local_date, note, updated_at FROM day_notes WHERE user_id = $1 ORDER BY local_date"),
    };
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    format: "zeitlotse-user-data-v1",
    profile: data.profile[0] ?? null,
    workSchedules: data.schedules,
    workdays: data.workdays,
    timeEntries: data.entries,
    absences: data.absences,
    schoolDayTemplates: data.templates,
    schoolDays: data.schoolDays,
    standbyDays: data.standbyDays,
    calendarLinks: data.calendarLinks,
    notificationSettings: data.notificationSettings[0] ?? null,
    notifications: data.notifications,
    pushDevices: data.pushDevices,
    vacationEntitlements: data.vacationEntitlements,
    dayNotes: data.dayNotes,
    ledgerEntries: data.ledger,
    // The code of the acting account stays the same when its name changes.
    auditEvents: data.audit.map(({ actor_user_id: actorId, ...event }) => ({ ...event, actorCode: actorId && accountCode(actorId) })),
    sessions: data.sessions,
    passkeys: data.passkeys,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="zeitlotse-datenexport.json"',
      "X-Content-Type-Options": "nosniff",
    },
  });
});
