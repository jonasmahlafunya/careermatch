# CareerMatch

Upload your CV, get your skills read automatically, and see how well each job fits you — scored out of 100 with a clear breakdown of what's matching and what's missing. Built for the South African job market.

Everything runs in the browser. There is no server and no build step.

## Run it

```bash
python3 -m http.server 3000      # or: npx serve . -p 3000
```

Open `http://localhost:3000`. It also works by opening `login.html` directly, or on any static host (Netlify, Vercel, GitHub Pages).

## Files

```
index.html        Dashboard: top matches, stats, profile strength
jobs.html         All jobs: search, filters, "Add a job"
job-detail.html   One job: score breakdown, apply links, AI tools
profile.html      CV upload, skills, qualifications, experience
settings.html     OpenAI key, preferences, download/delete your data
login.html / register.html
bundle.js         All logic (storage, auth, parsing, matching, shell)
bundle.css        All styles
```

## How jobs get into the app

The app can't fetch live vacancies on its own (no backend yet). It gives you three honest routes:

1. **Sample listings** — 20 example jobs, labelled **Sample**, so matching can be seen immediately. They refresh every few days.
2. **Search live** — on the dashboard and Jobs page, links to LinkedIn, Indeed, CareerJunction and PNet are built from your headline, skills and location. CareerJunction and PNet are searched through Google (`site:`) because their own search URLs change; LinkedIn and Indeed use their native search URLs.
3. **Add a job** — paste any job ad. Skills are extracted from the text and the job is scored against your CV like any other.

Real, automatic feeds are Phase 2 (see below).

## How the score works (100 points)

| Part | Max | How |
|---|---|---|
| Skills | 45 | Share of the job's required skills you have. Rare skills count a little more. A skill counts if it's on your profile **or** written in your CV text. |
| Job title | 20 | Your headline / CV title compared with the job title (seniority words ignored). |
| Experience level | 10 | Junior / mid / senior vs the job's level. |
| Years | 10 | Your years vs what the ad asks for. |
| Education | 10 | Qualifications relevant to the job's field. |
| Location | 5 | Same city 5, same province 3, remote 5. |

70+ strong, 40–69 partial, below 40 low. The same inputs are used on the list and the detail page, so the score always agrees.

How the CV is read: text is extracted from PDF/DOCX in your browser, then skills (from `_TAXONOMY_DATA` in `bundle.js`), job title, years of experience (stated, or summed from date ranges), level and location are detected. You can correct all of it on the Profile page. Scanned-image PDFs and old `.doc` files can't be read.

## Privacy and security — read before real use

- Data lives in your browser's `localStorage`. Clearing site data deletes it.
- Login is a **client-side demo**: passwords are salted and hashed (PBKDF2), but anyone with access to the browser profile can read stored data. Don't treat it as secure account storage.
- AI features use **your own** OpenAI key, stored in the browser. When you use one, the relevant CV/job text is sent to OpenAI and nowhere else.
- All user, CV, job and AI text is HTML-escaped before display.

## Phase 2 — backend

Node/Express + MySQL, JWT auth, server-side OpenAI proxy (key in `.env`), and a cron fetcher for real postings. Each function in the storage section of `bundle.js` maps to a table/endpoint. Roadmap after that: email alerts, embeddings-based skill matching, saved jobs, CV export.

## Browser support

Chrome 90+, Firefox 88+, Safari 14+, Edge 90+ (uses regex lookbehind, `color-mix`, `localStorage`).
