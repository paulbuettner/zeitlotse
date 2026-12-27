import { afterEach, describe, expect, it, vi } from "vitest";
import { readClientDiagnostics, recordClientDiagnostic, sanitizeDiagnosticText } from "./diagnostics";

describe("error log of the browser", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("is kept apart for each account", () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) } });
    const open = (account?: string) => vi.stubGlobal("document", { querySelector: () => account ? { dataset: { account } } : null });
    const record = (message: string) => recordClientDiagnostic({ type: "runtime_error", message });
    const messages = () => readClientDiagnostics().map((event) => event.message);

    open("first");
    record("one");
    record("two");
    expect(messages()).toEqual(["one", "two"]);
    open("second");
    expect(messages()).toEqual([]);
    record("three");
    expect(messages()).toEqual(["three"]);
    expect([...stored.values()].join()).not.toContain("one");
  });
});

describe("sanitizeDiagnosticText", () => {
  it("redacts email addresses and bearer tokens", () => {
    const value = sanitizeDiagnosticText("User paul@example.com sent Bearer abc.def.ghi");
    expect(value).not.toContain("paul@example.com");
    expect(value).not.toContain("abc.def.ghi");
    expect(value).toContain("[redacted-email]");
    expect(value).toContain("Bearer [redacted]");
  });

  it("redacts credential-like values and URL query strings", () => {
    const value = sanitizeDiagnosticText("password=hunter2 token:secret https://example.test/api?token=abc");
    expect(value).not.toContain("hunter2");
    expect(value).not.toContain("token:secret");
    expect(value).not.toContain("?token=abc");
  });

  it("limits very long diagnostic text", () => {
    expect(sanitizeDiagnosticText("x".repeat(9_000))).toHaveLength(8_000);
  });
});
