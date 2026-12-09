# Deploying Shop-and-Route + Competitive Leaderboard to Cloudflare Pages & D1

> Keep all local files untouched for offline execution via `Start Game.cmd` / `server/serve.py`. Follow these commands only when you are ready to publish online to your Cloudflare account.

## 1. Prerequisites
- Install Wrangler (Node 20+):
  ```bash
  npm install -g wrangler
  wrangler login
  ```

## 2. Create & Bind Cloudflare D1 Database
1. Create the D1 database:
   ```bash
   wrangler d1 create shop-route-leaderboard
   ```
2. Copy the printed `database_id` UUID into `wrangler.toml` under `[[d1_databases]]`.
3. Apply the schema remotely (and optionally locally for testing):
   ```bash
   wrangler d1 execute shop-route-leaderboard --remote --file=./cloudflare/schema.sql
   wrangler d1 execute shop-route-leaderboard --local --file=./cloudflare/schema.sql
   ```

## 3. Build Clean Static Assets (`dist/`)
Run the bundle builder (excludes `tests/`, `server/`, `tools/`, `cloudflare/`, `functions/`, and `wrangler.toml`):
```bash
python tools/build_pages.py
```

## 4. Test Locally with Pages Functions + D1 (Port 8788)
```bash
wrangler pages dev dist
```
Opening `http://127.0.0.1:8788/` automatically activates `/api/leaderboard` against local D1 via `mjs/leaderboard-client.mjs`.

## 5. Deploy to Cloudflare Pages
```bash
wrangler pages deploy dist --project-name=shop-and-route
```
After deployment, confirm in Cloudflare Dashboard -> **Workers & Pages -> shop-and-route -> Settings -> Bindings** that D1 binding **`DB`** points to `shop-route-leaderboard`.
