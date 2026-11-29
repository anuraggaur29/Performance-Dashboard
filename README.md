# Coding Ninjas — Team Performance & Conversion Hub

Interactive web dashboard to track team performance targets across **Monthly (Jan–Dec)**, **Quarterly (`Q1`–`Q4`)**, **Half-Yearly (`H1`–`H2`)**, and **Yearly** views.

## Access Modes (Viewer vs. Editor)
- **Viewer Mode (Default / Published):** Anyone opening the site sees read-only dashboards, charts, KPIs, and CSV export loaded from `data.json`.
- **Editor Mode (Owner Only):** Click **Editor Login** in the header and enter your Editor Passcode to edit numbers, manage team members/targets, change the passcode, and click **Publish** to update `data.json`.

## Run Locally (Windows PowerShell)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 -Port 5505 -OpenBrowser
```
Then open `http://localhost:5505/`.
