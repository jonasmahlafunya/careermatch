# CareerMatch

**A production-ready CV-to-job matching SaaS platform for the South African job market.**

---

## Quick Start

No build step required. This is vanilla HTML/CSS/JS with ES Modules.

### Option 1 — Local dev server (recommended)

```bash
# Python (built-in)
python3 -m http.server 3000

# OR Node.js (if installed)
npx serve . -p 3000

# OR VS Code — install Live Server extension and right-click index.html → Open with Live Server
```

Then open `http://localhost:3000` in your browser.

> ⚠️ ES Modules require a server — opening `index.html` directly via `file://` will not work.

### Option 2 — Deploy static site

Upload the entire folder to any static host:

- **Vercel** — `vercel deploy`
- **Netlify** — drag & drop the folder
- **GitHub Pages** — push to repo, enable Pages

---

## Folder Structure

```
careermatch/
├── index.html              # Dashboard (requires auth)
├── login.html              # Login page
├── register.html           # Registration page
├── profile.html            # Profile + CV upload
├── jobs.html               # Jobs feed + filters
├── job-detail.html         # Single job view + AI features
├── settings.html           # API key + account management
│
├── css/
│   ├── tokens.css          # Design tokens
│   ├── base.css            # Reset + typography
│   ├── components.css      # Buttons, cards, badges, modals, toasts
│   ├── layout.css          # Sidebar, shell, auth layout, responsive
│   ├── dashboard.css       # Dashboard-specific styles
│   ├── jobs.css            # Job cards, filters, detail page
│   └── profile.css         # Profile, CV upload, qualifications
│
├── js/
│   ├── core/
│   │   ├── auth.js         # Register, login, session, password
│   │   └── storage.js      # localStorage abstraction (MySQL-ready)
│   ├── services/
│   │   ├── cv-parser.js    # PDF.js + Mammoth text extraction
│   │   ├── skill-extractor.js  # Skill extraction + overlap scoring
│   │   ├── matcher.js      # Job matching engine (0–100 score)
│   │   ├── openai.js       # OpenAI API client (GPT-4o-mini)
│   │   ├── job-links.js    # URL builder + seed data
│   │   └── cron-stub.js    # Job refresh stub (Phase 2 cron)
│   └── components/
│       ├── ui.js           # Toast, modal, skeleton, score ring
│       └── shell.js        # Sidebar + topbar shell renderer
│
└── data/
    └── skills-taxonomy.json  # 300+ skills across 10 SA industries
```

---

## Features

| Feature | Status |
|---|---|
| User registration + login | ✅ localStorage auth |
| CV upload (PDF + DOCX) | ✅ PDF.js + Mammoth |
| Skill auto-extraction | ✅ Taxonomy-based |
| Job matching engine | ✅ Skill + title + experience |
| Match score (0–100) | ✅ Breakdown by component |
| Jobs feed with filters | ✅ Search, level, remote, score |
| Job detail page | ✅ Full breakdown + apply links |
| Apply links | ✅ LinkedIn, Indeed, CareerJunction, PNet |
| "Improve My CV" | ✅ OpenAI GPT-4o-mini |
| Cover letter drafting | ✅ OpenAI |
| Job description analysis | ✅ OpenAI |
| AI headline generator | ✅ OpenAI |
| Qualifications manager | ✅ Add/remove |
| Profile completeness | ✅ Visual tracker |
| Activity log | ✅ Last 50 events |
| Mobile responsive | ✅ Sidebar + bottom tabs |
| Dark theme | ✅ Navy/blue palette |
| Settings + API key | ✅ Stored in localStorage |

---

## AI Features Setup

AI features (CV improvement, cover letters, job analysis) require an OpenAI API key.

1. Go to [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Create a new key
3. In CareerMatch → **Settings** → paste your key → **Save & Validate**

Your key is stored locally only. It is sent directly to OpenAI's API — never to CareerMatch.

**Model used:** `gpt-4o-mini` (fast, cost-effective, ~$0.15/1M input tokens)

---

## Job Matching Algorithm

**Total score: 100 points**

| Component | Max Points | Method |
|---|---|---|
| Skill match | 50 | `matched_skills / required_skills × 50` |
| Title similarity | 30 | Token overlap + Levenshtein distance |
| Experience level | 20 | Band comparison (junior/mid/senior) |
| Location bonus | 5 | Exact or province match |

**Score interpretation:**
- 70–100: Strong match (green)
- 40–69: Partial match (amber)
- 0–39: Low match (red)

---

## Skills Taxonomy

Located at `/data/skills-taxonomy.json`. Covers 10 industry categories:

- Technology (JS, Python, AWS, DevOps…)
- Finance (IFRS, SAP, Financial Modelling…)
- Healthcare (SANC, ICU, BLS…)
- Engineering (AutoCAD, ECSA, Civil/Mechanical…)
- Marketing & Sales (SEO, Salesforce, HubSpot…)
- Legal (LLB, Corporate Law, POPIA…)
- Education (SACE, Curriculum, ECD…)
- Human Resources (CCMA, Labour Law, HRIS…)
- Operations & Logistics (APICS, Supply Chain, SAP SCM…)
- General (MS Office, Leadership, SA languages…)

To add skills: edit the JSON file and add to the appropriate category array.

---

## Phase 2 — MySQL Migration Guide

All localStorage keys map directly to MySQL columns (see `js/core/storage.js` for annotations).

### Migration steps

```bash
# 1. Set up Node.js + Express backend
npm init -y
npm install express mysql2 bcrypt jsonwebtoken node-cron cors dotenv

# 2. Create MySQL schema
mysql -u root -p < schema.sql  # schema defined in storage.js comments

# 3. Replace storage.js functions with API calls
# Each function in storage.js has a MySQL comment showing the target table/column

# 4. Add JWT auth
# Replace localStorage session token with JWT in Authorization header

# 5. Move OpenAI key to server
# Store in .env, proxy all OpenAI calls through /api/ai/*

# 6. Add real cron job
# See cron-stub.js for implementation guide
```

### Environment variables (Phase 2)

```env
DB_HOST=localhost
DB_USER=careermatch
DB_PASS=your_password
DB_NAME=careermatch
JWT_SECRET=your_jwt_secret
OPENAI_API_KEY=sk-proj-...
PORT=3001
```

---

## Browser Support

Chrome 90+, Firefox 88+, Safari 14+, Edge 90+

Requires: ES Modules, CSS Custom Properties, Web Crypto API, localStorage

---

## Roadmap

### Phase 1 (current)
- [x] Auth, profile, CV upload
- [x] Matching engine
- [x] Job feed + filters
- [x] AI CV improvement
- [x] Apply links (4 platforms)

### Phase 2 (MySQL backend)
- [ ] Node.js + Express API
- [ ] MySQL persistence
- [ ] JWT authentication
- [ ] Background cron job fetcher
- [ ] Server-side OpenAI proxy

### Phase 3 (Growth)
- [ ] Email job alerts
- [ ] Semantic skill matching (embeddings)
- [ ] CV PDF export
- [ ] Saved jobs / wishlist
- [ ] Premium tier hooks
- [ ] Analytics dashboard
