# Atlas Vehicle Picker

A browser SDK for selecting an exact catalog vehicle. A text match is not a selection: submit the selected identity, and discard it when the user edits the label.

**Customer release: v2.0.4 self-hosted ZIP; no npm registry release.** Download the versioned kit from the [GitHub v2.0.4 release](https://github.com/dora-com-mx/atlas-vehicle-picker/releases/tag/v2.0.4) and verify its ZIP SHA-256: `e79794140bd879ee0eedcd09f3afd9356670fe796cbcb5d929ad624ad4393a32`. The kit contains a browser-ready ESM module, synthetic demo, MIT/third-party notices, and a same-origin catalog backend contract. Customers do not need npm or a build step. The npm name `@dora-com-mx/vehicle-picker` is only a provisional manifest identity with publication disabled (`private: true`). Version `2.0.4` identifies this standalone SDK, not the earlier private artifact.

## Try it locally (Node 22, npm 10)

```sh
npm ci
npm run typecheck
npm test                  # rebuilds from source before running
npm pack                  # prepack cleans and builds dist
```

Run either complete browser host without a registry release. From this checkout:

```sh
HOST=plain                # or react
DEMO=$(mktemp -d)
cp -R "examples/$HOST/." "$DEMO/"
cp dora-com-mx-vehicle-picker-2.0.4.tgz "$DEMO/picker.tgz"
(cd "$DEMO" && npm install && npm run build && npm start)
```

Open the printed loopback address, search for `Comet`, select by keyboard or pointer, and inspect the submitted form JSON. Editing the label invalidates that identity; typing the same text again does not restore it. Both catalog and bundle run locally, without credentials or a catalog server.

From source, `python3 scripts/verify.py` compares two clean tarballs and checks packed imports, declarations, and consumers. Add `--browser` to require the real Chromium host suite; set `BROWSER_EXECUTABLE` if using a locally installed Chromium. Builds and logs are separate from the npm archive.

## ESM entrypoints

| Subpath | Purpose |
| --- | --- |
| `/core` | Exact-selection state machine, types and errors |
| `/schemas` | Runtime validation |
| `/adapters/dora` | Browser transport for a host-provided catalog endpoint |
| `/element` | Custom element and registration |
| `/react` | Optional React wrapper; supply a React host |
| `/compat/web` | Compatibility integration for existing forms |

There is no root import, bundled backend or live catalog. The built-in adapter defaults to `/api/vehicle-catalog` and omits credentials on its requests. Keep upstream credentials and authorization on a server you control; never put them in the adapter or page. The source checkout includes examples and tests; the npm archive contains compiled ESM, declarations, this README and the MIT license.

## No-npm customer kit

Give adopters the versioned ZIP and its independently communicated SHA-256, not an npm tarball. The extracted README includes a loopback demo, native React host instructions and the same-origin catalog BFF contract. Only maintainers need Node/npm:

```sh
npm ci
python3 scripts/build-kit.py verification/kit
python3 scripts/verify-kit.py verification/kit  # rebuild twice, verify and exercise the extracted ZIP
```

Use `BROWSER_EXECUTABLE` for an installed Chromium, as for the SDK verifier. Neither command publishes anything.
