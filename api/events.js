const { applyCors } = require("./_lib/cors");
const { requireApiKey, isPublicClientEventSource } = require("./_lib/auth");
const store = require("./_lib/supabase");

// Browser applications cannot safely hold a server secret. Their events are
// accepted only as explicitly unverified observations; server producers must
// authenticate with ELOS_INGEST_KEY.
const VALID_ENTITY_TYPES = [
  "USER", "BUSINESS", "CUSTOMER", "DEPARTMENT", "ROOM", "PROJECT", "TASK",
  "TRIAL", "OPPORTUNITY", "SERVICE", "PRODUCT", "TRANSACTION", "DOCUMENT",
  "CAMPAIGN", "RECOMMENDATION", "OUTCOME",
];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

module.exports = async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") {
    res.status(405).json({ error: "Only POST allowed" });
    return;
  }

  const body = isPlainObject(req.body) ? req.body : {};
  const source = typeof body.source === "string" ? body.source : "unknown";
  const publicClient = isPublicClientEventSource(source);

  // The public browser path is intentionally low-trust. All other sources
  // must prove possession of the server-side shared key.
  if (!publicClient && !requireApiKey(req, res)) return;

  let bodyBytes;
  try {
    bodyBytes = Buffer.byteLength(JSON.stringify(body), "utf8");
  } catch {
    res.status(400).json({ error: "Request body must be valid JSON." });
    return;
  }
  if (bodyBytes > 32 * 1024) {
    res.status(413).json({ error: "Event payload exceeds the 32 KiB limit." });
    return;
  }

  if (typeof body.event_type !== "string" ||
      !/^[A-Z0-9_:-]{1,100}$/.test(body.event_type)) {
    res.status(400).json({ error: "event_type must be 1–100 uppercase letters, numbers, underscores, colons or hyphens." });
    return;
  }
  if (body.entity_type && !VALID_ENTITY_TYPES.includes(body.entity_type)) {
    res.status(400).json({ error: `entity_type must be one of: ${VALID_ENTITY_TYPES.join(", ")}` });
    return;
  }
  if (body.data !== undefined && !isPlainObject(body.data)) {
    res.status(400).json({ error: "data must be a JSON object." });
    return;
  }
  if (body.metadata !== undefined && !isPlainObject(body.metadata)) {
    res.status(400).json({ error: "metadata must be a JSON object." });
    return;
  }

  const event = {
    event_type: body.event_type,
    source,
    entity_type: body.entity_type || null,
    entity_id: body.entity_id == null ? null : String(body.entity_id).slice(0, 200),
    department_id: body.department_id || null,
    room_id: body.room_id || null,
    actor_id: body.actor_id || null,
    data: body.data || {},
    metadata: {
      ...(body.metadata || {}),
      ...(publicClient ? { ingestionTrust: "UNVERIFIED_CLIENT" } : { ingestionTrust: "SERVER_AUTHENTICATED" }),
    },
    confidence: publicClient ? null : (typeof body.confidence === "number" ? body.confidence : null),
    status: publicClient ? "UNVERIFIED" : "RECEIVED",
  };

  const result = await store.insertEvent(event);
  if (!result.stored) {
    res.status(502).json({ received: true, stored: false, error: result.error });
    return;
  }
  res.status(200).json({
    received: true,
    stored: true,
    event_id: result.event_id,
    trust: publicClient ? "UNVERIFIED_CLIENT" : "SERVER_AUTHENTICATED",
  });
};
