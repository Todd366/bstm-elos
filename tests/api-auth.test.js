const test = require("node:test");
const assert = require("node:assert/strict");
const { requireApiKey, isPublicClientEventSource } = require("../api/_lib/auth");
const { applyCors } = require("../api/_lib/cors");

function responseRecorder() {
  return {
    statusCode: null,
    payload: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    end() { this.ended = true; },
  };
}

const previousKey = process.env.ELOS_INGEST_KEY;

test.after(() => {
  if (previousKey === undefined) delete process.env.ELOS_INGEST_KEY;
  else process.env.ELOS_INGEST_KEY = previousKey;
});

test("fails closed with 503 when the shared key is missing", () => {
  delete process.env.ELOS_INGEST_KEY;
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: {} }, res), false);
  assert.equal(res.statusCode, 503);
  assert.match(res.payload.error, /not configured/i);
});

test("fails closed with 503 when the configured key is too short", () => {
  process.env.ELOS_INGEST_KEY = "short";
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: { "x-elos-api-key": "short" } }, res), false);
  assert.equal(res.statusCode, 503);
});

test("rejects missing credentials with 401", () => {
  process.env.ELOS_INGEST_KEY = "a".repeat(40);
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: {} }, res), false);
  assert.equal(res.statusCode, 401);
});

test("rejects incorrect credentials with 401", () => {
  process.env.ELOS_INGEST_KEY = "a".repeat(40);
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: { "x-elos-api-key": "b".repeat(40) } }, res), false);
  assert.equal(res.statusCode, 401);
});

test("rejects a credential with a different byte length without throwing", () => {
  process.env.ELOS_INGEST_KEY = "a".repeat(40);
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: { "x-elos-api-key": "a" } }, res), false);
  assert.equal(res.statusCode, 401);
});

test("accepts the exact configured shared key", () => {
  process.env.ELOS_INGEST_KEY = "a".repeat(40);
  const res = responseRecorder();

  assert.equal(requireApiKey({ headers: { "x-elos-api-key": "a".repeat(40) } }, res), true);
  assert.equal(res.statusCode, null);
});

test("CORS preflight permits the shared-key header without executing the write", () => {
  const res = responseRecorder();
  const handled = applyCors({ method: "OPTIONS" }, res);

  assert.equal(handled, true);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Access-Control-Allow-Headers"], "Content-Type, x-elos-api-key");
  assert.equal(res.ended, true);
});

test("only known browser producers use the unverified client-event path", () => {
  assert.equal(isPublicClientEventSource("marketplace"), true);
  assert.equal(isPublicClientEventSource("flowledger"), true);
  assert.equal(isPublicClientEventSource("cablink"), false);
  assert.equal(isPublicClientEventSource("bstm-activation"), false);
  assert.equal(isPublicClientEventSource("business-health-audit"), false);
  assert.equal(isPublicClientEventSource("unknown"), false);
});
