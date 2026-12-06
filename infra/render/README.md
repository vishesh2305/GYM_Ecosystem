# Free hosting on Render

Until gyms pay, the platform runs for free: one Render web service, a Supabase Free database and free
email, error and monitoring plans. The paid AWS setup in `infra/terraform` stays ready for later (ADR 020).

| Piece           | Where                              | Free limit                                         |
| --------------- | ---------------------------------- | -------------------------------------------------- |
| API and worker  | Render Free web service, Singapore | 512 MB, about 0.1 CPU, 750 hours a month, 5 GB out |
| Redis           | Inside the same container (Valkey) | 64 MB, emptied on every restart (see below)        |
| Database        | Supabase Free, Mumbai              | 500 MB, 2 projects, pauses after 7 idle days       |
| Email           | Brevo SMTP on port 2525            | 300 emails a day                                   |
| Errors          | Sentry Developer                   | 5,000 errors a month                               |
| Keep-awake ping | UptimeRobot or cron-job.org        | Every 5 minutes                                    |

**Limits to know.** Render puts a free service to sleep after 15 minutes without requests, and may restart
it at any time. The ping keeps it awake; one always-on service uses the whole 750 hours, so do not add a
second free service. Text messages are off (`SMS_PROVIDER=off`): people sign in by email code or Google, and
the member app finds their gym through the email the gym has on file. Good for staging and a few pilot gyms,
not for 30 paying gyms.

**Restarts.** `apps/api/src/all-in-one.ts` migrates the database, then restores what only Redis held:
sign-outs from the last 15 minutes, and events from the last day (handlers that already ran are skipped).
Scheduled jobs are set up again at start. Rate-limit counters start from zero.

## Setup

Do the steps in order. Keep every value in a password manager; never put them in the repository.

1. **Supabase.** At supabase.com, sign up with GitHub, then **New project**: name `gym-staging`, region
   **Mumbai** (`ap-south-1`; keeps stored data in India), **Generate a password** and save it. Then **Settings > API**: switch off the **Data API**.
   Then **Connect > Session pooler**: copy the URI. Its user is `postgres.<project ref>` (not `postgres`). Add
   `?sslmode=require&uselibpqcompat=true` to the end: this is `DATABASE_URL`.
2. **Keys** (on your computer, from the repository):
   ```sh
   pnpm --filter @gym/api keys    # prints JWT_PRIVATE_JWK='…': use the part inside the quotes
   openssl rand -base64 32        # AUTH_SECRET
   openssl rand -base64 32        # AUTH_ENCRYPTION_KEY (a different one)
   ```
3. **Brevo.** At brevo.com, add and verify your sender address (**Senders, domains**). Then **SMTP & API >
   SMTP > Generate a new SMTP key**. `SMTP_URL` is
   `smtp://<SMTP login with @ written %40>:<key>@smtp-relay.brevo.com:2525` (Render blocks ports 25, 465 and
   587; 2525 works). `EMAIL_FROM` is `Gym Platform <your verified address>`.
4. **Razorpay.** At dashboard.razorpay.com, stay in **Test Mode**: **Account & Settings > API Keys >
   Generate Test Key** gives `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Make up a long random
   `RAZORPAY_WEBHOOK_SECRET` (`openssl rand -hex 24`); the webhook itself is added in step 8.
5. **Google sign-in.** At console.cloud.google.com: new project, **APIs & Services > OAuth consent screen**
   (External), then **Credentials > Create credentials > OAuth client ID > Web application**. The client ID is
   `GOOGLE_CLIENT_IDS`.
6. **Sentry** (optional). At sentry.io: new **Node.js** project; its DSN is `SENTRY_DSN`.
7. **Render.** At render.com, sign up with GitHub and allow access to this repository. Then **New >
   Blueprint**, pick the repository: Render reads `render.yaml` and asks for each secret. Fill in steps 1 to 6.
   For `APP_URL` and `CORS_ORIGINS`, use the web app's address once it exists (until then the service's own
   `https://<service>.onrender.com` is fine). Leave `EXPO_ACCESS_TOKEN` empty until the mobile app exists. The
   first deploy takes several minutes; then `https://<service>.onrender.com/v1/ready` answers
   `{"status":"ok",…}`.
8. **Razorpay webhook.** In Razorpay (Test Mode), **Webhooks > Add new webhook**: URL
   `https://<service>.onrender.com/v1/webhooks/razorpay`, the secret from step 4, and the events
   `payment.captured` and `payment.failed` (the API ignores all others; autopay arrives as `payment.captured`).
9. **Keep it awake.** At uptimerobot.com (free): **New monitor > HTTP(s)**, URL
   `https://<service>.onrender.com/v1/ready`, every 5 minutes, alerts to your email. It also tells you when the
   API is down, and keeps Supabase from pausing.
10. **Demo gym** (optional, for showing the app): from the repository on your computer, run
    `DATABASE_URL='<Supabase URI>' pnpm --filter @gym/api exec tsx src/seed-demo.ts`. Never load demo data
    into a database real gyms use.
11. **Gym OS, the web app for staff** (ADR 021; Cloudflare Workers, free, no card). Sign up at
    dash.cloudflare.com. Then, from the repository on your computer:
    `pnpm --filter @gym/gym-os exec wrangler login` (opens the browser), then
    `pnpm --filter @gym/gym-os run deploy`. It prints the address, `https://gym-os.<account>.workers.dev`.
    In Render, set `APP_URL` and `CORS_ORIGINS` to that address (staff invite emails link to `APP_URL`).
    For deploys on every push: in Cloudflare, **My Profile > API Tokens > Create Token > Edit Cloudflare
    Workers**. In GitHub, **Settings > Secrets and variables > Actions**: secret `CLOUDFLARE_API_TOKEN` (the
    token) and variable `CLOUDFLARE_ACCOUNT_ID` (shown in Cloudflare under **Workers & Pages**).

From then on, every push to `main` deploys the API and Gym OS by themselves once CI is green.

## Moving on

When gyms pay: Render's paid plan ($7 a month) removes the sleep and the restarts, or move to AWS with
`infra/terraform/README.md`. Turn text messages on (`SMS_PROVIDER=msg91`) once DLT registration is done.
