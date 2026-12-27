# Data

`data/raw/` is gitignored: put downloaded traces and large datasets there.
Curated, small labeled sets you want versioned can live in `data/` directly (JSONL preferred,
one trace per line).

`data/standard/` has made-up traces in OpenTelemetry, OpenInference and LangSmith form, and says how
to bring in your own.
