import { ApiError, NO_STORE, readRoute } from "@/server/api";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { loadDayDetails, loadPerson } from "@/server/report-details";
import { renderReport, reportFileName } from "@/server/report-pdf";
import { loadSummary, parseReportRange } from "@/server/summary";

export const runtime = "nodejs";
const requests = new AttemptLimiter(30, 15 * 60_000);

export const GET = readRoute("PDF konnte nicht erstellt werden.", async ({ userId, query, employer }) => {
  const { from, to } = parseReportRange(query);
  // Drawing a whole year keeps the only app process busy, and with it everybody else.
  const key = (employer ? "employer|" : "") + userId;
  if (requests.isBlocked(key)) throw new ApiError("Zu viele PDF-Dateien in kurzer Zeit. Versuche es in 15 Minuten erneut.", 429);
  requests.record(key);
  const [summary, details, person] = await Promise.all([loadSummary(userId, from, to, employer), loadDayDetails(userId, from, to, employer), loadPerson(userId)]);
  const pdf = await renderReport({ summary, details, person });
  return new Response(new Uint8Array(pdf), {
    headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${reportFileName(summary)}"` },
  });
});
