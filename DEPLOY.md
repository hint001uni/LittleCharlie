# Baby Tracker - 5-Minute Deployment Guide ($0/month)

## Step 1: Supabase Setup (Free Tier)
1. Go to https://supabase.com and create a free project (pick the **Sydney `ap-southeast-2`** region for lowest latency in Adelaide).
2. Open **SQL Editor** -> paste and run `supabase/migrations/001_initial_schema.sql`.
3. Open **Authentication > Providers > Email** -> turn **OFF** "Allow new users to sign up" (keeps your family project private).
4. Open **Authentication > Users > Add User**:
   - Email: `family@babytracker.local` (or any private email you prefer)
   - Password: choose your **Family Passphrase** (this is the single passphrase you will type once on each phone).
   - Check **Auto Confirm User** -> Create.
5. Open **Project Settings > API** and copy:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon public key** (`VITE_SUPABASE_ANON_KEY`)

## Step 2: Push to GitHub & Deploy on Cloudflare Pages (Free Tier)
1. Create a **private** GitHub repository (e.g. `baby-tracker`) and push `applications/baby-tracker/` to it.
2. Go to https://dash.cloudflare.com -> **Workers & Pages > Create > Pages > Connect to Git** -> select your `baby-tracker` repo.
3. Build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add **Environment Variables** (Production & Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_FAMILY_EMAIL` (must match Step 1.4, e.g. `family@babytracker.local`)
5. Click **Save and Deploy**. Cloudflare gives you a permanent HTTPS URL (`https://baby-tracker-xxx.pages.dev`).

## Step 3: Install on Both Phones (30 Seconds Each)
- **iPhone 16 (Safari):** Open your Cloudflare Pages URL -> Share -> **Add to Home Screen** -> open the Koala Moon app -> **More > Family Cloud Sync** -> enter your Family Passphrase once -> tap **Unlock**.
- **Samsung S26 Ultra (Chrome):** Open the same URL -> menu -> **Install app / Add to Home screen** -> **More > Family Cloud Sync** -> enter the same Family Passphrase once -> tap **Unlock**.

Both phones now sync live in real time!

## Step 4 (Optional): iPhone 16 Home Screen Widget ($0)
1. Install the free **Scriptable** app from the iOS App Store.
2. Create a new script and paste `widgets/ios-scriptable/baby-tracker-widget.js`.
3. Fill in your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FAMILY_PASSPHRASE`, and `APP_URL` at the top.
4. Long-press your iPhone Home Screen -> `+` -> **Scriptable (Medium)** -> choose your script.

## Step 5 (Optional): Daily AU Price Checks & Supabase Keep-Alive
In your GitHub repo -> **Settings > Secrets and variables > Actions**, add:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY` (from Supabase Project Settings > API > `service_role` key)

The workflow `.github/workflows/daily-price-check.yml` will run automatically every morning (Adelaide time) to check prices and keep your Supabase free tier awake.

## Step 6 (Optional): Background Web Push Notifications ($0)
1. Generate a free VAPID key pair once:
   - Run `npx web-push generate-vapid-keys` (or use any VAPID key generator) to get a **Public Key** and **Private Key**.
2. In Supabase **SQL Editor**, paste and run `supabase/push_schema.sql`.
3. Deploy the Edge Function `supabase/functions/send-push/index.ts` and set these Supabase Function Secrets:
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (e.g. `mailto:family@littlecharlie.local`)
4. In GitHub repo **Settings > Secrets and variables > Actions**, add:
   - `VITE_VAPID_PUBLIC_KEY` (the Public Key from step 1)
5. Schedule `send-push` every 5 minutes using Supabase `pg_cron` (or a free cron service calling `POST https://<project>.supabase.co/functions/v1/send-push`).
6. Open LittleCharlie on each phone (installed to Home Screen) -> **Settings > Push Notifications** -> tap **Enable Background Push** -> tap **Send Test Push**.
