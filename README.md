# PUNCH — Work Hours Tracker

A self-hosted Docker web app for tracking your work hours when your employer doesn't.

## Authentication

The app has no login of its own. It must run behind **Cloudflare Access**: Access signs the user in (e.g. with Google) and adds a signed `Cf-Access-Jwt-Assertion` header to every request. The backend verifies that token on every `/api/` call (RS256, pinned issuer and audience, keys from the team's JWKS) and rejects anything else with 401. See `docs/internal/AUTH_AND_PORT_HARDENING_PLAN.md`.

> If the Cloudflare Access application is ever recreated, its AUD tag changes: update `CF_ACCESS_AUD`, or every request gets 401.

## Deployment

Production runs from the `~/self-hosting` compose stack (cloudflared → Traefik → `workhours-nginx`), not from this repo. That stack builds `backend/` and `frontend/` from here, bind-mounts `nginx.conf`, reads its settings from `~/self-hosting/workhours.env`, and keeps the backend and frontend on a private network that only nginx can reach.

Settings (`.env.default` documents them):

| Variable | Description |
| --- | --- |
| `DATA_FILE` | Path to the JSON data file inside the backend container (`/data/hours.json`) |
| `WORK_HOURS_PER_WEEK` | Total contracted hours per week (default `40`) |
| `WORK_DAYS_PER_WEEK` | Working days per week, Mon onwards (`5` = Mon–Fri) |
| `CF_ACCESS_ISSUER` | `https://<team>.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | The Access application's Audience (AUD) tag |

The backend refuses to start if the Access settings are missing or malformed.

## Local development

No Cloudflare locally: a dev script plays the role of Access, and the backend verifies dev tokens with exactly the same code (against a local key file, allowed only with an `http://*.localhost` issuer, so dev tokens are useless against production).

```bash
cp .env.dev.example .env.dev
cd backend && uv sync && uv run python scripts/dev_access.py init     # once: dev key in ../data-dev/

# terminal 1 — backend on 5001 (macOS AirPlay Receiver owns port 5000)
cd backend && uv run --env-file ../.env.dev flask --app app:create_app run --port 5001 --debug

# terminal 2 — frontend; the Vite proxy adds the dev token to /api calls
cd frontend && DEV_ACCESS_JWT=$(cd ../backend && uv run python scripts/dev_access.py token) npm run dev
```

Without `DEV_ACCESS_JWT` the app shows its signed-out screen. Sign Out does nothing in dev (it points at Cloudflare's `/cdn-cgi/access/logout`).

## Features

- **Monthly calendar view** — Click any day to add entries, click entries to edit
- **Easy in/out times** — Dedicated 24-hour HH:MM input fields; use ↑ / ↓ arrow keys to increment or decrement hours and minutes, or type directly
- **Stats page** — Weekly breakdown, daily average, and pace indicators showing whether you are ahead or behind for the current week and current month
- **Off days** — Mark individual days as no-work (public holidays, leave). Off days are excluded from the expected hours target; any hours actually logged on those days still count toward your total
- **Configurable schedule** — Set your contracted hours and working days per week via environment variables
- **Persistent storage** — JSON file on a host bind mount

## Architecture

| Service   | Tech          | Port |
|-----------|---------------|------|
| Backend   | Flask/Python  | 5000 |
| Frontend  | React/Vite    | 3000 |
| Proxy     | Nginx         | 80 (container; routed by Traefik) |

## API

### Entries

- `GET /api/entries?year=2025&month=3` — List entries for a month
- `POST /api/entries` — Create entry (`clock_out` optional for open/punched-in entries)
- `PUT /api/entries/:id` — Update entry
- `DELETE /api/entries/:id` — Delete entry

### Off days

- `GET /api/off-days` — List all off days
- `GET /api/off-days?year=2025&month=3` — List off days for a month
- `POST /api/off-days` — Mark a day as off (`{"date": "YYYY-MM-DD"}`). Idempotent.
- `DELETE /api/off-days/2025-03-17` — Remove an off day

### Stats

- `GET /api/stats?year=2025&month=3` — Monthly statistics

Key response fields:

| Field | Description |
| --- | --- |
| `total_hours` | Hours logged with both clock-in and clock-out |
| `target_hours` | Contracted hours for the month (adjusted for off days) |
| `expected_so_far` | Target pro-rated to the last completed workday |
| `difference` | `total_hours − expected_so_far` (positive = ahead) |
| `on_track` | `true` when `difference >= 0` |
| `week_difference` | Ahead/behind for the current week |
| `week_target_so_far` | Week target pro-rated to the last completed workday |
| `elapsed_workdays` | Workdays counted so far (off days excluded) |
| `off_days` | List of `YYYY-MM-DD` strings for the queried month |
| `hours_per_day` | Derived from schedule (`hours_per_week / work_days_per_week`) |
| `weekly` | Per-week breakdown with `week`, `hours`, `target`, `difference` |

### Time format rules

- `clock_in` and `clock_out` must be 24-hour `HH:MM` (zero-padded)
- Examples: `08:30`, `17:45`
- Invalid: `8:30`, `04:30 PM`

## Testing

After any code change, run the relevant test suite(s) and only consider the work complete when all tests pass.

### Backend

```bash
cd backend
uv sync
uv run pytest tests/ -v
```

### Frontend

```bash
cd frontend
npm install
npm test
```
