/** Names the account the page was opened with, so that the server notices when someone else has signed in since. */
export const ACCOUNT_HEADER = "X-Zeitlotse-Account";

/** Set by the navigation around every page with a session. */
export const pageAccount = (): string | undefined => typeof document === "undefined" ? undefined : document.querySelector<HTMLElement>("[data-account]")?.dataset.account;

export function accountHeader(): Record<string, string> {
  const id = pageAccount();
  return id ? { [ACCOUNT_HEADER]: id } : {};
}

/** Missing on requests of the service worker, of downloads and of pages from before 0.7.5. */
export const isOtherAccount = (headers: Headers, userId: string): boolean => (headers.get(ACCOUNT_HEADER) ?? userId) !== userId;
export const OTHER_ACCOUNT = "In diesem Browser ist inzwischen ein anderes Konto angemeldet. Es wurde nichts gespeichert. Bitte lade die Seite neu.";
