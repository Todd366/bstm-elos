const { timingSafeEqual } = require("node:crypto");

/**
 * Shared-secret authentication for server-to-server ELOS write endpoints.
 *
 * ELOS_INGEST_KEY is mandatory. Missing server configuration fails closed
 * with 503; missing or incorrect caller credentials fail with 401.
 *
 * Producers send: x-elos-api-key: <shared secret>
 */
function requireApiKey(req, res) {
  const expected = process.env.ELOS_INGEST_KEY;

  if (typeof expected !== "string" || expected.length < 32) {
    console.error("ELOS_INGEST_KEY is missing or too short; refusing write request.");
    res.status(503).json({ error: "Write endpoint authentication is not configured." });
    return false;
  }

  const provided = req?.headers?.["x-elos-api-key"];
  if (typeof provided !== "string") {
    res.status(401).json({ error: "Missing or invalid x-elos-api-key header." });
    return false;
  }

  const expectedBytes = Buffer.from(expected, "utf8");
  const providedBytes = Buffer.from(provided, "utf8");
  const matches =
    expectedBytes.length === providedBytes.length &&
    timingSafeEqual(expectedBytes, providedBytes);

  if (!matches) {
    res.status(401).json({ error: "Missing or invalid x-elos-api-key header." });
    return false;
  }

  return true;
}

const PUBLIC_CLIENT_EVENT_SOURCES = new Set(["marketplace", "flowledger"]);

function isPublicClientEventSource(source) {
  return PUBLIC_CLIENT_EVENT_SOURCES.has(source);
}

module.exports = { requireApiKey, isPublicClientEventSource };
