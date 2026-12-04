# 04: Variables

**Shows:** `assertPlainJson()` and the `maxVariablesBytes` and `maxDepth` options of `exposeExponential()`.

```bash
npm run build && npm run examples -- 04
```

| Refused | Why |
|---|---|
| `Date`, `Map`, `Set`, class instances | not plain objects: send ISO strings, arrays, plain objects |
| `NaN`, `Infinity` | not JSON numbers |
| functions, `bigint`, `undefined` inside arrays and objects | not JSON values |
| keys `__proto__`, `constructor`, `prototype` | prototype pollution |
| symbol keys, getters | not data |
| deeper than `maxDepth` (32), larger than `maxVariablesBytes` (65 536 bytes of JSON) | limits |

The example calls the IPC channel **directly**, as code that bypasses the bridge could: the main process never trusts
the page.
