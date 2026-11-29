import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { actionErrorMessage, friendlyLoadError } from "../src/lib/loadError.ts";

const en = (a: string) => a;
const ko = (...args: [string, string]) => args[1];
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

describe("actionErrorMessage", () => {
  it("keeps a short 4xx server message", () => {
    assert.equal(actionErrorMessage(http(409, { message: "You are already in a team." }), en, "fb"), "You are already in a team.");
    assert.equal(actionErrorMessage(http(400, { error: "Name is required" }), en, "fb"), "Name is required");
  });

  it("replaces 5xx, network errors and Axios boilerplate with the fallback", () => {
    assert.equal(actionErrorMessage(http(500, { message: "Internal error" }), en, "fb"), "fb");
    assert.equal(actionErrorMessage(new Error("Network Error"), en, "fb"), "fb");
    assert.equal(actionErrorMessage({ response: { status: 404, data: "<html>" }, message: "Request failed with status code 404" }, en, "fb"), "fb");
  });

  it("replaces long or stack-trace-like 4xx text", () => {
    assert.equal(actionErrorMessage(http(400, { message: "TypeError: x\n    at /srv/app.js:10" }), en, "fb"), "fb");
    assert.equal(actionErrorMessage(http(400, { message: "SequelizeDatabaseError: bad" }), en, "fb"), "fb");
    assert.equal(actionErrorMessage(http(400, { message: "x".repeat(200) }), en, "fb"), "fb");
  });

  it("still gives the friendly AI copy for a 429", () => {
    assert.match(actionErrorMessage(http(429, { code: "RATE_LIMITED", scope: "service", error: "quota" }), en, "fb"), /busy/);
  });
});
