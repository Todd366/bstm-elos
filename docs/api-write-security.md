# ELOS write API security

## Authenticated server-to-server write endpoints

These endpoints require the shared-secret guard in `api/_lib/auth.js`:

- `POST /api/receive-audit`
- `POST /api/feedback`
- `POST /api/outcomes`
- `POST /api/events` for server-side producer sources

Server producers send `x-elos-api-key`. The receiver fails closed:
- `503` when `ELOS_INGEST_KEY` is missing or shorter than 32 characters.
- `401` when the header is missing or does not match.
- Success only when the supplied key matches. Comparison uses Node's timing-safe byte comparison.

CORS preflight permits the `x-elos-api-key` header. The secret must remain server-side; never put it in browser JavaScript or a `NEXT_PUBLIC_*` variable.

## Browser event compatibility

Marketplace and FlowLedger currently send `POST /api/events` directly from browser code. A server secret cannot safely be embedded in those clients.

To preserve their existing event delivery without pretending browser events are authenticated, the branch keeps only these exact source labels on a separate low-trust path:

- `marketplace`
- `flowledger`

Those events are size-limited to 32 KiB, schema-checked, stored with `metadata.ingestionTrust = UNVERIFIED_CLIENT`, `confidence = null`, and the existing `RECEIVED` status for schema compatibility. Their source labels are client-supplied and therefore are not proof of identity. They must not be used as verified evidence or trusted outcomes.

All other event sources, including server-side `cablink` and `bstm-activation`, require the shared key and are marked `SERVER_AUTHENTICATED` after the guard succeeds.

This low-trust path preserves the existing browser integrations, but it is not a substitute for distributed rate limiting. A shared rate-limit store remains a follow-up security requirement.

## Separate public trial-save route

`POST /api/save-trial` is currently called directly by the browser-based ELOS trial form and does not use the shared-secret guard. A server secret cannot safely be added to that browser call. It remains a separate public ingestion surface and needs a user/session-authenticated or other abuse-resistant design before it can be treated as protected. This branch does not silently break the existing browser trial-save workflow.

## Staged rollout — do not merge/deploy until every producer is ready

1. Inventory every ELOS write producer and verify its server-side header support.
2. Generate a high-entropy secret in a password/secret manager; do not commit or paste it into source files.
3. Configure the same `ELOS_INGEST_KEY` as a server-only variable in ELOS and each server-side producer deployment.
4. Update CabLink and Activation to require their server-side key before attempting protected events.
5. Confirm Marketplace and FlowLedger events are labelled unverified and cannot affect trusted evidence/outcome calculations.
6. Validate valid requests, missing/incorrect key rejection, payload limits, and normal event delivery in preview/staging.
7. Deploy producer updates and the ELOS receiver in a coordinated window.
8. Monitor 401/503 responses and confirm expected ingestion from every producer.

## Test

Run:

```bash
node --test tests/*.test.js
```

The tests cover missing configuration, short configuration, missing/wrong/mismatched-length credentials, successful authentication, CORS preflight, and the browser-source allowlist.
