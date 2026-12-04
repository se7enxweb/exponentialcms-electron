# 05: Errors

**Shows:** `errorResult()`, `ExponentialBridgeResult`, `ExponentialBridgeErrorCode`, the redaction of credentials, and
the `Error` the bridge throws in the page.

```bash
npm run build && npm run examples -- 05
```

| `kind` of the client error | Message the page gets |
|---|---|
| `graphql` | the server's message, with `expk_...` keys and `Bearer`/`Basic` credentials replaced by `[redacted]`, at most 1000 characters |
| `http` | The site answered with an error |
| `rate-limited` | Too many requests; try again later |
| `shield-challenge` | The site asked for a challenge this app cannot answer |
| `network` | The site cannot be reached |
| `timeout` | The request timed out |
| `aborted` | The request was aborted |
| `invalid-response` | The site sent an answer that cannot be read |
| anything else | The request failed |

The raw channel answer also carries `kind`, `status` and the GraphQL `codes`; the bridge's `Error` carries only
`code: message`.
