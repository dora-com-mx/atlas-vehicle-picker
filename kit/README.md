# Atlas Vehicle Picker — self-hosted browser kit

**The picker itself needs no token, API key, or separately installed runtime libraries.** Its dependencies are bundled. The demo uses local sample data. For live search, supply a data source: your own catalog needs no Dora access. If you choose Dora's catalog, only your backend authenticates to Dora. Neither the visitor nor the widget supplies a Dora token.

No npm, CDN, React dependency or customer build step. Use a modern browser with ES modules, Shadow DOM and form-associated custom elements. Compare the ZIP SHA-256 with the digest supplied by your trusted release contact **before extracting**. Inside the extracted version directory run `sha256sum -c SHA256SUMS`. The manifest identifies the SDK version, builder lockfile and payload hashes; hashes are not signatures. Keep LICENSE and THIRD-PARTY-NOTICES.txt with redistributed copies.

## Try the synthetic catalog

From the extracted directory run `python3 -m http.server 8000 --bind 127.0.0.1`, then visit `http://127.0.0.1:8000/example/` (not `file://`). Any static HTTP server with a JavaScript MIME type for `.mjs` works. Type **Comet**, use Arrow Down then Enter, or tap the row. Inspect submission: `vehicle` is a JSON string containing `version:1` and `value:{id,year,make,model}`. Edit the label, even back to its original spelling: the field is absent from FormData until an explicit reselection. Reset clears it too. The fixture never contacts a catalog service.

## Connect your own catalog

Copy the version directory to your HTTPS origin. Put the following in an **external module** beside the bundle. Keep the picker inside your host form and read `new FormData(form).get('vehicle')` on submit. Revalidate that identity on your server; a browser form is not an authorization boundary. Pin the version directory; to roll back, restore the previous module URL.

```js
import { registerDoraVehiclePicker, createDoraVehicleCatalogAdapter } from './atlas-vehicle-picker.mjs';
registerDoraVehiclePicker();
const picker = document.createElement('dora-vehicle-picker');
Object.assign(picker, {name: 'vehicle', required: true, adapter: createDoraVehicleCatalogAdapter()});
document.querySelector('form').append(picker);
```

Serve modules as `text/javascript`. A host can use `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'`. No inline scripts, eval or import map needed.

### Existing React 18 or 19 host (client-rendered)

Use this path **instead of** the plain DOM example above. React renders the only picker; the registration module must not query or append to a form. The host supplies its existing, matching React and React DOM runtime; neither ships in the kit. The example imports `/assets/host-react.mjs`, a same-origin, browser-ready module supplied by the host. For a bundled host, the source of that existing-runtime entry is:

Host build input (do not serve this with unresolved package imports):

`host-react.mjs`
```js
export { createElement, useLayoutEffect, useRef } from 'react';
export { createRoot } from 'react-dom/client';
```

Point the import at your host's equivalent exports; don't load a second React copy. The picker needs no install, JSX transform, CDN or build. Save the following three files beside the extracted `atlas-vehicle-picker.mjs` and open `react.html` over HTTP with the catalog routes below available on that origin. In an existing React tree, render `VehicleForm` there instead of creating another root.

`register-picker.mjs`
```js
import { registerDoraVehiclePicker, createDoraVehicleCatalogAdapter } from './atlas-vehicle-picker.mjs';
registerDoraVehiclePicker();
export const adapter = createDoraVehicleCatalogAdapter();
```

`react.html`
```html
<!doctype html>
<meta charset="utf-8">
<title>Vehicle selection</title>
<div id="root"></div>
<script type="module" src="./react-main.mjs"></script>
```

`react-main.mjs`
```js
import { createElement as h, useLayoutEffect, useRef, createRoot } from '/assets/host-react.mjs';
import { adapter } from './register-picker.mjs';

function VehicleForm() {
  const picker = useRef(null);
  useLayoutEffect(() => {
    picker.current.required = true;
    picker.current.adapter = adapter;
  }, []);
  function inspect(event) {
    event.preventDefault();
    const form = event.currentTarget;
    form.querySelector('output').value = new FormData(form).get('vehicle');
  }
  return h('form', { onSubmit: inspect },
    h('dora-vehicle-picker', { ref: picker, name: 'vehicle' }),
    h('button', { type: 'submit' }, 'Inspect submission'),
    h('button', { type: 'reset' }, 'Reset'),
    h('output', null));
}
createRoot(document.getElementById('root')).render(h(VehicleForm));
```

Set `required` to the **boolean** `true` on the registered element. React 18 treats a `required=""` custom-element prop as a present attribute; React 19 can assign the empty string to the element's property, which leaves this picker optional. The layout effect assigns the same boolean and adapter object in both versions. Before selection, `form.checkValidity()` must be false and `new FormData(form).has('vehicle')` false. Select a row and inspect the submitted JSON; editing, retyping its label or resetting the form must not submit the old ID. The output shows the last submission, not live selection state.

## Same-origin catalog backend (BFF) contract

These are your website's routes for the built-in adapter, not Dora gateway URLs. Keep this browser contract independent of your catalog provider. For the proposed Dora integration, your backend maps search and exact lookup to `/v1/vehicle-catalog/search` and `/v1/vehicle-catalog/vehicles/{id}` respectively. Authenticate every upstream request on the server and return only the validated fields below. See the [optional Dora integration guide](https://github.com/dora-com-mx/atlas-vehicle-picker/blob/main/DORA-INTEGRATION.md).

Implement these read-only routes on **your server**. The browser sends GET with credentials omitted, no authorization header and no redirects. Do not require session cookies on these routes. Only expose catalog data approved for anonymous browser access. Never embed an upstream token in a module, query, cookie, storage or example.

* `GET /api/vehicle-catalog/search?q=Comet&limit=5` → `{"query":"Comet","count":1,"rows":[ROW]}` (replace ROW with the object below). Trimmed query: 2–120 characters; limit: integer 1–20. Echo the normalized query; count equals row count, never above limit; IDs unique. No matches: count 0, rows `[]`.
* `GET /api/vehicle-catalog/vehicles/demo-01?year=2020&make=Example&model=Comet` → `{"vehicle":ROW}`. Encode ID as one path segment. Return only an exact match on all four identity fields; 404 if stale.

```json
{"id":"demo-01","year":2020,"make":"Example","model":"Comet","trim":"","label":"2020 Example Comet","source":"dora_catalog"}
```

Use JSON, `Cache-Control: private, no-store`, no extra properties. Year is an integer 1900–2200; id, make, model and label are nonempty trimmed strings up to 300 characters; trim may be empty (max 300). Catalog IDs must not be `.` or `..`: URL normalization makes those path segments unresolvable. Allowlist methods, decoded path segments and exact query keys; reject duplicates, oversized inputs and invalid values. Rate-limit anonymous traffic. Build upstream calls only to a configured HTTPS origin and fixed routes; reject redirects. Ignore incoming client auth headers, inject the server-held credential only upstream, enforce deadlines and streamed response-size limits, validate the schema and project allowed fields before responding. Never proxy arbitrary URLs, headers or raw upstream errors. Use bounded errors (400 invalid, 404 stale, 429 limited, 503 unavailable); avoid logging query strings, IDs, response bodies or credentials, including at the reverse proxy. Browser defaults are 10 seconds and 1,000,000 bytes. No production proxy or live catalog is included.
