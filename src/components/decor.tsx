"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { decorFor } from "@/domain/decor/decor";

export type AllowedDecor = { seasons: boolean; holidays: boolean };

const never = () => () => undefined;

/** Mere decoration, so the day of the device is enough. The server does not know it. */
export const useDecor = (allowed: AllowedDecor) => useSyncExternalStore(never, () => decorFor(new Date(), allowed), () => null);

/** Falling pieces; styles and pictures are in globals.css. */
export const decorFall = <div className="zeit-decor-fall" aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <i key={index} />)}</div>;

// Spread evenly without looking regular; the same on every visit.
const pieces = Array.from({ length: 20 }, (_, index) => ({
  "--x": `${(index * 37 + 3) % 100}%`, "--y": `${(index * 23 + 5) % 48}%`,
  "--size": 1 + (index * 7) % 10 / 8, "--speed": 1 + (index * 3) % 10 / 10, "--start": (index * index * 7 + index * 3) % 20 / 20,
}) as CSSProperties);

/** Background of the pages before signing in, with a landscape for the day. */
export function LoginBackdrop({ allowed, children }: { allowed: AllowedDecor; children: React.ReactNode }) {
  const decor = useDecor(allowed);
  return (
    <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10" data-decor={decor ?? undefined}>
      {decor && <div className="zeit-decor-fall" aria-hidden="true">{pieces.map((style, index) => <i key={index} style={style} />)}</div>}
      {children}
    </main>
  );
}
