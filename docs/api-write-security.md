# ELOS write API security

## Server-to-server write endpoints

These endpoints use the shared-secret guard in `api/_lib/auth.js`:

- `POST /api/receive-audit`
- `POST /api/events`
- `POST /api/feedback`
- `POST /api/outcomes`

Each producer must send `x-elos-api-key`. The receiver now fails closed:
- `503` when `ELOS_INGEST_KEY` is missing or shorter than 32 characters.
- `401` when the header is missing or does not match.
- Success only when the supplied key matches. Comparison uses Node's timing-safe byte comparison.

CORS preflight allows the `x-elos-api-key` header. The secret must remain server-side; never put it in browser JavaScript or a `NEXT_PUBLIC_*` variable.

## Staged rollout — do not merge/deploy until every producer is ready

The current production ELOS deployment has historically allowed writes when the key is unset. This branch intentionally changes that behaviour. Deploying the receiver before configuring the secret and migrating every producer will cause protected writes to return 503 or 401.

Known producer source identifiers in `receive-audit` include:
- `business-health-audit`
- `cablink`
- `flowledger`
- `marketplace`

The current Health Audit integration is being prepared to send the header from its server-side API. The remaining producers' actual deployment configuration and header support must be verified before rollout; do not infer that they are ready.

Recommended rollout:
1. Inventory every caller of the protected write endpoints, including non-audit producers.
2. Add server-side header support to each producer without exposing the key to browsers.
3. Generate one high-entropy secret in a password/secret manager; configure the same value as server-only `ELOS_INGEST_KEY` in ELOS and each producer deployment.
4. Validate authenticated requests and missing/wrong-key rejection in preview/staging.
5. Deploy producer updates and receiver in a coordinated window.
6. Monitor 401/503 responses and confirm expected ingestion from each producer.

## Separate public trial-save route

`POST /api/save-trial` is currently called directly by the browser-based ELOS trial form and does not use the shared-secret guard. A server secret cannot safely be added to that browser call. It remains a separate public ingestion surface and needs a user/session-authenticated or other abuse-resistant design before it can be treated as protected. This branch does not silently break the existing browser trial-save workflow.

## Test

Run:

```bash
node --test tests/*.test.js
```

The tests cover missing configuration, short configuration, missing/wrong/mismatched-length credentials, successful authentication, and CORS preflight.
