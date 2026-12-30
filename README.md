# india-bullion-feed

Free, automated daily snapshots of Indian Gold (24K/22K per 10g) and Silver (999 per 1kg) benchmark rates from **IBJA** (`ex-GST`), paired with live `USD/INR`, global spot (`PAXG`/`XAG`), and auto-computed Indian basis multipliers (`goldBasis`, `silverBasis`) served as static JSON via jsDelivr CDN.

## Endpoint (Free, CORS-enabled)

- **Latest Snapshot:**
  `https://cdn.jsdelivr.net/gh/Harshitbnsl/india-bullion-feed@main/bullion-latest.json`

## Schedule

Runs automatically twice daily (Monday–Friday) via GitHub Actions right after IBJA publishes benchmark rates:
- `07:15 UTC` (**12:45 PM IST** — AM rate)
- `12:15 UTC` (**5:45 PM IST** — PM rate)

## License

[MIT](LICENSE) — © 2026 Harshit Bansal. Benchmark rates sourced from IBJA India public listings.
