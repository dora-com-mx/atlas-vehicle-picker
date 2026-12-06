# Local distribution review

The owner approved MIT for this standalone browser SDK. The original 2.0.3 manifest was UNLICENSED; its private registry, original manifest, server, assets, and history are not distributed. This is a new candidate, not a byte-identical republication. The MIT grant in LICENSE covers the candidate code, not third-party dependencies.

`license-inventory.json` inventories installed packages from the SDK and Linux example/test hosts by exact version, lockfile SPDX field and installed notice hashes. The SDK runtime closure is Lit and its BSD-3-Clause packages, `@types/trusted-types` (MIT) and Valibot (MIT). The shim `@lit-labs/ssr-dom-shim@1.6.0` has no separate LICENSE in its installed package: its index.js has the Google LLC copyright and BSD-3-Clause SPDX header. React and React DOM are optional host peers. TypeScript, Playwright and esbuild are build/test tools, not bundled runtime code.

`pack-allowlist.txt` is the exact archive member list (strip `package/`); the two clean packs were checked against it. Only SDK ESM, declarations, root README, LICENSE and package.json ship. No third-party implementation, demo bundle, credentials, fixtures or license-review material is embedded in the SDK tarball. Adopters distributing their own compiled bundles must preserve applicable third-party notices. This inventory is not independent release sign-off.
