# MRT Map Converter

Bun CLI converting LTA MRT map PDFs to SVG/WebP. A change is done when `bun test` passes; test with inline SVG fixtures, since PDFs and `generated-mrt-map/` are gitignored and absent in clean checkouts. With a local PDF, smoke-test via `bun run generate -- "<pdf>"` (needs `brew install poppler`).

- **Commits**: show the staged diff and a message from the `emoji-git-commit` skill, then wait for approval. The `commit-msg` hook only checks the format.
