# 07: No keyring: plain text only by choice

**Shows:** `encryptionUsable()`, `SafeStorageLike`, the `allowPlaintext` option, and every refusal of the key store
around it.

```bash
npm run build && npm run examples -- 07
```

| System | `isEncryptionAvailable()` | Backend (Linux) | `encryptionUsable()` | `set()` without `allowPlaintext` |
|---|---|---|---|---|
| macOS (keychain), Windows (DPAPI) | true | none reported | true | encrypted |
| Linux with gnome-keyring / KWallet | true | `gnome_libsecret`, `kwallet5`, `kwallet6` ... | true | encrypted |
| Linux without a keyring | true | `basic_text` | **false** | refused |
| Linux, backend not known | true | `unknown` | **false** | refused |
| encryption not available | false | | **false** | refused |

`allowPlaintext: true` stores the key in clear (mode 0600). Decide it explicitly, for example after asking the user.
