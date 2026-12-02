# Coding Ninjas — Team Performance & Conversion Hub

Interactive web dashboard to track team performance targets across **Monthly (Jan–Dec)**, **Quarterly (`Q1`–`Q4`)**, **Half-Yearly (`H1`–`H2`)**, and **Yearly** views.

## Access Modes (Viewer vs. Editor)
- **Viewer Mode (Default / Published):** Anyone opening the site sees read-only dashboards, charts, KPIs, and CSV export loaded from Supabase (or `data.json` when Supabase is not configured).
- **Editor Mode (Owner Only):** Click **Editor Login** in the header and enter your Editor Passcode to edit numbers, manage team members/targets, and change the passcode. When Supabase is configured, all edits auto-save in real time and sync live to all viewers.

## Supabase Real-Time Storage Setup
1. Create a Supabase project and run [`supabase-setup.sql`](supabase-setup.sql) in the **Supabase SQL Editor** (creates the `dashboard_state` table, RLS policies, and enables Realtime).
2. Open [`supabase-config.js`](supabase-config.js) and replace `YOUR_SUPABASE_URL` and `YOUR_SUPABASE_ANON_KEY` with your project's URL and anon key from **Project Settings → API**.
3. Deploy or run locally — the first load automatically seeds `dashboard_state` from `data.json`, and every subsequent edit auto-saves and broadcasts live to connected viewers.

## Run Locally (Windows PowerShell)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 -Port 5505 -OpenBrowser
```
Then open `http://localhost:5505/`.
