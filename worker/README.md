# Make a Picture relay (setup, about 20 minutes, once)

**Make a Picture** asks Google Gemini for a line drawing of what Evelyn says. The app can't
hold the Gemini key itself (anyone could read it), so it talks to this tiny relay, which
keeps the key, re-checks the kid-safety word list, adds the colouring-page instructions,
and limits how many pictures are made a day.

Until these steps are done, the Make a Picture button simply doesn't appear in the app.

> A paid Gemini app subscription (Google One / Gemini Advanced) does **not** cover this.
> The Gemini API is billed separately, per picture (a few cents each).

## 1. Get a Gemini API key

1. Go to https://aistudio.google.com/apikey and sign in with your Google account.
2. **Create API key** (let it create a new project). Copy the key somewhere safe for step 3.
3. Picture making needs billing turned on: in AI Studio open **Billing** (or
   https://console.cloud.google.com/billing) and link a billing account to that project.
4. **Set a budget** so there are no surprises: Cloud Console → Billing → **Budgets & alerts**
   → Create budget, e.g. $5 a month, with email alerts at 50% and 100%.

## 2. Make a free Cloudflare account

https://dash.cloudflare.com/sign-up

## 3. Put the relay online

On a computer with Node installed (https://nodejs.org), open a terminal in this `worker`
folder and run these one at a time:

```bash
npx wrangler login
```

```bash
npx wrangler secret put GEMINI_KEY
```

(paste the key from step 1 when asked)

```bash
npx wrangler kv namespace create COUNTS
```

It prints an `id`. Open `wrangler.toml`, paste that id where it says `paste-the-id-here`,
and remove the `#` from the three `[[kv_namespaces]]` lines. This turns on the daily limit
(`DAILY_LIMIT`, 40 by default).

```bash
npx wrangler deploy
```

The last command prints the relay's address, like `https://trace-studio-draw.you.workers.dev`.

## 4. Tell the app where the relay is

1. On GitHub, open the repository's **Settings → Secrets and variables → Actions →
   Variables**, and add a variable named `PICTURE_RELAY_URL` with that address.
2. Open **Actions → Deploy to GitHub Pages → Run workflow** (or push any change).
3. Open Trace Studio on the iPad while online. After it updates, **Make a Picture** is in
   the toolbar.

## Changing things later

- **Model**: Google renames image models from time to time. If pictures stop coming,
  check https://ai.google.dev/gemini-api/docs/image-generation for the current name, put
  it in `GEMINI_MODEL` in `wrangler.toml`, and run `npx wrangler deploy`.
- **Daily limit**: `DAILY_LIMIT` in `wrangler.toml` (everyone together). The app also stops
  at 20 a day on its own.
- **Another address**: if the app is served from somewhere other than
  `https://joeking8787.github.io`, change `ALLOWED_ORIGIN` and deploy again.
- **Turn it off**: delete the `PICTURE_RELAY_URL` variable and redeploy the app, or delete
  the worker in the Cloudflare dashboard.
