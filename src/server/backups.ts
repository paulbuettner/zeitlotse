import { readFile, rename, writeFile } from "node:fs/promises";
import { ApiError } from "@/server/api";
import { exists, file, getUpdateStatus, PICKUP_LIMIT_MS } from "@/server/updates";

/**
 * The app cannot reach the backups. scripts/list-backups.sh leaves their names in the status folder, and a service on the
 * server (scripts/enable-auto-backup.sh) carries out requests with scripts/web-backup.sh, which checks them again.
 */
export type Backup = { name: string; createdAt: string; bytes: number };
export type BackupJob = "idle" | "requested" | "running" | "success" | "failed" | "unresponsive";
export type BackupOverview = {
  automatic: boolean; lastAt: string | null; overdue: boolean;
  /** Null: the service that lists, creates and deletes backups is not set up. Newest first. */
  backups: Backup[] | null;
  job: BackupJob; jobAt: string | null;
};

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.dump\.gpg$/;
export const MAX_NAMES = 100;
/** As long as systemd lets the service run. */
const RUN_LIMIT_MS = 2 * 60 * 60_000;
const OVERDUE_MS = 36 * 60 * 60_000;

const read = (name: string) => readFile(/* turbopackIgnore: true */ file(name), "utf8").catch(() => null);

function parseList(text: string): Backup[] {
  return text.split("\n").flatMap((line) => {
    const [, seconds, bytes, name] = /^(\d+)(?:\.\d+)? (\d+) (.+)$/.exec(line) ?? [];
    return name && NAME.test(name) ? [{ name, createdAt: new Date(Number(seconds) * 1000).toISOString(), bytes: Number(bytes) }] : [];
  });
}

async function getJob(now: number): Promise<{ job: BackupJob; jobAt: string | null }> {
  const request = await exists("request/backup");
  if (request) return { job: now - request.mtimeMs > PICKUP_LIMIT_MS ? "unresponsive" : "requested", jobAt: request.mtime.toISOString() };
  const [, state, at] = /^(running|success|failed) (\S+)$/m.exec(await read("status/backup-state") ?? "") ?? [];
  if (!state || Number.isNaN(Date.parse(at))) return { job: "idle", jobAt: null };
  return { job: state === "running" && now - Date.parse(at) > RUN_LIMIT_MS ? "failed" : state as BackupJob, jobAt: at };
}

export async function getBackups(now = Date.now()): Promise<BackupOverview> {
  if (!await exists("status")) return { automatic: false, lastAt: null, overdue: false, backups: null, job: "idle", jobAt: null };
  const [automatic, last, list, job] = await Promise.all([exists("status/auto-backup"), exists("status/backup"), exists("status/web-backup").then((ready) => ready ? read("status/backup-list") : null), getJob(now)]);
  return {
    automatic: Boolean(automatic), lastAt: last?.mtime.toISOString() ?? null, overdue: Boolean(automatic) && now - (last ?? automatic)!.mtimeMs > OVERDUE_MS,
    backups: list === null ? null : parseList(list), ...job,
  };
}

/** Without names a new backup is created, otherwise the named ones are deleted. */
export async function requestBackup(names?: string[]): Promise<void> {
  const { backups, job } = await getBackups();
  if (!backups) throw new ApiError("Die Verwaltung der Backups ist auf diesem Server noch nicht eingerichtet.");
  if (job === "requested" || job === "running") throw new ApiError("Es läuft bereits ein Auftrag. Warte, bis er fertig ist.");
  if (["requested", "running"].includes((await getUpdateStatus()).state)) throw new ApiError("Es läuft gerade ein Update. Versuche es danach erneut.");
  if (names?.some((name) => !backups.some((backup) => backup.name === name))) throw new ApiError("Eines dieser Backups gibt es nicht mehr. Lade die Seite neu.", 404);
  if (names?.includes(backups[0]?.name)) throw new ApiError("Das neueste Backup lässt sich nicht löschen. Erstelle zuerst ein neues.");
  // Renamed when complete, because the service starts as soon as "backup" exists.
  await writeFile(/* turbopackIgnore: true */ file("request/backup.new"), (names ? ["delete", ...names] : ["create"]).join("\n") + "\n");
  await rename(/* turbopackIgnore: true */ file("request/backup.new"), /* turbopackIgnore: true */ file("request/backup"));
}
