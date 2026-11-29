import { describe, expect, it } from "vitest";

import { actionErrorMessage, friendlyLoadError } from "./loadError";

const en = (a: string) => a;
const ko = (...args: [string, string]) => args[1];
const http = (status: number, data: unknown) => ({ response: { status, data }, message: "Request failed with status code " + status });

describe("friendlyLoadError", () => {
  it("returns the fallback for plain errors and never the raw message", () => {
    const out = friendlyLoadError(new Error("SequelizeDatabaseError: SELECT * FROM users"), en, "Could not load");
    expect(out).toBe("Could not load");
  });

  it("ignores a raw server error string on a 500", () => {
    const out = friendlyLoadError(http(500, { error: "TypeError: x is undefined\n    at /srv/app.js:10" }), en, "Could not load");
    expect(out).toBe("Could not load");
  });

  it("handles non-error values", () => {
    expect(friendlyLoadError(undefined, en, "fb")).toBe("fb");
    expect(friendlyLoadError("boom", en, "fb")).toBe("fb");
  });

  it("uses the daily limit copy for the per-user 429", () => {
    const out = friendlyLoadError(http(429, { code: "RATE_LIMITED", scope: "user", retryAfterSeconds: 7200 }), en, "fb");
    expect(out).toMatch(/today's AI limit/);
    expect(out).toMatch(/2 hours/);
  });

  it("uses the busy copy for other 429s and the unavailable copy for 503", () => {
    expect(friendlyLoadError(http(429, { code: "RATE_LIMITED", scope: "service" }), en, "fb")).toMatch(/busy/);
    expect(friendlyLoadError(http(503, { code: "AI_UNAVAILABLE", error: "Gemini exploded" }), en, "fb")).toMatch(/isn't available/);
  });

  it("is bilingual and never leaks the raw error in Korean either", () => {
    const out = friendlyLoadError(http(503, { error: "Gemini exploded" }), ko, "fb");
    expect(out).toMatch(/사용할 수 없어요/);
    expect(out).not.toMatch(/Gemini/);
  });
});

describe("actionErrorMessage", () => {
  it("keeps a short 4xx server message", () => {
    expect(actionErrorMessage(http(409, { message: "You are already in a team." }), en, "fb")).toBe("You are already in a team.");
    expect(actionErrorMessage(http(400, { error: "Name is required" }), en, "fb")).toBe("Name is required");
  });

  it("replaces 5xx, network errors and Axios boilerplate with the fallback", () => {
    expect(actionErrorMessage(http(500, { message: "Internal error" }), en, "fb")).toBe("fb");
    expect(actionErrorMessage(new Error("Network Error"), en, "fb")).toBe("fb");
    expect(actionErrorMessage({ response: { status: 404, data: "<html>" }, message: "Request failed with status code 404" }, en, "fb")).toBe("fb");
  });

  it("replaces long or stack-trace-like 4xx text", () => {
    expect(actionErrorMessage(http(400, { message: "TypeError: x\n    at /srv/app.js:10" }), en, "fb")).toBe("fb");
    expect(actionErrorMessage(http(400, { message: "SequelizeDatabaseError: bad" }), en, "fb")).toBe("fb");
    expect(actionErrorMessage(http(400, { message: "x".repeat(200) }), en, "fb")).toBe("fb");
  });

  it("still gives the friendly AI copy for a 429", () => {
    expect(actionErrorMessage(http(429, { code: "RATE_LIMITED", scope: "service", error: "quota" }), en, "fb")).toMatch(/busy/);
  });
});
