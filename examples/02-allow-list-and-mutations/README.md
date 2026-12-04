# 02: The allow-list and mutations

**Shows:** `ExponentialOperation`, the `operations` option of `exposeExponential()`, the setup checks (no document; a
mutation without `mutation: true`), and `unknown-operation`.

```bash
npm run build && npm run examples -- 02
```

- The page sends a **name** and **variables**. It can never send a GraphQL document: a document passed as a name is
  just an unknown name.
- A document whose first operation is a mutation must be marked `mutation: true`, or `exposeExponential()` throws at
  start-up. That keeps a write from hiding in a list of reads.
- Mutations are sent as `POST` and never retried by the client (a retry could run them twice).
