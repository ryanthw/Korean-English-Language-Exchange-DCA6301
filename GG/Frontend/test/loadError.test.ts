import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { friendlyLoadError } from "../src/lib/loadError.ts";

const en = (a: string, _b: string) => a;
const ko = (_a: string, b: string) => b;
const http = (status: number, data: unknown) => ({ response: { status, data }, message: "Request failed with status code " + status });

describe("friendlyLoadError", () => {
  it("returns the fallback for plain errors and never the raw message", () => {
    const out = friendlyLoadError(new Error("SequelizeDatabaseError: SELECT * FROM users"), en, "Could not load");
    assert.equal(out, "Could not load");
  });

  it("ignores a raw server error string on a 500", () => {
    const out = friendlyLoadError(http(500, { error: "TypeError: x is undefined\n    at /srv/app.js:10" }), en, "Could not load");
    assert.equal(out, "Could not load");
  });

  it("handles non-error values", () => {
    assert.equal(friendlyLoadError(undefined, en, "fb"), "fb");
    assert.equal(friendlyLoadError("boom", en, "fb"), "fb");
  });

  it("uses the daily limit copy for the per-user 429", () => {
    const out = friendlyLoadError(http(429, { code: "RATE_LIMITED", scope: "user", retryAfterSeconds: 7200 }), en, "fb");
    assert.match(out, /today's AI limit/);
    assert.match(out, /2 hours/);
  });

  it("uses the busy copy for other 429s and the unavailable copy for 503", () => {
    assert.match(friendlyLoadError(http(429, { code: "RATE_LIMITED", scope: "service" }), en, "fb"), /busy/);
    assert.match(friendlyLoadError(http(503, { code: "AI_UNAVAILABLE", error: "Gemini exploded" }), en, "fb"), /isn't available/);
  });

  it("is bilingual and never leaks the raw error in Korean either", () => {
    const out = friendlyLoadError(http(503, { error: "Gemini exploded" }), ko, "fb");
    assert.match(out, /사용할 수 없어요/);
    assert.doesNotMatch(out, /Gemini/);
  });
});
