# Hosting

The server is plain Node with no dependencies, so it runs anywhere Node 20+ runs. It needs two
things from a host: to be reachable by the Kindle, and somewhere to keep one small JSON file of
settings.

The Vercel setup has been built with Vercel's own build tool and exercised with live data and a
stand-in database, but not yet deployed to a real account. Cloud Run is untested.

**Why not Cloudflare?** Its free Workers plan allows 10 ms of CPU time per request
([limits](https://developers.cloudflare.com/workers/platform/limits/)). Drawing one frame took 100
to 200 ms when measured, so it would fail there without the paid plan. Vercel's free plan fits.

| Option | Cost | Settings saved in | Good for |
|---|---|---|---|
| **Vercel + Upstash** | Free | Upstash Redis (free tier) | The default. Push to deploy, HTTPS included. |
| **Cloud Run + Cloud Storage** | Free tier | A storage bucket | If you already live in Google Cloud. |
| **A computer at home** | Free | A file | Raspberry Pi, NAS, old laptop. No account needed. |
| **GitHub Actions + Pages** | Free | A file in the repo | No server at all, but no admin page or phone alerts. |

Environment variables are listed in [`.env.example`](../.env.example). **`ADMIN_PASSWORD` is
required on any hosted deployment**: without it the admin page refuses to open.

## Vercel + Upstash (recommended)

This deploys straight from the project folder on your computer, no GitHub needed. Once deployed it
runs on Vercel, so your computer can be asleep or off. Needs [Node](https://nodejs.org) 20+ and a
free [Vercel](https://vercel.com/signup) account (the Hobby plan, for personal use).

```sh
cd dawn-patrol
npx vercel@latest login
npx vercel@latest link                                # accept the suggestions; creates the project
npx vercel@latest env add ADMIN_PASSWORD production   # type a long password of your own
npx vercel@latest --prod                              # deploys and prints your address
```

Then give it somewhere to keep settings:

1. In the Vercel dashboard open the project, then **Storage**, and add **Upstash for Redis** on
   the free plan, connected to this project. The server finds it on its own.
2. Run `npx vercel@latest --prod` once more so the server picks it up.
3. Open `https://YOUR-PROJECT.vercel.app/` for the admin page. The frame is at `/kindle.png`, and
   `/api/health` should say `"persistent":true`.

Use the short production address, not the long per-deployment ones, which may ask visitors to sign
in to Vercel; a Kindle cannot. To update later, run `npx vercel@latest --prod` again.

Deploying from GitHub works too, but Vercel deploys the repository's default branch, and here
`main` still holds the old project. Change the production branch in the project's settings first.

If the admin page says settings are temporary, the Upstash variables are not reaching the
function: check they are attached to the Production environment.

How it stays current: the frame is rendered when the Kindle asks for it, so no scheduler is
needed for the picture. Phone alerts are evaluated whenever the Kindle checks in, and
`vercel.json` adds one daily scheduled run (the free plan's limit) at 03:00 UTC, early evening
in California, for the "set your alarm" heads-up. If you want alerts to be independent of the
Kindle, have any free cron service request `https://YOUR-SERVER/api/cron` every half hour (send
`Authorization: Bearer <CRON_SECRET>` if you set one).

## Cloud Run + Cloud Storage

```sh
gcloud storage buckets create gs://YOUR-BUCKET --location=us-west1
gcloud run deploy dawn-patrol --source . --region us-west1 --allow-unauthenticated \
  --set-env-vars ADMIN_PASSWORD=choose-one,GCS_BUCKET=YOUR-BUCKET
```

The service's own service account is used to read and write `dawn-patrol/config.json` in the
bucket; it needs the Storage Object Admin role on that bucket. Cloud Run scales to zero, so
the first request after a quiet spell takes a second or two longer, which a Kindle does not
mind. For alerts independent of the Kindle, point a Cloud Scheduler job at `/api/cron`.

## A computer at home

```sh
ADMIN_PASSWORD=choose-one DATA_DIR=./data PORT=8787 npm start
```

or with Docker:

```sh
docker build -t dawn-patrol .
docker run -d --restart unless-stopped -p 8787:8080 -v dawn-patrol-data:/data \
  -e ADMIN_PASSWORD=choose-one dawn-patrol
```

Point the Kindle at `http://THE-COMPUTERS-ADDRESS:8787`. On your own network plain HTTP is
fine, and it sidesteps any TLS quirks on an old Kindle.

## GitHub Actions + Pages (no server)

See [`docs/examples/static-frame-workflow.yml`](examples/static-frame-workflow.yml). A scheduled
workflow renders the PNG and publishes it with GitHub Pages. Settings are a `config.json` you
edit by hand. No admin page, no phone alerts, and GitHub's scheduler can run several minutes
late.

## Endpoints

| Path | What |
|---|---|
| `/` , `/admin/` | Admin page |
| `/kindle.png` | The frame. Optional `w`, `h`, `batt`, `theme`, `mode`, `layout`, `demo`. |
| `/frame` | A web page that shows the frame and reloads it (phone preview, no-jailbreak fallback) |
| `/api/plan` | Plain text for the Kindle: seconds until the next refresh, frontlight, alarm |
| `/api/display` | TRMNL-compatible JSON for TRMNL Kindle clients |
| `/api/forecast` | Everything behind the frame as JSON |
| `/api/cron` | Evaluate the alarm and send any due phone alerts |
| `/api/health` | Liveness and which storage backend is active |
| `/api/config` | Read and save settings (admin password) |

## Keeping it private

- `ADMIN_PASSWORD` protects settings. Use a long random one: it is sent as a bearer token over
  HTTPS and compared in constant time.
- The frame itself is public by default: it is a surf report. Set `KINDLE_TOKEN` if you would
  rather it were not, and put the same value in the Kindle's `config.sh`.
- Your ntfy topic name is the only thing protecting your alerts. Make it unguessable.
