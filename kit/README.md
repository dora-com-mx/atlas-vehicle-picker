# Atlas Vehicle Picker — self-hosted browser kit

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

**Existing React host:** load the external registration module once (before rendering), render `<dora-vehicle-picker ref={ref} name="vehicle" required="" />` inside the form, and assign `ref.current.adapter` in a layout effect to the adapter created by your registration module. Pass that object as a prop to your React host, not as a string attribute to the element. React owns removal on unmount. Use the form's native FormData rather than mirroring typed text into React state. No wrapper installation needed.

## Same-origin catalog backend (BFF) contract

Implement these read-only routes on **your server**. The browser sends GET with credentials omitted, no authorization header and no redirects. Do not require session cookies on these routes. Only expose catalog data approved for anonymous browser access. Never embed an upstream token in a module, query, cookie, storage or example.

* `GET /api/vehicle-catalog/search?q=Comet&limit=5` → `{"query":"Comet","count":1,"rows":[ROW]}` (replace ROW with the object below). Trimmed query: 2–120 characters; limit: integer 1–20. Echo the normalized query; count equals row count, never above limit; IDs unique. No matches: count 0, rows `[]`.
* `GET /api/vehicle-catalog/vehicles/demo-01?year=2020&make=Example&model=Comet` → `{"vehicle":ROW}`. Encode ID as one path segment. Return only an exact match on all four identity fields; 404 if stale.

```json
{"id":"demo-01","year":2020,"make":"Example","model":"Comet","trim":"","label":"2020 Example Comet","source":"dora_catalog"}
```

Use JSON, `Cache-Control: private, no-store`, no extra properties. Year is an integer 1900–2200; id, make, model and label are nonempty trimmed strings up to 300 characters; trim may be empty (max 300). Allowlist methods, decoded path segments and exact query keys; reject duplicates, oversized inputs and invalid values. Rate-limit anonymous traffic. Build upstream calls only to a configured HTTPS origin and fixed routes; reject redirects. Ignore incoming client auth headers, inject the server-held credential only upstream, enforce deadlines and streamed response-size limits, validate the schema and project allowed fields before responding. Never proxy arbitrary URLs, headers or raw upstream errors. Use bounded errors (400 invalid, 404 stale, 429 limited, 503 unavailable); avoid logging query strings, IDs, response bodies or credentials, including at the reverse proxy. Browser defaults are 10 seconds and 1,000,000 bytes. No production proxy or live catalog is included.
