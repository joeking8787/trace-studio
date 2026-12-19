# Search proxy (optional)

Adds **Clip art** and **Photos** (from [Pixabay](https://pixabay.com), safe search on) to Search Online.
Cute drawings, Doodles and Emoji work without it.

It is a tiny Cloudflare Worker that keeps the Pixabay key out of the app, re-checks the
kid-safety word list, and caches each search for 24 hours, as Pixabay asks.

## Set it up (free, about 10 minutes)

1. Get a free API key at https://pixabay.com/api/docs/ (sign in, the key is shown on that page).
2. Make a free Cloudflare account at https://dash.cloudflare.com/sign-up.
3. On a computer with Node installed, in this `worker` folder:

   ```bash
   npx wrangler login
   ```

   ```bash
   npx wrangler secret put PIXABAY_KEY
   ```

   ```bash
   npx wrangler deploy
   ```

   The last command prints the proxy's address, like `https://trace-studio-search.you.workers.dev`.
4. On GitHub, open the repository's **Settings → Secrets and variables → Actions → Variables**,
   and add a variable named `SEARCH_PROXY_URL` with that address.
5. Re-run the **Deploy to GitHub Pages** workflow (or push any change). Clip art and Photos
   now appear in Search Online.

If the app is served from somewhere other than `https://joeking8787.github.io`, change
`ALLOWED_ORIGIN` in `wrangler.toml` before deploying.
