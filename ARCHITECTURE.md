# Vehicle Picker architecture

**The picker is a standalone browser component.** It needs no token or API key. The self-hosted module bundles its runtime libraries; a modern browser can run it without a framework. The widget handles search input, suggestions and selection. It does not supply a live vehicle database or request insurance quotes.

## Choose a data source

```mermaid
flowchart TD
  P[Vehicle Picker in your browser] -->|Included demo| F[Local sample vehicles]
  P -->|Built-in adapter: same-origin GETs, no credentials| B[Your website backend]
  B -->|Your integration| C[Your own catalog]
  B -.->|Optional: server authorization| G[Dora gateway]
  G -.-> A[Dora Vehicle Catalogue API]
  A -.->|Find suggestions| S[Typesense search]
  A -.->|Confirm identity| D[Dora Core]
```

- **Try it locally:** serve the extracted [browser kit](kit/README.md) over HTTP. The example uses sample vehicles and never calls Dora.
- **Use your own catalog:** implement the two same-origin routes in the kit. No Dora account, catalog subscription or quoting integration is required. Your server manages any credentials your provider requires.
- **Use Dora's catalog:** the dotted path shows the [proposed integration](DORA-INTEGRATION.md), not a service included in the ZIP or a claim that the SDK Playground has migrated. Only your backend authenticates to Dora. The browser never connects directly to the gateway or search engine.

## What counts as a selection?

Typing `Comet` produces suggestions, not an ID you can rely on. Choosing a row explicitly provides an ID, year, make and model. Editing the label clears that selection; retyping the original text does not restore it.

Your server must verify those four fields against the authoritative catalog before relying on the submitted identity. If the record no longer matches, ask the user to select again. If confirmation is unavailable, retry rather than treating a suggestion as proof. Any subsequent quote is a separate application action.
