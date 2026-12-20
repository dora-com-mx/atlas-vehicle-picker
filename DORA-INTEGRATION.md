# Optional Dora catalog integration

**No token goes into the picker.** Skip this guide for the [sample demo or your own catalog](kit/README.md). This is a proposed server integration, not a prerequisite for the widget. Confirm availability, the approved HTTPS gateway address and your access grant with [Dora](https://dora.com.mx/contact/) before connecting.

## Two requests, two boundaries

The built-in adapter calls your website. Your backend validates the request, calls the gateway and translates the response into the [browser contract](kit/README.md). Do not point the adapter at the gateway.

| Operation | Browser → your backend (defaults) | Your backend → Dora gateway |
| --- | --- | --- |
| Suggestions | `GET /api/vehicle-catalog/search` | `GET /v1/vehicle-catalog/search` |
| Exact lookup | `GET /api/vehicle-catalog/vehicles/{id}` | `GET /v1/vehicle-catalog/vehicles/{id}` |

1. **Search:** pass `q` (2–120 characters) and `limit` (1–20). On success, validate the response and return `query`, `count` and allowlisted `rows` from `data`. A suggestion is not proof of identity.
2. **Confirm:** after explicit selection, verify the submitted identity on your server before using it. Encode `id` as one path segment and include `year`, `make` and `model` as query parameters. Check all four against the returned `data` row before returning `{ "vehicle": ROW }` for a browser lookup. Reject stale or mismatched records. Never substitute the first search hit if verification fails.

The proposed API also offers `GET` reads for `/years`, `/makes`, `/models` and `/vehicles` under `/v1/vehicle-catalog`. These are for structured browsing. The picker does not require those four routes or a quoting service.

## Who authenticates?

- **Browser:** the built-in adapter omits cookies and sends no authorization header. Expose only data approved for anonymous access and rate-limit the routes.
- **Your backend:** send `Authorization: Bearer <Dora access token>` over HTTPS on every gateway request, including search. Load the credential from server-side secret storage. Never forward a browser-supplied token or put a credential in a URL, log, bundle or form.
- **Dora gateway (proposed policy):** a quoting token is reusable only if its audience and resource binding permit this API and it carries the `catalog` scope and `vehicle-catalog-api:v1` entitlement. A quote-only grant is insufficient. Otherwise request catalog access through Dora's existing issuer. Catalog access alone does not grant quoting rights.

Before rollout, test a match, a stale identity, denied access and a temporary outage. Return bounded errors rather than raw upstream responses. Changing providers should not require changing the widget or exposing credentials to visitors.
