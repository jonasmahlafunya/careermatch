let taxonomyCache = null;
let pdfJsLoaded = false;
let mammothLoaded = false;

// ═══════════════════════════════════════════════
// CAREERMATCH — BUNDLE.JS
// All modules inlined. No server / ES imports needed.
// Works via file:// and any static host.
// ═══════════════════════════════════════════════

// === STORAGE ===

function hexToRgba(hex, alpha) {
  hex = hex.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ═══════════════════════════════════════════════
// CAREERMATCH — STORAGE
// localStorage abstraction, MySQL-migration ready
// ═══════════════════════════════════════════════

const KEYS = {
  USERS: 'cm_users',
  SESSION: 'cm_session',
  PROFILE: 'cm_profile_',
  CV: 'cm_cv_',
  QUALS: 'cm_quals_',
  JOBS: 'cm_jobs',
  MATCHES: 'cm_matches_',
  SETTINGS: 'cm_settings_',
  OPENAI_KEY: 'cm_openai_key',
  ACTIVITY: 'cm_activity_',
};

// ── Generic helpers ──────────────────────────

function _get(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function _set(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error('[Storage] Write failed:', key, e);
    return false;
  }
}

function _del(key) {
  localStorage.removeItem(key);
}

// ── Users ────────────────────────────────────

function getUsers() {
  return _get(KEYS.USERS) || [];
}

function getUserById(id) {
  return getUsers().find(u => u.id === id) || null;
}

function getUserByEmail(email) {
  return getUsers().find(u => u.email.toLowerCase() === email.toLowerCase()) || null;
}

function saveUser(user) {
  const users = getUsers();
  const idx = users.findIndex(u => u.id === user.id);
  if (idx >= 0) users[idx] = user;
  else users.push(user);
  return _set(KEYS.USERS, users);
}

// ── Session ──────────────────────────────────

function getSession() {
  const s = _get(KEYS.SESSION);
  if (!s) return null;
  if (new Date(s.expires_at) < new Date()) {
    clearSession();
    return null;
  }
  return s;
}

function saveSession(session) {
  return _set(KEYS.SESSION, session);
}

function clearSession() {
  _del(KEYS.SESSION);
}

function getCurrentUser() {
  const session = getSession();
  if (!session) return null;
  return getUserById(session.user_id);
}

// ── Profile ──────────────────────────────────

function getProfile(userId) {
  return _get(KEYS.PROFILE + userId) || null;
}

function saveProfile(userId, profile) {
  return _set(KEYS.PROFILE + userId, { ...profile, updated_at: new Date().toISOString() });
}

// ── CV ───────────────────────────────────────

function getCV(userId) {
  return _get(KEYS.CV + userId) || null;
}

function saveCV(userId, cvData) {
  return _set(KEYS.CV + userId, { ...cvData, uploaded_at: new Date().toISOString() });
}

function deleteCV(userId) {
  _del(KEYS.CV + userId);
}

// ── Qualifications ───────────────────────────

function getQualifications(userId) {
  return _get(KEYS.QUALS + userId) || [];
}

function saveQualification(userId, qual) {
  const quals = getQualifications(userId);
  const idx = quals.findIndex(q => q.id === qual.id);
  if (idx >= 0) quals[idx] = qual;
  else quals.push({ ...qual, id: qual.id || crypto.randomUUID() });
  return _set(KEYS.QUALS + userId, quals);
}

function deleteQualification(userId, qualId) {
  const quals = getQualifications(userId).filter(q => q.id !== qualId);
  return _set(KEYS.QUALS + userId, quals);
}

// ── Jobs ─────────────────────────────────────

function getJobs() {
  return _get(KEYS.JOBS) || [];
}

function saveJobs(jobs) {
  return _set(KEYS.JOBS, jobs);
}

function getJobById(id) {
  return getJobs().find(j => j.id === id) || null;
}

function upsertJob(job) {
  const jobs = getJobs();
  const idx = jobs.findIndex(j => j.id === job.id);
  if (idx >= 0) jobs[idx] = job;
  else jobs.unshift(job);
  return _set(KEYS.JOBS, jobs);
}

// ── Matches ──────────────────────────────────

function getMatches(userId) {
  return _get(KEYS.MATCHES + userId) || [];
}

function saveMatches(userId, matches) {
  return _set(KEYS.MATCHES + userId, matches);
}

function getMatchForJob(userId, jobId) {
  return getMatches(userId).find(m => m.job_id === jobId) || null;
}

// ── Settings ─────────────────────────────────

function getSettings(userId) {
  return _get(KEYS.SETTINGS + userId) || {
    preferred_location: '',
    job_alert_frequency: 'daily',
    theme: 'dark',
  };
}

function saveSettings(userId, settings) {
  return _set(KEYS.SETTINGS + userId, settings);
}

// ── OpenAI Key ───────────────────────────────

function getOpenAIKey() {
  return _get(KEYS.OPENAI_KEY) || '';
}

function saveOpenAIKey(key) {
  return _set(KEYS.OPENAI_KEY, key);
}

function clearOpenAIKey() {
  _del(KEYS.OPENAI_KEY);
}

// ── Activity log ─────────────────────────────

function getActivity(userId) {
  return _get(KEYS.ACTIVITY + userId) || [];
}

function logActivity(userId, entry) {
  const log = getActivity(userId);
  log.unshift({ ...entry, id: crypto.randomUUID(), at: new Date().toISOString() });
  _set(KEYS.ACTIVITY + userId, log.slice(0, 50)); // keep last 50
}

// ── Purge all data for a user ─────────────────

function purgeUser(userId) {
  _del(KEYS.PROFILE + userId);
  _del(KEYS.CV + userId);
  _del(KEYS.QUALS + userId);
  _del(KEYS.MATCHES + userId);
  _del(KEYS.SETTINGS + userId);
  _del(KEYS.ACTIVITY + userId);
  const users = getUsers().filter(u => u.id !== userId);
  _set(KEYS.USERS, users);
  clearSession();
}

// === AUTH ===
// ═══════════════════════════════════════════════
// CAREERMATCH — AUTH
// localStorage-based auth stubbed for MySQL migration
// ═══════════════════════════════════════════════


const SESSION_DURATION_DAYS = 7;

// ── Password hashing (Web Crypto, no bcrypt needed client-side) ──

async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password + 'cm_salt_2024');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(password, hash) {
  const inputHash = await hashPassword(password);
  return inputHash === hash;
}

// ── Register ─────────────────────────────────

async function register({ name, email, password, location = '' }) {
  // Validation
  if (!name?.trim()) throw new Error('Name is required.');
  if (!email?.trim()) throw new Error('Email is required.');
  if (!password) throw new Error('Password is required.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) throw new Error('Please enter a valid email address.');

  if (getUserByEmail(email)) throw new Error('An account with this email already exists.');

  const password_hash = await hashPassword(password);
  const user = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: email.trim().toLowerCase(),
    password_hash,
    location: location.trim(),
    created_at: new Date().toISOString(),
  };

  saveUser(user);
  await _createSession(user);
  return user;
}

// ── Login ─────────────────────────────────────

async function login({ email, password }) {
  if (!email?.trim()) throw new Error('Email is required.');
  if (!password) throw new Error('Password is required.');

  const user = getUserByEmail(email.trim());
  if (!user) throw new Error('No account found with that email address.');

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) throw new Error('Incorrect password. Please try again.');

  await _createSession(user);
  return user;
}

// ── Logout ────────────────────────────────────

function logout() {
  clearSession();
  window.location.href = 'login.html';
}

// ── Session helpers ───────────────────────────

async function _createSession(user) {
  const expires = new Date();
  expires.setDate(expires.getDate() + SESSION_DURATION_DAYS);

  const session = {
    user_id: user.id,
    token: crypto.randomUUID(), // stub: replace with JWT on MySQL migration
    created_at: new Date().toISOString(),
    expires_at: expires.toISOString(),
  };

  saveSession(session);
  return session;
}



// ── Auth guard ────────────────────────────────

function requireAuth() {
  const session = getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  return getCurrentUser();
}

function redirectIfAuthed() {
  const session = getSession();
  if (session) {
    window.location.href = 'index.html';
  }
}

// ── Update user ───────────────────────────────

async function updatePassword(userId, currentPassword, newPassword) {
  const users = getUsers();
  const user = users.find(u => u.id === userId);
  if (!user) throw new Error('User not found.');

  const valid = await verifyPassword(currentPassword, user.password_hash);
  if (!valid) throw new Error('Current password is incorrect.');

  if (newPassword.length < 8) throw new Error('New password must be at least 8 characters.');

  user.password_hash = await hashPassword(newPassword);
  saveUser(user);
}

function updateUserMeta(userId, { name, email, location }) {
  const users = getUsers();
  const user = users.find(u => u.id === userId);
  if (!user) throw new Error('User not found.');

  if (email && email !== user.email && getUserByEmail(email)) {
    throw new Error('That email is already in use.');
  }

  if (name) user.name = name.trim();
  if (email) user.email = email.trim().toLowerCase();
  if (location !== undefined) user.location = location.trim();

  saveUser(user);
  return user;
}

// ── Password strength ─────────────────────────

function passwordStrength(password) {
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (score <= 1) return 'weak';
  if (score === 2) return 'fair';
  if (score === 3) return 'good';
  return 'strong';
}

// === UI COMPONENTS ===
// ═══════════════════════════════════════════════
// CAREERMATCH — UI COMPONENTS
// Toast, Modal, Loader utilities
// ═══════════════════════════════════════════════

// ── TOAST ─────────────────────────────────────

let toastContainer = null;

function getToastContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

const ICONS = {
  success: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  error: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  info: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  warning: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
};

function toast(message, type = 'info', duration = 4000) {
  const container = getToastContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <span class="toast-icon">${ICONS[type] || ICONS.info}</span>
    <span>${message}</span>
  `;
  container.appendChild(el);

  setTimeout(() => {
    el.classList.add('removing');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }, duration);
}

const showSuccess = (msg, dur) => toast(msg, 'success', dur);
const showError = (msg, dur) => toast(msg, 'error', dur || 6000);
const showInfo = (msg, dur) => toast(msg, 'info', dur);
const showWarning = (msg, dur) => toast(msg, 'warning', dur);

// ── MODAL ─────────────────────────────────────

function createModal({ id, title, body, footer = '', size = '' }) {
  const existing = document.getElementById(id);
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = id;

  backdrop.innerHTML = `
    <div class="modal ${size}">
      <div class="modal-header">
        <h3 class="modal-title">${title}</h3>
        <button class="modal-close" aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
    </div>
  `;

  document.body.appendChild(backdrop);

  // Close handlers
  backdrop.querySelector('.modal-close').addEventListener('click', () => closeModal(id));
  backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(id); });
  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') { closeModal(id); document.removeEventListener('keydown', esc); }
  });

  requestAnimationFrame(() => backdrop.classList.add('open'));
  return backdrop;
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) { el.classList.add('open'); }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove('open');
    setTimeout(() => el.remove(), 300);
  }
}

// ── CONFIRM DIALOG ────────────────────────────

function confirmDialog(message, title = 'Are you sure?') {
  return new Promise(resolve => {
    const modal = createModal({
      id: 'confirm-dialog',
      title,
      body: `<p style="color:var(--text-secondary)">${message}</p>`,
      footer: `
        <button class="btn btn-secondary" id="confirm-cancel">Cancel</button>
        <button class="btn btn-danger" id="confirm-ok">Confirm</button>
      `
    });

    modal.querySelector('#confirm-cancel').addEventListener('click', () => {
      closeModal('confirm-dialog');
      resolve(false);
    });
    modal.querySelector('#confirm-ok').addEventListener('click', () => {
      closeModal('confirm-dialog');
      resolve(true);
    });
  });
}

// ── BUTTON LOADING STATE ──────────────────────

function setButtonLoading(btn, loading, loadingText = 'Loading…') {
  if (!btn) return;
  if (loading) {
    btn._originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `
      <svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <path d="M21 12a9 9 0 11-6.219-8.56"/>
      </svg>
      ${loadingText}
    `;
  } else {
    btn.disabled = false;
    btn.innerHTML = btn._originalText || loadingText;
  }
}

// ── SKELETON LOADER ───────────────────────────

function skeletonCard() {
  return `
    <div class="card">
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:16px">
        <div class="skeleton" style="width:44px;height:44px;border-radius:10px;flex-shrink:0"></div>
        <div style="flex:1">
          <div class="skeleton" style="height:14px;width:60%;margin-bottom:8px;border-radius:6px"></div>
          <div class="skeleton" style="height:12px;width:40%;border-radius:6px"></div>
        </div>
        <div class="skeleton" style="width:52px;height:52px;border-radius:10px;flex-shrink:0"></div>
      </div>
      <div class="skeleton" style="height:12px;width:80%;margin-bottom:8px;border-radius:6px"></div>
      <div class="skeleton" style="height:12px;width:55%;margin-bottom:16px;border-radius:6px"></div>
      <div style="display:flex;gap:8px">
        <div class="skeleton" style="height:24px;width:70px;border-radius:99px"></div>
        <div class="skeleton" style="height:24px;width:60px;border-radius:99px"></div>
        <div class="skeleton" style="height:24px;width:80px;border-radius:99px"></div>
      </div>
    </div>
  `;
}

function showSkeletons(container, count = 3) {
  container.innerHTML = Array(count).fill(skeletonCard()).join('');
}

// ── EMPTY STATE ───────────────────────────────

function emptyState({ icon, title, description, action = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon}</div>
      <h3 class="empty-title">${title}</h3>
      <p class="empty-desc">${description}</p>
      ${action}
    </div>
  `;
}

// ── SCORE BADGE ───────────────────────────────

function scoreBadge(score) {
  const cls = score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low';
  return `
    <div class="score-badge ${cls}">
      <span class="score-num">${score}</span>
      <span class="score-pct">%</span>
    </div>
  `;
}

// ── SCORE RING ────────────────────────────────

function scoreRing(score, size = 80) {
  const cls = score >= 70 ? 'score-high' : score >= 40 ? 'score-mid' : 'score-low';
  const r = (size / 2) - 6;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;

  return `
    <div class="score-ring ${cls}" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle class="score-ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}"/>
        <circle class="score-ring-fill"  cx="${size / 2}" cy="${size / 2}" r="${r}"
          stroke-dasharray="${circ}" stroke-dashoffset="${offset}"/>
      </svg>
      <div class="score-ring-label">
        <span class="score-ring-num">${score}</span>
        <span class="score-ring-pct">%</span>
      </div>
    </div>
  `;
}

// ── SIDEBAR / NAV helpers ─────────────────────

function initSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const overlay = document.querySelector('.sidebar-overlay');
  const menuBtn = document.querySelector('.topbar-menu-btn');
  if (!sidebar) return;

  function openSidebar() { sidebar.classList.add('open'); overlay?.classList.add('open'); }
  function closeSidebar() { sidebar.classList.remove('open'); overlay?.classList.remove('open'); }

  menuBtn?.addEventListener('click', openSidebar);
  overlay?.addEventListener('click', closeSidebar);

  // Mark active nav item
  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-item').forEach(item => {
    const href = item.getAttribute('href') || '';
    if (href.includes(currentPage) || (currentPage === 'index.html' && href === 'index.html')) {
      item.classList.add('active');
    }
  });

  // Mark active bottom tab
  document.querySelectorAll('.bottom-tab').forEach(tab => {
    const href = tab.getAttribute('href') || '';
    if (href.includes(currentPage)) tab.classList.add('active');
  });
}

// === SKILL EXTRACTOR ===

const _TAXONOMY_DATA = { "categories": { "Technology": ["JavaScript", "TypeScript", "Python", "Java", "C#", "C++", "PHP", "Ruby", "Go", "Rust", "Swift", "Kotlin", "R", "MATLAB", "Scala", "React", "Vue", "Angular", "Next.js", "Node.js", "Express", "Django", "Flask", "FastAPI", "Spring Boot", "Laravel", "Rails", "HTML", "CSS", "SASS", "Tailwind", "Bootstrap", "REST API", "GraphQL", "WebSocket", "SQL", "MySQL", "PostgreSQL", "MongoDB", "Redis", "Elasticsearch", "SQLite", "Oracle", "DynamoDB", "Cassandra", "AWS", "Azure", "Google Cloud", "Docker", "Kubernetes", "Terraform", "CI/CD", "Jenkins", "GitHub Actions", "Git", "Linux", "Bash", "PowerShell", "Nginx", "Apache", "Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "Scikit-learn", "NLP", "Computer Vision", "Data Science", "Cybersecurity", "Penetration Testing", "Network Security", "SIEM", "Firewalls", "DevOps", "SRE", "Agile", "Scrum", "Jira", "Confluence"], "Finance": ["Financial Analysis", "Financial Modelling", "Budgeting", "Forecasting", "Accounting", "Auditing", "Tax", "IFRS", "GAAP", "Management Accounting", "Cost Accounting", "Payroll", "Excel", "SAP", "QuickBooks", "Sage", "Xero", "Pastel", "Investment Analysis", "Portfolio Management", "Risk Management", "Derivatives", "Equity Research", "Credit Analysis", "Treasury", "Cash Flow Management", "Mergers & Acquisitions", "Due Diligence", "Compliance", "AML", "KYC", "FICA", "Regulatory Reporting", "Basel III", "BCom", "CA(SA)", "CFA", "ACCA", "CPA", "CIMA"], "Healthcare": ["Patient Care", "Clinical Assessment", "Nursing", "Pharmacy", "Physiotherapy", "Occupational Therapy", "Radiology", "Pathology", "Surgery", "Anaesthesia", "Emergency Medicine", "ICU", "Theatre", "Medical Records", "ICD-10", "CPT Coding", "HPCSA", "SANC", "Public Health", "Epidemiology", "Health Promotion", "Community Health", "BLS", "ACLS", "ATLS", "CPR", "First Aid", "Medical Writing", "Clinical Trials", "GCP", "Pharmacovigilance"], "Engineering": ["Civil Engineering", "Structural Engineering", "Mechanical Engineering", "Electrical Engineering", "Chemical Engineering", "AutoCAD", "SolidWorks", "Revit", "BIM", "ETABS", "SAP2000", "STAAD.Pro", "Project Management", "PMP", "Site Management", "Construction Management", "Quantity Surveying", "Quality Control", "Quality Assurance", "ISO 9001", "NDT", "SHEQ", "OHSAS 18001", "Maintenance", "Reliability Engineering", "Root Cause Analysis", "Lean Manufacturing", "Six Sigma", "ECSA", "PrEng", "Professional Registration"], "Marketing & Sales": ["Digital Marketing", "SEO", "SEM", "Google Ads", "Meta Ads", "Content Marketing", "Email Marketing", "Social Media Marketing", "Instagram", "LinkedIn", "TikTok", "Facebook", "Twitter/X", "Brand Management", "Market Research", "Consumer Insights", "Campaign Management", "Sales", "Business Development", "Account Management", "CRM", "Salesforce", "HubSpot", "Lead Generation", "Cold Calling", "Pipeline Management", "B2B Sales", "B2C Sales", "Copywriting", "Content Writing", "UX Writing", "Adobe Creative Suite", "Canva", "Google Analytics", "Tableau", "Power BI", "Data Analysis", "Reporting"], "Legal": ["Corporate Law", "Commercial Law", "Contract Law", "Labour Law", "Property Law", "Litigation", "Legal Research", "Legal Drafting", "Conveyancing", "Notarial Practice", "LLB", "Admitted Attorney", "Advocate", "CCMA", "Labour Court", "High Court", "Compliance", "Regulatory Affairs", "Data Protection", "POPIA", "GDPR", "PAIA", "Intellectual Property", "Trademarks", "Patents", "Copyright"], "Education": ["Teaching", "Curriculum Development", "Lesson Planning", "Assessment", "Classroom Management", "SACE", "Foundation Phase", "Intermediate Phase", "Senior Phase", "FET Phase", "E-learning", "Moodle", "Blackboard", "Google Classroom", "Instructional Design", "Training", "Facilitation", "Coaching", "Mentoring", "Leadership Development", "Special Needs Education", "ECD", "Adult Education"], "Human Resources": ["Recruitment", "Talent Acquisition", "Onboarding", "Performance Management", "Employee Relations", "Payroll", "HR Administration", "HR Policies", "Labour Law", "CCMA", "Disciplinary Processes", "Learning & Development", "Training", "Succession Planning", "Talent Management", "Organisational Development", "HRIS", "SAP HR", "PeopleSoft", "Workday", "BambooHR", "Employment Equity", "BBBEE", "Skills Development", "SETA", "WSP/ATR"], "Operations & Logistics": ["Supply Chain Management", "Logistics", "Procurement", "Warehousing", "Inventory Management", "Fleet Management", "Transport", "Freight", "Customs", "Import/Export", "Incoterms", "Demand Planning", "Forecasting", "SAP SCM", "Oracle", "WMS", "ERP", "Operations Management", "Process Improvement", "Lean", "Six Sigma", "Kaizen", "APICS", "CPIM", "CIPS", "Diploma in Supply Chain"], "General": ["Microsoft Office", "Word", "Excel", "PowerPoint", "Outlook", "Teams", "SharePoint", "Communication", "Written Communication", "Presentation", "Report Writing", "Stakeholder Management", "Leadership", "Team Management", "People Management", "Coaching", "Mentoring", "Project Management", "Planning", "Time Management", "Problem Solving", "Critical Thinking", "Analytical Skills", "Customer Service", "Client Relations", "Negotiation", "Conflict Resolution", "Afrikaans", "Zulu", "Xhosa", "Sotho", "Tswana", "Venda", "English", "Driver's Licence", "Code 8", "Code 10", "Code 14", "PDP", "Research", "Data Entry", "Filing", "Administration", "Coordination"] } };

async function loadTaxonomy() {
  if (taxonomyCache) return taxonomyCache;
  const flat = [];
  for (const [category, skills] of Object.entries(_TAXONOMY_DATA.categories)) {
    for (const skill of skills) flat.push({ skill, category });
  }
  taxonomyCache = flat;
  return flat;
}

// ═══════════════════════════════════════════════
// CAREERMATCH — SKILL EXTRACTOR
// Extracts skills from CV text using taxonomy
// ═══════════════════════════════════════════════



// ── Main extraction ───────────────────────────

async function extractSkills(text) {
  const taxonomy = await loadTaxonomy();
  const found = [];
  const textLow = text.toLowerCase();

  for (const { skill, category } of taxonomy) {
    // Build a word-boundary safe search
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, 'i');

    if (regex.test(textLow)) {
      found.push({ skill, category });
    }
  }

  // Deduplicate (case-insensitive)
  const seen = new Set();
  return found.filter(({ skill }) => {
    const key = skill.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── Get just skill names ──────────────────────

async function extractSkillNames(text) {
  const skills = await extractSkills(text);
  return skills.map(s => s.skill);
}

// ── Group skills by category ──────────────────

function groupByCategory(skills) {
  const groups = {};
  for (const { skill, category } of skills) {
    if (!groups[category]) groups[category] = [];
    groups[category].push(skill);
  }
  return groups;
}

// ── SKILL SYNONYMS MAP ────────────────────────
const SKILL_SYNONYMS = {
  'javascript': ['js', 'javascript', 'ecmascript', 'es6', 'es2015', 'vanilla js', 'node'],
  'typescript': ['ts', 'typescript'],
  'python': ['python', 'python3', 'python2', 'py'],
  'react': ['react', 'reactjs', 'react.js'],
  'vue': ['vue', 'vuejs', 'vue.js'],
  'angular': ['angular', 'angularjs', 'angular.js'],
  'node.js': ['node', 'nodejs', 'node.js'],
  'next.js': ['next', 'nextjs', 'next.js'],
  'postgresql': ['postgres', 'postgresql', 'pg'],
  'mongodb': ['mongo', 'mongodb'],
  'kubernetes': ['k8s', 'kubernetes'],
  'microsoft office': ['ms office', 'microsoft office', 'office 365', 'ms word', 'ms excel'],
  'excel': ['excel', 'ms excel', 'microsoft excel', 'spreadsheets'],
  'powerpoint': ['powerpoint', 'ms powerpoint', 'ppt'],
  'sql': ['sql', 't-sql', 'pl/sql', 'mysql', 'mssql'],
  'machine learning': ['ml', 'machine learning', 'ai', 'artificial intelligence'],
  'deep learning': ['dl', 'deep learning', 'neural networks', 'cnn', 'rnn'],
  'aws': ['aws', 'amazon web services', 'amazon aws'],
  'azure': ['azure', 'microsoft azure'],
  'docker': ['docker', 'containers', 'containerization'],
  'ci/cd': ['ci/cd', 'cicd', 'devops pipeline', 'github actions', 'jenkins'],
  'rest api': ['rest', 'rest api', 'restful', 'api'],
  'graphql': ['graphql', 'gql'],
  'css': ['css', 'css3', 'stylesheet'],
  'html': ['html', 'html5'],
  'git': ['git', 'github', 'gitlab', 'version control', 'source control'],
  'linux': ['linux', 'unix', 'bash', 'shell', 'ubuntu'],
  'agile': ['agile', 'scrum', 'kanban', 'sprint'],
  'project management': ['project management', 'pm', 'pmp', 'prince2'],
  'ca(sa)': ['ca', 'ca(sa)', 'chartered accountant'],
  'bcom': ['bcom', 'b.com', 'bachelor of commerce'],
  'llb': ['llb', 'll.b', 'bachelor of laws'],
  'b.com': ['bcom', 'b.com', 'bcom'],
  'sace': ['sace', 'south african council for educators'],
  'microsoft word': ['word', 'ms word', 'microsoft word'],
  'google analytics': ['google analytics', 'ga', 'ga4'],
  'salesforce': ['salesforce', 'sfdc', 'crm'],
  'sap': ['sap', 'sap erp', 'sap hana'],
  'power bi': ['power bi', 'powerbi', 'microsoft power bi'],
  'tableau': ['tableau', 'data visualization'],
  'communication': ['communication', 'communication skills', 'verbal communication', 'written communication'],
  'leadership': ['leadership', 'people management', 'team leadership', 'managing teams'],
  'analysis': ['analysis', 'analytical', 'analytical skills', 'data analysis'],
  'research': ['research', 'research skills', 'academic research'],
};

// Build reverse synonym lookup
const _synonymLookup = {};
for (const [canonical, synonyms] of Object.entries(SKILL_SYNONYMS)) {
  for (const syn of synonyms) {
    _synonymLookup[syn.toLowerCase()] = canonical;
  }
}

function normalizeSkill(skill) {
  const lower = skill.toLowerCase().trim();
  return _synonymLookup[lower] || lower;
}

// ── SKILL RARITY WEIGHTING ────────────────────
// Skills appearing in fewer jobs = rarer = higher weight
function computeSkillRarity(jobs) {
  const freq = {};
  jobs.forEach(function (job) {
    (job.skills_required || []).forEach(function (s) {
      const n = normalizeSkill(s);
      freq[n] = (freq[n] || 0) + 1;
    });
  });
  return freq;
}

let _skillFrequency = {};

function getSkillWeight(skill, totalJobs) {
  const n = normalizeSkill(skill);
  const freq = _skillFrequency[n] || 1;
  // Rare skills (appear in <10% of jobs) get 2x weight
  // Common skills (>50% of jobs) get 0.7x weight
  const pct = freq / Math.max(totalJobs, 1);
  if (pct < 0.1) return 2.0;
  if (pct < 0.25) return 1.4;
  if (pct < 0.5) return 1.0;
  return 0.7;
}

// ── SKILL OVERLAP WITH SYNONYMS + WEIGHTING ───
function skillOverlap(userSkills, requiredSkills, totalJobs) {
  const userNorm = new Set(userSkills.map(normalizeSkill));

  var matched = [], missing = [], matchedWeightSum = 0, totalWeightSum = 0;
  var jobs = totalJobs || 15;

  requiredSkills.forEach(function (s) {
    var norm = normalizeSkill(s);
    var weight = getSkillWeight(s, jobs);
    totalWeightSum += weight;
    if (userNorm.has(norm)) {
      matched.push(s);
      matchedWeightSum += weight;
    } else {
      missing.push(s);
    }
  });

  return { matched, missing, matchedWeightSum, totalWeightSum };
}

// ── SCORE SKILL MATCH (0-50) ─────────────────
function scoreSkillMatch(userSkills, requiredSkills, totalJobs) {
  if (!requiredSkills.length) return 30;
  var result = skillOverlap(userSkills, requiredSkills, totalJobs);
  if (result.totalWeightSum === 0) return 30;
  return Math.round((result.matchedWeightSum / result.totalWeightSum) * 50);
}

// ── EDUCATION RELEVANCE SCORING (0-10 bonus) ─
const EDUCATION_KEYWORDS = {
  'technology': ['computer science', 'software', 'it', 'information technology', 'engineering', 'bsc', 'beng', 'btech'],
  'finance': ['accounting', 'finance', 'economics', 'bcom', 'ca', 'cima', 'acca', 'cfa', 'commerce'],
  'healthcare': ['medicine', 'nursing', 'pharmacy', 'physiotherapy', 'health', 'mbchb', 'bpharm', 'bns'],
  'legal': ['law', 'llb', 'legal', 'jurisprudence'],
  'education': ['education', 'teaching', 'pedagogy', 'bed', 'pgce'],
  'marketing': ['marketing', 'communications', 'media', 'journalism', 'ba'],
  'engineering': ['engineering', 'mechanical', 'electrical', 'civil', 'chemical', 'beng', 'bsc eng'],
  'hr': ['human resources', 'industrial psychology', 'hr', 'psychology', 'organisational'],
};

function scoreEducationRelevance(quals, jobTitle) {
  if (!quals || !quals.length) return 0;
  var titleLow = jobTitle.toLowerCase();

  // Determine job category
  var jobCategory = 'general';
  var catMap = {
    'technology': ['developer', 'engineer', 'programmer', 'software', 'devops', 'data', 'cloud', 'it', 'tech'],
    'finance': ['accountant', 'finance', 'auditor', 'analyst', 'banker', 'trader', 'tax'],
    'healthcare': ['nurse', 'doctor', 'pharmacist', 'therapist', 'clinical', 'medical', 'health'],
    'legal': ['lawyer', 'attorney', 'legal', 'advocate', 'counsel'],
    'education': ['teacher', 'lecturer', 'educator', 'tutor', 'professor'],
    'marketing': ['marketing', 'brand', 'digital', 'content', 'seo', 'social media'],
    'engineering': ['civil', 'mechanical', 'electrical', 'structural', 'chemical'],
    'hr': ['human resources', 'recruiter', 'talent', 'people'],
  };
  for (var [cat, kws] of Object.entries(catMap)) {
    if (kws.some(function (k) { return titleLow.includes(k); })) { jobCategory = cat; break; }
  }

  var relevantKws = EDUCATION_KEYWORDS[jobCategory] || [];
  var score = 0;
  quals.forEach(function (q) {
    var text = ((q.title || '') + ' ' + (q.institution || '')).toLowerCase();
    if (relevantKws.some(function (k) { return text.includes(k); })) score += 5;
    // Any degree = baseline
    if (/\b(bsc|ba|bcom|btech|beng|honours|hons|masters|msc|mba|phd|diploma|degree|certificate)\b/i.test(text)) score += 2;
  });
  return Math.min(10, score);
}

// ── EXPERIENCE YEARS SCORING (0-10 bonus) ────
function scoreExperienceYears(userYears, jobTitle, jobDescription) {
  if (userYears === undefined || userYears === null) return 5; // neutral
  var years = parseInt(userYears) || 0;

  // Try extract required years from job description
  var reqYears = 0;
  if (jobDescription) {
    var m = jobDescription.match(/(\d+)\+?\s*years?\s*(of\s*)?(experience|exp)/i);
    if (m) reqYears = parseInt(m[1]);
  }

  // Level inference from title if no explicit years
  if (!reqYears) {
    var t = jobTitle.toLowerCase();
    if (/\b(junior|graduate|entry|trainee|intern)\b/.test(t)) reqYears = 1;
    else if (/\b(senior|lead|principal|head|manager|director)\b/.test(t)) reqYears = 7;
    else reqYears = 3;
  }

  var diff = years - reqYears;
  if (diff >= 0 && diff <= 3) return 10;  // perfect fit
  if (diff > 3) return 7;                  // overqualified
  if (diff >= -1) return 6;               // close
  if (diff >= -3) return 3;               // a bit short
  return 1;                                // significantly underqualified
}

// ── PARSE MANUALLY ENTERED SKILLS ────────────
function parseSkillInput(input) {
  return input
    .split(/[,;|\n]/)
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 1 && s.length < 80; })
    .filter(function (s, i, arr) { return arr.findIndex(function (x) { return x.toLowerCase() === s.toLowerCase(); }) === i; });
}

// ── SUGGEST SKILLS FOR TITLE ──────────────────
async function suggestSkillsForTitle(title) {
  const taxonomy = await loadTaxonomy();
  const titleLow = title.toLowerCase();
  const categoryMap = {
    developer: 'Technology', engineer: 'Technology', programmer: 'Technology',
    devops: 'Technology', data: 'Technology', cloud: 'Technology',
    accountant: 'Finance', finance: 'Finance', auditor: 'Finance',
    analyst: 'Finance', trader: 'Finance',
    nurse: 'Healthcare', doctor: 'Healthcare', clinical: 'Healthcare',
    pharmacist: 'Healthcare', medical: 'Healthcare',
    lawyer: 'Legal', attorney: 'Legal', legal: 'Legal',
    teacher: 'Education', lecturer: 'Education', trainer: 'Education',
    marketing: 'Marketing & Sales', sales: 'Marketing & Sales', brand: 'Marketing & Sales',
    hr: 'Human Resources', human: 'Human Resources',
    logistics: 'Operations & Logistics', supply: 'Operations & Logistics',
    civil: 'Engineering', mechanical: 'Engineering', electrical: 'Engineering',
  };
  let targetCategory = 'General';
  for (const [keyword, category] of Object.entries(categoryMap)) {
    if (titleLow.includes(keyword)) { targetCategory = category; break; }
  }
  return taxonomy
    .filter(function (t) { return t.category === targetCategory || t.category === 'General'; })
    .map(function (t) { return t.skill; })
    .slice(0, 20);
}



// === MATCHER ===
// ═══════════════════════════════════════════════
// CAREERMATCH — MATCHING ENGINE
// Scores jobs against user profile (0–100)
// ═══════════════════════════════════════════════



// ── Title similarity (Levenshtein-based) ──────

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function titleSimilarity(a, b) {
  const clean = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const ca = clean(a), cb = clean(b);
  if (ca === cb) return 1;

  // Token overlap (words in common)
  const wa = new Set(ca.split(/\s+/));
  const wb = new Set(cb.split(/\s+/));
  const common = [...wa].filter(w => wb.has(w) && w.length > 2).length;
  const tokenScore = common / Math.max(wa.size, wb.size);

  // Edit distance similarity
  const maxLen = Math.max(ca.length, cb.length);
  const editScore = maxLen ? 1 - levenshtein(ca, cb) / maxLen : 0;

  return Math.max(tokenScore, editScore * 0.6);
}

function scoreTitleMatch(userTitles, jobTitle) {
  if (!userTitles?.length) return 10; // neutral

  const best = Math.max(...userTitles.map(t => titleSimilarity(t, jobTitle)));
  return Math.round(best * 30);
}

// ── Experience level scoring ──────────────────

const LEVEL_RANK = { junior: 1, mid: 2, senior: 3, any: 2 };

function scoreExperienceMatch(userLevel, jobLevel) {
  if (!jobLevel || jobLevel === 'any') return 20; // no restriction = full points

  const uRank = LEVEL_RANK[userLevel] ?? 2;
  const jRank = LEVEL_RANK[jobLevel] ?? 2;

  if (uRank === jRank) return 20;
  if (Math.abs(uRank - jRank) === 1) return 12; // one level off
  return 4; // two levels off (e.g. junior applying for senior)
}

// ── Location match ────────────────────────────

function scoreLocationMatch(userLocation, jobLocation) {
  if (!userLocation || !jobLocation) return 0;
  if (jobLocation.toLowerCase() === 'remote') return 5;

  const ul = userLocation.toLowerCase();
  const jl = jobLocation.toLowerCase();

  if (ul === jl) return 5;
  // Same province check (crude, but good enough for SA)
  const provinces = ['gauteng', 'western cape', 'kwazulu-natal', 'eastern cape', 'limpopo', 'mpumalanga', 'north west', 'free state', 'northern cape'];
  for (const prov of provinces) {
    if (ul.includes(prov) && jl.includes(prov)) return 3;
  }
  return 0;
}

// ── Main match function ───────────────────────

function matchJobToProfile(job, profile, cv, allJobs) {
  var totalJobs = allJobs ? allJobs.length : 15;

  // Seed rarity data if we have all jobs
  if (allJobs && allJobs.length) {
    _skillFrequency = computeSkillRarity(allJobs);
  }

  var userSkills = [].concat(
    (profile && profile.skills) || [],
    (cv && cv.skills) || []
  ).map(function (s) { return typeof s === 'string' ? s : s.skill; });

  var quals = (profile && profile.qualifications) || [];
  var userYears = (profile && profile.experience_years) || (cv && cv.experience_years) || null;
  var userTitles = [profile && profile.headline, cv && cv.detected_title].filter(Boolean);
  var userLevel = (cv && cv.experience_level) || 'mid';
  var userLoc = (profile && profile.location) || '';

  // Component scores (max 100)
  var skillScore = scoreSkillMatch(userSkills, job.skills_required || [], totalJobs);  // 0-50
  var titleScore = scoreTitleMatch(userTitles, job.title);                              // 0-25
  var expScore = scoreExperienceMatch(userLevel, job.experience_level);               // 0-10
  var eduBonus = scoreEducationRelevance(quals, job.title);                           // 0-10
  var yearsBonus = scoreExperienceYears(userYears, job.title, job.description);        // 0-10 (scaled to 5)
  var locBonus = scoreLocationMatch(userLoc, job.location);                           // 0-5

  // Scale yearsBonus to max 5 to keep total <= 100
  yearsBonus = Math.round(yearsBonus / 2);

  var total = Math.min(100, skillScore + titleScore + expScore + eduBonus + yearsBonus + locBonus);

  var overlapResult = skillOverlap(userSkills, job.skills_required || [], totalJobs);

  return {
    job_id: job.id,
    score: total,
    matched_skills: overlapResult.matched,
    missing_skills: overlapResult.missing,
    breakdown: {
      skills: skillScore,
      title: titleScore,
      experience: expScore,
      education: eduBonus,
      years: yearsBonus,
      location: locBonus,
    },
    computed_at: new Date().toISOString(),
  };
}

// ── Batch match all jobs ──────────────────────

function matchAllJobs(jobs, profile, cv) {
  // Pre-compute rarity across all jobs
  _skillFrequency = computeSkillRarity(jobs);
  return jobs
    .map(function (job) { return { job: job, match: matchJobToProfile(job, profile, cv, jobs) }; })
    .sort((a, b) => b.match.score - a.match.score);
}

// ── Score label ──────────────────────────────

function scoreLabel(score) {
  if (score >= 70) return { label: 'Strong match', cls: 'high' };
  if (score >= 40) return { label: 'Partial match', cls: 'mid' };
  return { label: 'Low match', cls: 'low' };
}

// ── Breakdown for display ─────────────────────

function breakdownRows(breakdown) {
  var rows = [
    { label: 'Skills match', value: breakdown.skills || 0, max: 50, colour: 'blue' },
    { label: 'Title alignment', value: breakdown.title || 0, max: 25, colour: 'green' },
    { label: 'Experience level', value: breakdown.experience || 0, max: 10, colour: 'amber' },
    { label: 'Education fit', value: breakdown.education || 0, max: 10, colour: 'violet' },
    { label: 'Years matched', value: breakdown.years || 0, max: 5, colour: 'teal' },
    { label: 'Location match', value: breakdown.location || 0, max: 5, colour: 'brand' },
  ];
  return rows.map(function (r) {
    return Object.assign({}, r, { pct: Math.round((r.value / r.max) * 100) });
  });
}

// === JOB LINKS ===
// ═══════════════════════════════════════════════
// CAREERMATCH — JOB LINKS + SEED DATA
// Build search URLs, generate realistic seed jobs
// ═══════════════════════════════════════════════

// ── Search URL builders ───────────────────────

// ── JOB SEARCH URL BUILDERS ──────────────────
// Each platform uses its real search query format

function buildLinkedInURL(ctx) {
  var q = [ctx.title, ctx.skills && ctx.skills[0]].filter(Boolean).join(' ');
  return 'https://www.linkedin.com/jobs/search/?keywords=' + encodeURIComponent(q) +
    '&location=' + encodeURIComponent(ctx.location || 'South Africa') +
    '&f_TPR=r2592000&f_WT=1%2C2%2C3';
}

function buildIndeedURL(ctx) {
  var q = [ctx.title, ctx.skills && ctx.skills[0]].filter(Boolean).join(' ');
  return 'https://za.indeed.com/jobs?q=' + encodeURIComponent(q) +
    '&l=' + encodeURIComponent(ctx.location || 'South Africa') +
    '&fromage=30&sort=date';
}

function buildCareerJunctionURL(ctx) {
  // CareerJunction real search format
  var slug = ctx.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  var loc = (ctx.location || 'south-africa').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return 'https://www.careerjunction.co.za/jobs/' + slug + '/' + loc + '/';
}

function buildPNetURL(ctx) {
  // PNet real search format
  var slug = ctx.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return 'https://www.pnet.co.za/jobs/' + slug + '/south-africa/?' +
    'keywords=' + encodeURIComponent(ctx.title);
}

function buildJobMailURL(ctx) {
  return 'https://www.jobmail.co.za/jobs/' +
    encodeURIComponent(ctx.title.toLowerCase().replace(/\s+/g, '-')) +
    '/?search=' + encodeURIComponent(ctx.title);
}

function buildBizcommunityURL(ctx) {
  return 'https://www.bizcommunity.com/jobs/Search.aspx?s=' + encodeURIComponent(ctx.title);
}

// ── SOURCE PLATFORM METADATA ─────────────────
var SOURCE_META = {
  linkedin: { label: 'LinkedIn', color: '#0077B5', icon: 'linkedin' },
  indeed: { label: 'Indeed', color: '#003A9B', icon: 'indeed' },
  careerjunction: { label: 'CareerJunction', color: '#E55A00', icon: 'careerjunction' },
  pnet: { label: 'PNet', color: '#0D9488', icon: 'pnet' },
  jobmail: { label: 'JobMail', color: '#7C3AED', icon: 'jobmail' },
};

function getSourceLabel(source) {
  return (SOURCE_META[source] && SOURCE_META[source].label) || source;
}

// ── Build apply links ─────────────────────────
// The FIRST link is always the original post (source_url).
// The rest are "also search on" fallback links.
function buildApplyLinks(job, userLocation) {
  var links = [];
  var ctx = {
    title: job.title,
    location: userLocation || job.location || 'South Africa',
    skills: (job.skills_required || []).slice(0, 2),
  };

  // 1. Original post/search URL — always expose the source supplied by the listing
  if (job.source_url) {
    var meta = SOURCE_META[job.source] || { label: getSourceLabel(job.source), color: '#ff385c', icon: job.source };
    links.push({
      platform: meta.label,
      icon: meta.icon,
      url: job.source_url,
      color: meta.color,
      isOriginal: true,
    });
  }

  // 2. Fallback search links on other platforms (excluding the original source)
  var fallbacks = [
    { source: 'linkedin', platform: 'LinkedIn', icon: 'linkedin', url: buildLinkedInURL(ctx), color: '#0077B5' },
    { source: 'indeed', platform: 'Indeed', icon: 'indeed', url: buildIndeedURL(ctx), color: '#003A9B' },
    { source: 'careerjunction', platform: 'CareerJunction', icon: 'careerjunction', url: buildCareerJunctionURL(ctx), color: '#E55A00' },
    { source: 'pnet', platform: 'PNet', icon: 'pnet', url: buildPNetURL(ctx), color: '#0D9488' },
  ];

  fallbacks.forEach(function (f) {
    if (f.source !== job.source) {
      links.push({ platform: f.platform, icon: f.icon, url: f.url, color: f.color, isOriginal: false });
    }
  });

  return links;
}

function getExternalListingAction(url) {
  return isJobSearchUrl(url) ? 'Search for this role on' : 'View original posting on';
}

// ── Real-time job feed refresh ────────────────
// Polls localStorage for new jobs and triggers UI update
var _jobFeedCallbacks = [];
var _jobFeedTimer = null;

function onJobFeedUpdate(callback) {
  _jobFeedCallbacks.push(callback);
}

function triggerJobFeedUpdate() {
  _jobFeedCallbacks.forEach(function (cb) { try { cb(); } catch (e) { } });
}

function startJobFeedRefresh(intervalMs) {
  intervalMs = intervalMs || 30000; // 30s default
  if (_jobFeedTimer) clearInterval(_jobFeedTimer);
  _jobFeedTimer = setInterval(function () {
    // In Phase 2: fetch new jobs from API and merge
    // For now: check if jobs in localStorage were updated externally
    triggerJobFeedUpdate();
  }, intervalMs);
}

// ── Seed job generator ────────────────────────
// Generic seed data used for first-run experience.
// Jobs are industry-neutral; matched dynamically against user CV.

function generateSeedJobs() {
  var now = new Date();
  function daysAgo(d) { return new Date(now - d * 86400000).toISOString(); }

  // source_url = the actual original job posting URL on that platform
  // For seed data these are real representative search/listing URLs.
  // When real jobs are fetched (Phase 2 backend), each job will carry
  // its exact listing URL from the platform's API or scraper.
  return [
    {
      id: 'seed-001',
      title: 'Senior Software Developer',
      company: 'TechVentures SA',
      location: 'Johannesburg, Gauteng',
      description: 'We are looking for a Senior Software Developer to join our growing team. You will be responsible for designing, developing, and maintaining scalable software solutions. Strong problem-solving skills and experience with modern development practices required.',
      skills_required: ['JavaScript', 'React', 'Node.js', 'SQL', 'Git', 'REST API', 'Agile'],
      experience_level: 'senior',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=Senior+Software+Developer&location=Johannesburg%2C+Gauteng&f_TPR=r2592000',
      salary_range: 'R60,000 – R85,000/month',
      remote: false,
      fetched_at: daysAgo(0),
    },
    {
      id: 'seed-002',
      title: 'Financial Analyst',
      company: 'CapitalEdge Finance',
      location: 'Cape Town, Western Cape',
      description: 'Join our finance team as a Financial Analyst. You will prepare financial reports, conduct variance analysis, and support strategic decision-making. CA(SA) or BCom Finance with 3+ years experience preferred.',
      skills_required: ['Financial Analysis', 'Excel', 'Financial Modelling', 'Budgeting', 'IFRS', 'PowerPoint', 'SAP'],
      experience_level: 'mid',
      source: 'careerjunction',
      source_url: 'https://www.careerjunction.co.za/jobs/financial-analyst/cape-town/',
      salary_range: 'R35,000 – R55,000/month',
      remote: false,
      fetched_at: daysAgo(1),
    },
    {
      id: 'seed-003',
      title: 'Digital Marketing Manager',
      company: 'BrandUp Agency',
      location: 'Sandton, Gauteng',
      description: 'Lead digital marketing strategy across multiple client accounts. Manage SEO/SEM campaigns, social media presence, content calendars, and performance reporting. 4+ years in digital marketing required.',
      skills_required: ['Digital Marketing', 'SEO', 'Google Ads', 'Meta Ads', 'Content Marketing', 'Google Analytics', 'Social Media Marketing'],
      experience_level: 'senior',
      source: 'indeed',
      source_url: 'https://za.indeed.com/jobs?q=Digital+Marketing+Manager&l=Sandton%2C+Gauteng&fromage=30',
      salary_range: 'R45,000 – R65,000/month',
      remote: true,
      fetched_at: daysAgo(1),
    },
    {
      id: 'seed-004',
      title: 'Registered Nurse (ICU)',
      company: 'Medicross Health Network',
      location: 'Durban, KwaZulu-Natal',
      description: 'Seeking a dedicated Registered Nurse for our ICU ward. Must be SANC registered with ICU experience. Responsibilities include patient assessment, medication administration, and critical care management.',
      skills_required: ['Nursing', 'Patient Care', 'ICU', 'ACLS', 'BLS', 'Clinical Assessment', 'SANC'],
      experience_level: 'mid',
      source: 'careerjunction',
      source_url: 'https://www.careerjunction.co.za/jobs/registered-nurse/durban/',
      salary_range: 'R28,000 – R42,000/month',
      remote: false,
      fetched_at: daysAgo(2),
    },
    {
      id: 'seed-005',
      title: 'Civil Engineer',
      company: 'AfriStructure Engineering',
      location: 'Pretoria, Gauteng',
      description: 'We require a qualified Civil Engineer for infrastructure projects across Gauteng. Experience in road construction, storm water design, and project supervision required. ECSA registration advantageous.',
      skills_required: ['Civil Engineering', 'AutoCAD', 'Project Management', 'Structural Engineering', 'ECSA', 'Site Management', 'Quality Control'],
      experience_level: 'mid',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=Civil+Engineer&location=Pretoria%2C+Gauteng&f_TPR=r2592000',
      salary_range: 'R40,000 – R60,000/month',
      remote: false,
      fetched_at: daysAgo(2),
    },
    {
      id: 'seed-006',
      title: 'Human Resources Manager',
      company: 'PeopleFirst Solutions',
      location: 'Johannesburg, Gauteng',
      description: 'Manage the full HR function including recruitment, employee relations, performance management, and HR compliance. Strong knowledge of South African labour law essential. SABPP membership advantageous.',
      skills_required: ['Recruitment', 'Employee Relations', 'Labour Law', 'Performance Management', 'HR Administration', 'CCMA', 'Payroll'],
      experience_level: 'senior',
      source: 'indeed',
      source_url: 'https://za.indeed.com/jobs?q=Human+Resources+Manager&l=Johannesburg%2C+Gauteng&fromage=30',
      salary_range: 'R50,000 – R70,000/month',
      remote: false,
      fetched_at: daysAgo(3),
    },
    {
      id: 'seed-007',
      title: 'Data Scientist',
      company: 'Insights Analytics',
      location: 'Cape Town, Western Cape',
      description: 'Build predictive models and data pipelines to solve business problems. Work closely with stakeholders to translate data insights into actionable strategies. Python, R, and ML frameworks required.',
      skills_required: ['Python', 'Machine Learning', 'Data Science', 'SQL', 'R', 'TensorFlow', 'Statistics', 'Data Analysis'],
      experience_level: 'mid',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=Data+Scientist&location=Cape+Town%2C+Western+Cape&f_TPR=r2592000',
      salary_range: 'R55,000 – R80,000/month',
      remote: true,
      fetched_at: daysAgo(3),
    },
    {
      id: 'seed-008',
      title: 'Supply Chain Coordinator',
      company: 'LogiFlow SA',
      location: 'Germiston, Gauteng',
      description: 'Coordinate end-to-end supply chain activities including procurement, warehousing, and distribution. ERP system experience essential. APICS certification advantageous.',
      skills_required: ['Supply Chain Management', 'Logistics', 'Procurement', 'Inventory Management', 'SAP', 'ERP', 'Microsoft Office'],
      experience_level: 'junior',
      source: 'careerjunction',
      source_url: 'https://www.careerjunction.co.za/jobs/supply-chain-coordinator/gauteng/',
      salary_range: 'R18,000 – R28,000/month',
      remote: false,
      fetched_at: daysAgo(4),
    },
    {
      id: 'seed-009',
      title: 'Attorney: Commercial Law',
      company: 'Norton & Associates Inc.',
      location: 'Cape Town, Western Cape',
      description: 'Admitted attorney required for commercial law practice. Responsibilities include contract drafting, corporate transactions, and client advisory. LLB and 3+ years PQE required.',
      skills_required: ['Corporate Law', 'Contract Law', 'Legal Drafting', 'Commercial Law', 'Compliance', 'LLB', 'Admitted Attorney'],
      experience_level: 'mid',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=Attorney+Commercial+Law&location=Cape+Town%2C+Western+Cape&f_TPR=r2592000',
      salary_range: 'R45,000 – R65,000/month',
      remote: false,
      fetched_at: daysAgo(4),
    },
    {
      id: 'seed-010',
      title: 'Secondary School Teacher: Mathematics',
      company: 'Greenfield Private School',
      location: 'Centurion, Gauteng',
      description: 'Qualified Mathematics teacher required for Grade 8–12. SACE registration essential. Strong classroom management skills and passion for student development required.',
      skills_required: ['Teaching', 'Mathematics', 'Curriculum Development', 'Assessment', 'Classroom Management', 'SACE', 'Lesson Planning'],
      experience_level: 'mid',
      source: 'indeed',
      source_url: 'https://za.indeed.com/jobs?q=Mathematics+Teacher&l=Centurion%2C+Gauteng&fromage=30',
      salary_range: 'R22,000 – R35,000/month',
      remote: false,
      fetched_at: daysAgo(5),
    },
    {
      id: 'seed-011',
      title: 'UX/UI Designer',
      company: 'PixelLab Studio',
      location: 'Remote (South Africa)',
      description: 'Design intuitive digital experiences for web and mobile products. Conduct user research, create wireframes and prototypes, and collaborate with development teams. Figma expertise required.',
      skills_required: ['UX Design', 'UI Design', 'Figma', 'Prototyping', 'User Research', 'Wireframing', 'CSS'],
      experience_level: 'mid',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=UX+UI+Designer&location=South+Africa&f_WT=2&f_TPR=r2592000',
      salary_range: 'R35,000 – R55,000/month',
      remote: true,
      fetched_at: daysAgo(5),
    },
    {
      id: 'seed-012',
      title: 'Junior Accountant',
      company: 'Grant & Partners Accounting',
      location: 'Port Elizabeth, Eastern Cape',
      description: 'Entry-level accounting role for a BCom graduate. Responsibilities include bookkeeping, bank reconciliations, VAT returns, and financial reporting support.',
      skills_required: ['Accounting', 'Bookkeeping', 'Excel', 'Pastel', 'Sage', 'Tax', 'BCom'],
      experience_level: 'junior',
      source: 'careerjunction',
      source_url: 'https://www.careerjunction.co.za/jobs/junior-accountant/port-elizabeth/',
      salary_range: 'R12,000 – R18,000/month',
      remote: false,
      fetched_at: daysAgo(6),
    },
    {
      id: 'seed-013',
      title: 'Operations Manager',
      company: 'Momentum Manufacturing',
      location: 'Ekurhuleni, Gauteng',
      description: 'Oversee daily manufacturing operations, drive continuous improvement, and manage a team of 40+ employees. Lean/Six Sigma and ISO experience advantageous.',
      skills_required: ['Operations Management', 'Lean', 'Six Sigma', 'Team Management', 'Quality Control', 'ISO 9001', 'SAP'],
      experience_level: 'senior',
      source: 'indeed',
      source_url: 'https://za.indeed.com/jobs?q=Operations+Manager+Manufacturing&l=Ekurhuleni%2C+Gauteng&fromage=30',
      salary_range: 'R55,000 – R80,000/month',
      remote: false,
      fetched_at: daysAgo(6),
    },
    {
      id: 'seed-014',
      title: 'Sales Representative (B2B)',
      company: 'Apex Business Solutions',
      location: 'Johannesburg, Gauteng',
      description: 'Drive new business acquisition and manage existing client relationships. Target corporate accounts. Own vehicle required. Commission structure available.',
      skills_required: ['B2B Sales', 'Business Development', 'CRM', 'Salesforce', 'Negotiation', 'Cold Calling', 'Microsoft Office'],
      experience_level: 'junior',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=B2B+Sales+Representative&location=Johannesburg%2C+Gauteng&f_TPR=r2592000',
      salary_range: 'R15,000 – R25,000/month + commission',
      remote: false,
      fetched_at: daysAgo(7),
    },
    {
      id: 'seed-015',
      title: 'DevOps Engineer',
      company: 'CloudCore Technologies',
      location: 'Remote (South Africa)',
      description: 'Build and maintain CI/CD pipelines, manage cloud infrastructure, and ensure system reliability. AWS or Azure experience required. Kubernetes proficiency advantageous.',
      skills_required: ['DevOps', 'AWS', 'Kubernetes', 'Docker', 'CI/CD', 'Terraform', 'Linux', 'Python'],
      experience_level: 'mid',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=DevOps+Engineer&location=South+Africa&f_WT=2&f_TPR=r2592000',
      salary_range: 'R65,000 – R95,000/month',
      remote: true,
      fetched_at: daysAgo(7),
    },
    {
      id: 'seed-016',
      title: 'Mechanical Engineer',
      company: 'ProTech Industries',
      location: 'Durban, KwaZulu-Natal',
      description: 'Seeking a Mechanical Engineer to support production and maintenance operations. Responsible for equipment design, troubleshooting, and process improvements in a fast-paced manufacturing environment.',
      skills_required: ['Mechanical Engineering', 'AutoCAD', 'SolidWorks', 'Maintenance', 'Project Management', 'Quality Control', 'Root Cause Analysis'],
      experience_level: 'mid',
      source: 'pnet',
      source_url: 'https://www.pnet.co.za/jobs/mechanical-engineer/south-africa/?keywords=Mechanical+Engineer',
      salary_range: 'R38,000 – R58,000/month',
      remote: false,
      fetched_at: daysAgo(0),
    },
    {
      id: 'seed-017',
     
      title: 'Pharmacist',
      company: 'MediPlus Pharmacy Group',
      location: 'Pretoria, Gauteng',
      description: 'Community pharmacist required for a busy retail pharmacy. Must be registered with SAPC. Responsible for dispensing, patient counselling, and stock management.',
      skills_required: ['Pharmacy', 'Dispensing', 'Patient Care', 'SAPC', 'Stock Management', 'Customer Service', 'Pharmacovigilance'],
      experience_level: 'mid',
      source: 'pnet',
      source_url: 'https://www.pnet.co.za/jobs/pharmacist/south-africa/?keywords=Pharmacist',
      salary_range: 'R35,000 – R50,000/month',
      remote: false,
      fetched_at: daysAgo(1),
    },
    {
      id: 'seed-018',
      title: 'Python Backend Developer',
      company: 'Fintech Labs SA',
      location: 'Cape Town, Western Cape',
      description: 'Build robust backend services for our fintech platform. Work with Python, Django, PostgreSQL, and AWS. Strong understanding of REST APIs and microservices architecture required.',
      skills_required: ['Python', 'Django', 'PostgreSQL', 'AWS', 'REST API', 'Docker', 'Microservices', 'Git'],
      experience_level: 'mid',
      source: 'careerjunction',
      source_url: 'https://www.careerjunction.co.za/jobs/python-developer/cape-town/',
      salary_range: 'R60,000 – R90,000/month',
      remote: true,
      fetched_at: daysAgo(2),
    },
    {
      id: 'seed-019',
      title: 'Brand Manager',
      company: 'Momentum Consumer Brands',
      location: 'Johannesburg, Gauteng',
      description: 'Own the brand strategy and execution for a portfolio of FMCG products. Manage agencies, media planning, NPD launches, and consumer insights. 5+ years FMCG brand management required.',
      skills_required: ['Brand Management', 'Marketing Strategy', 'FMCG', 'Market Research', 'Campaign Management', 'Budgeting', 'PowerPoint'],
      experience_level: 'senior',
      source: 'indeed',
      source_url: 'https://za.indeed.com/jobs?q=Brand+Manager+FMCG&l=Johannesburg%2C+Gauteng&fromage=30',
      salary_range: 'R55,000 – R75,000/month',
      remote: false,
      fetched_at: daysAgo(3),
    },
    {
      id: 'seed-020',
      title: 'Graduate Trainee: Finance',
      company: 'Standard Bank',
      location: 'Johannesburg, Gauteng',
      description: 'Exciting graduate programme for BCom/BEng graduates. Rotational exposure across treasury, credit risk, and financial reporting. Strong academic record and analytical skills required.',
      skills_required: ['Financial Analysis', 'Excel', 'BCom', 'Analytical Skills', 'Communication', 'Microsoft Office', 'Teamwork'],
      experience_level: 'junior',
      source: 'linkedin',
      source_url: 'https://www.linkedin.com/jobs/search/?keywords=Graduate+Trainee+Finance+Bank&location=Johannesburg%2C+Gauteng&f_TPR=r2592000',
      salary_range: 'R18,000 – R25,000/month',
      remote: false,
      fetched_at: daysAgo(4),
    },
  ].map(function (job) { return Object.assign({}, job, { id: job.id || crypto.randomUUID() }); });
}

// ── Relative time formatter ───────────────────

function timeAgo(isoString) {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(isoString).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

// === CV PARSER ===
// ═══════════════════════════════════════════════
// CAREERMATCH — CV PARSER
// Extracts text from PDF and DOCX files
// ═══════════════════════════════════════════════

const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const MAMMOTH_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';


async function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Failed to load: ${src}`));
    document.head.appendChild(s);
  });
}

async function ensurePdfJs() {
  if (pdfJsLoaded) return;
  await loadScript(PDFJS_CDN);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  pdfJsLoaded = true;
}

async function ensureMammoth() {
  if (mammothLoaded) return;
  await loadScript(MAMMOTH_CDN);
  mammothLoaded = true;
}

// ── Parse PDF ─────────────────────────────────

async function parsePDF(file) {
  await ensurePdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map(item => item.str).join(' ');
    pages.push(text);
  }

  return pages.join('\n\n').replace(/\s+/g, ' ').trim();
}

// ── Parse DOCX ────────────────────────────────

async function parseDOCX(file) {
  await ensureMammoth();
  const arrayBuffer = await file.arrayBuffer();
  const result = await window.mammoth.extractRawText({ arrayBuffer });
  return result.value.replace(/\s+/g, ' ').trim();
}

// ── Main entry point ──────────────────────────

async function parseCV(file) {
  const ext = file.name.split('.').pop().toLowerCase();

  let rawText = '';
  if (ext === 'pdf') {
    rawText = await parsePDF(file);
  } else if (['doc', 'docx'].includes(ext)) {
    rawText = await parseDOCX(file);
  } else {
    throw new Error('Unsupported file type. Please upload a PDF or Word document (.doc/.docx).');
  }

  if (!rawText || rawText.length < 50) {
    throw new Error('Could not extract text from this file. It may be a scanned image PDF.');
  }

  return {
    raw_text: rawText,
    filename: file.name,
    file_size: file.size,
    word_count: rawText.split(/\s+/).length,
  };
}

// ── Extract structured sections from CV text ──

function extractCVSections(text) {
  const sections = {
    contact: '',
    summary: '',
    experience: '',
    education: '',
    skills: '',
    other: '',
  };

  const t = text.toLowerCase();

  const markers = {
    summary: ['summary', 'profile', 'objective', 'about me', 'professional profile'],
    experience: ['experience', 'employment', 'work history', 'career history', 'positions held'],
    education: ['education', 'qualifications', 'academic', 'studies', 'tertiary'],
    skills: ['skills', 'competencies', 'technologies', 'tools', 'expertise', 'technical skills'],
  };

  // Find approximate section positions
  const positions = {};
  for (const [section, keywords] of Object.entries(markers)) {
    for (const kw of keywords) {
      const idx = t.indexOf(kw);
      if (idx !== -1) {
        if (!positions[section] || idx < positions[section]) {
          positions[section] = idx;
        }
        break;
      }
    }
  }

  // Sort sections by position
  const sorted = Object.entries(positions).sort((a, b) => a[1] - b[1]);

  // Extract text between sections
  for (let i = 0; i < sorted.length; i++) {
    const [name, start] = sorted[i];
    const end = sorted[i + 1] ? sorted[i + 1][1] : text.length;
    sections[name] = text.slice(start, end).trim();
  }

  return sections;
}

// ── Infer experience level from CV text ───────

function inferExperienceLevel(text) {
  const t = text.toLowerCase();

  // Count years mentioned
  const yearMatches = t.match(/\b(19|20)\d{2}\b/g) || [];
  const years = yearMatches.map(Number).filter(y => y >= 1990 && y <= new Date().getFullYear());

  let totalYears = 0;
  if (years.length >= 2) {
    totalYears = Math.max(...years) - Math.min(...years);
  }

  // Keywords
  const seniorKw = ['senior', 'lead', 'principal', 'head of', 'director', 'manager', 'vp', 'chief', 'executive'];
  const juniorKw = ['junior', 'graduate', 'intern', 'entry level', 'trainee', 'assistant', 'cadet'];

  const isSenior = seniorKw.some(k => t.includes(k));
  const isJunior = juniorKw.some(k => t.includes(k));

  if (isSenior || totalYears >= 8) return 'senior';
  if (isJunior || totalYears <= 2) return 'junior';
  return 'mid';
}

// ── Extract name from CV text ─────────────────

function extractName(text) {
  // First non-empty line is usually the name
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 5)) {
    // Name: typically 2-4 words, no special chars, not all caps header
    if (/^[A-Z][a-zA-Z'-]+ [A-Z][a-zA-Z'-]+/.test(line) && line.length < 60) {
      return line;
    }
  }
  return '';
}

// ── Extract email from CV text ────────────────

function extractEmail(text) {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0] : '';
}

// ── Extract phone from CV text ────────────────

function extractPhone(text) {
  const match = text.match(/(\+27|0)[0-9\s\-()]{9,14}/);
  return match ? match[0].trim() : '';
}

// ── Extract location from CV text ─────────────

function extractLocation(text) {
  const saProvinces = [
    'Gauteng', 'Western Cape', 'KwaZulu-Natal', 'Eastern Cape', 'Limpopo',
    'Mpumalanga', 'North West', 'Free State', 'Northern Cape',
    'Johannesburg', 'Cape Town', 'Durban', 'Pretoria', 'Port Elizabeth', 'Gqeberha',
    'Sandton', 'Centurion', 'Midrand', 'Randburg', 'Boksburg', 'Germiston',
    'Soweto', 'Polokwane', 'Bloemfontein', 'East London', 'Pietermaritzburg',
  ];
  const t = text;
  for (const loc of saProvinces) {
    if (t.toLowerCase().includes(loc.toLowerCase())) return loc;
  }
  return '';
}

// ── Format file size ──────────────────────────

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// === OPENAI ===
// ═══════════════════════════════════════════════
// CAREERMATCH — OPENAI SERVICE
// CV improvement + job matching suggestions
// Key stored in localStorage (user-supplied)
// ═══════════════════════════════════════════════



const API_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = 'gpt-4o-mini'; // cost-effective, fast

async function callOpenAI(messages, opts = {}) {
  const key = getOpenAIKey();
  if (!key) throw new Error('No OpenAI API key configured. Add your key in Settings.');

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: opts.max_tokens || 1200,
      temperature: opts.temperature || 0.7,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Invalid OpenAI API key. Please check your key in Settings.');
    if (res.status === 429) throw new Error('OpenAI rate limit reached. Please wait a moment and try again.');
    throw new Error(err.error?.message || `OpenAI error: ${res.status}`);
  }

  const data = await res.json();
  return data.choices[0].message.content.trim();
}

// ── CV Improvement suggestions ────────────────

async function getCVImprovements({ cvText, jobTitle, missingSkills, matchScore }) {
  const messages = [
    {
      role: 'system',
      content: `You are an expert South African career coach and CV specialist. 
Provide specific, actionable CV improvement advice tailored to the South African job market.
Always be encouraging but honest. Format your response as JSON only.`,
    },
    {
      role: 'user',
      content: `Analyse this CV text and provide improvement suggestions.

Job Target: ${jobTitle || 'General'}
Current Match Score: ${matchScore}%
Missing Skills: ${missingSkills?.join(', ') || 'None identified'}

CV Text (first 2000 chars):
${cvText?.slice(0, 2000) || 'No CV uploaded yet'}

Return ONLY valid JSON in this exact format:
{
  "overall_assessment": "2-3 sentence overall assessment",
  "quick_wins": [
    { "title": "Short action title", "detail": "Specific actionable advice", "impact": "high|medium|low" }
  ],
  "missing_skills_advice": [
    { "skill": "Skill name", "how_to_get": "How to acquire this skill", "resource": "Suggested resource or course" }
  ],
  "bullet_examples": [
    { "weak": "Weak example bullet", "strong": "Improved STAR-format bullet" }
  ],
  "summary_suggestion": "Suggested professional summary paragraph"
}`,
    },
  ];

  const raw = await callOpenAI(messages, { max_tokens: 1500, temperature: 0.6 });

  try {
    const clean = raw.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    // Fallback if JSON parse fails
    return {
      overall_assessment: raw,
      quick_wins: [],
      missing_skills_advice: [],
      bullet_examples: [],
      summary_suggestion: '',
    };
  }
}

// ── Job description analysis ──────────────────

async function analyseJobDescription(description) {
  const messages = [
    {
      role: 'system',
      content: 'You are a job description analyst. Extract structured data. Return only valid JSON.',
    },
    {
      role: 'user',
      content: `Extract key information from this job description. Return ONLY valid JSON:

${description.slice(0, 3000)}

Format:
{
  "key_requirements": ["list of must-have requirements"],
  "nice_to_haves": ["optional skills"],
  "culture_hints": ["company culture signals"],
  "red_flags": ["any concerning elements"],
  "interview_tips": ["likely interview topics based on the role"]
}`,
    },
  ];

  const raw = await callOpenAI(messages, { max_tokens: 800, temperature: 0.4 });

  try {
    const clean = raw.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    return { key_requirements: [], nice_to_haves: [], culture_hints: [], red_flags: [], interview_tips: [] };
  }
}

// ── Cover letter draft ────────────────────────

async function draftCoverLetter({ cvText, jobTitle, company, userLocation }) {
  const messages = [
    {
      role: 'system',
      content: 'You are a professional cover letter writer for the South African job market. Write concise, impactful cover letters.',
    },
    {
      role: 'user',
      content: `Write a professional cover letter for this application.

Position: ${jobTitle}
Company: ${company}
Applicant location: ${userLocation || 'South Africa'}

CV summary (first 1500 chars):
${cvText?.slice(0, 1500) || ''}

Write a 3-paragraph cover letter. Be professional, specific, and genuine. Avoid clichés.`,
    },
  ];

  return callOpenAI(messages, { max_tokens: 600, temperature: 0.75 });
}

// ── Profile headline generator ────────────────

async function generateHeadline(cvText) {
  const messages = [
    {
      role: 'system',
      content: 'Generate a professional LinkedIn-style headline. Return only the headline text, nothing else.',
    },
    {
      role: 'user',
      content: `Based on this CV, write a compelling professional headline (max 120 characters):

${cvText?.slice(0, 1500) || ''}

Return ONLY the headline text.`,
    },
  ];

  return callOpenAI(messages, { max_tokens: 60, temperature: 0.8 });
}

// ── Check if key is valid ─────────────────────

async function validateOpenAIKey(key) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: 'Hi' }],
        max_tokens: 5,
      }),
    });

    if (res.status === 401) return { valid: false, error: 'Invalid API key.' };
    if (res.status === 429) return { valid: true, error: 'Rate limited, but key is valid.' };
    if (res.ok) return { valid: true, error: null };
    return { valid: false, error: `Error ${res.status}` };
  } catch {
    return { valid: false, error: 'Network error. Check your connection.' };
  }
}

// === SHELL ===
// ═══════════════════════════════════════════════
// CAREERMATCH — APP SHELL
// Injects sidebar + topbar into every app page
// ═══════════════════════════════════════════════




function renderShell({ title, activePage }) {
  title = title || 'CareerMatch';
  activePage = activePage || '';
  var user = requireAuth();
  if (!user) return null;

  var profile = getProfile(user.id) || {};
  var cv = getCV(user.id);
  var initials = user.name.split(' ').map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
  var matches = getMatches(user.id);
  var newCount = matches.filter(function (m) {
    return Date.now() - new Date(m.computed_at).getTime() < 86400000 * 2;
  }).length;

  var cvUploaded = !!cv;

  document.body.innerHTML =
    '<div class="app-shell">' +
    '<aside class="sidebar" id="sidebar">' +
    '<a href="index.html" class="sidebar-logo">' +
    '<div class="sidebar-logo-mark">' +
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round">' +
    '<path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' +
    '</div>' +
    '<span class="sidebar-logo-text">Career<span>Match</span></span>' +
    '</a>' +
    '<nav class="sidebar-nav">' +
    '<span class="sidebar-section-label">Menu</span>' +
    _navItem('index.html', 'Dashboard', homeIcon(), activePage, '') +
    _navItem('jobs.html', 'Jobs', briefcaseIcon(), activePage, newCount > 0 ? newCount : 0) +
    _navItem('profile.html', 'My Profile', userIcon(), activePage, '') +
    _navItem('settings.html', 'Settings', settingsIcon(), activePage, '') +
    (!cvUploaded ?
      '<div style="margin-top:var(--s5);padding:0 var(--s2)">' +
      '<a href="profile.html#cv" class="btn btn-primary btn-full btn-sm">' +
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>' +
      'Upload CV' +
      '</a>' +
      '</div>' : '') +
    '</nav>' +
    '<div class="sidebar-footer">' +
    '<div class="sidebar-user" id="sidebar-user-btn">' +
    '<div class="avatar avatar-sm">' + initials + '</div>' +
    '<div class="sidebar-user-info">' +
    '<div class="sidebar-user-name truncate">' + user.name + '</div>' +
    '<div class="sidebar-user-email truncate">' + user.email + '</div>' +
    '</div>' +
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="color:var(--text-muted);flex-shrink:0"><polyline points="6 9 12 15 18 9"/></svg>' +
    '</div>' +
    '</div>' +
    '</aside>' +

    '<div class="sidebar-overlay" id="sidebar-overlay"></div>' +

    '<div class="main-content">' +
    '<header class="topbar">' +
    '<div style="display:flex;align-items:center;gap:var(--s3)">' +
    '<button class="topbar-menu-btn" id="menu-btn" aria-label="Menu">' +
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>' +
    '</button>' +
    '<span class="topbar-title">' + title + '</span>' +
    '</div>' +
    '<div class="topbar-right">' +
    (activePage !== 'jobs.html' ?
      '<a href="jobs.html" class="btn btn-secondary btn-sm">' +
      briefcaseIcon(14) +
      ' Jobs' +
      (newCount > 0 ? '<span class="nav-badge">' + newCount + '</span>' : '') +
      '</a>' : '') +
    '<div class="avatar avatar-sm" style="cursor:pointer" title="' + user.name + '">' + initials + '</div>' +
    '</div>' +
    '</header>' +
    '<div class="page-content" id="page-root"></div>' +
    '</div>' +

    '<nav class="bottom-tabs">' +
    '<div class="bottom-tabs-inner">' +
    _bottomTab('index.html', 'Dashboard', homeIcon(), activePage, false) +
    _bottomTab('jobs.html', 'Jobs', briefcaseIcon(), activePage, newCount > 0) +
    _bottomTab('profile.html', 'Profile', userIcon(), activePage, false) +
    _bottomTab('settings.html', 'Settings', settingsIcon(), activePage, false) +
    '</div>' +
    '</nav>' +
    '</div>';

  // Events
  var menuBtn = document.getElementById('menu-btn');
  var sidebar = document.getElementById('sidebar');
  var overlay = document.getElementById('sidebar-overlay');
  if (menuBtn) menuBtn.onclick = function () {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('open');
  };
  if (overlay) overlay.onclick = function () {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
  };
  var userBtn = document.getElementById('sidebar-user-btn');
  if (userBtn) userBtn.onclick = function () {
    if (confirm('Sign out of ' + user.email + '?')) logout();
  };

  return { user: user, profile: profile, cv: cv };
}

function _navItem(href, label, icon, activePage, badge) {
  var isActive = activePage === href || activePage.replace('index.html', '') === href.replace('index.html', '');
  return '<a href="' + href + '" class="nav-item' + (isActive ? ' active' : '') + '">' +
    icon + label +
    (badge ? '<span class="nav-badge">' + badge + '</span>' : '') +
    '</a>';
}

function _bottomTab(href, label, icon, activePage, hasDot) {
  var isActive = activePage === href;
  return '<a href="' + href + '" class="bottom-tab' + (isActive ? ' active' : '') + '">' +
    '<span style="position:relative">' + icon + (hasDot ? '<span class="bottom-tab-dot"></span>' : '') + '</span>' +
    label +
    '</a>';
}

// ── Icon helpers ──────────────────────────────

function homeIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
}
function briefcaseIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/><line x1="12" y1="12" x2="12" y2="12"/></svg>`;
}
function userIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
}
function settingsIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`;
}
function uploadIcon(s = 14) {
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
}

// ── HTML ESCAPING ────────────────────────────
// For safely rendering user-controlled text in HTML
function escapeHTML(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── URL UTILS ────────────────────────────────

function isJobSearchUrl(url) {
  if (!url) return true;
  try {
    var parsed = new URL(url, window.location.href);
    var path = parsed.pathname.toLowerCase();
    var host = parsed.hostname.toLowerCase();
    return path.includes('/jobs/search') ||
      parsed.search.includes('keywords=') ||
      parsed.search.includes('?q=') ||
      parsed.search.includes('search=') ||
      (host.includes('careerjunction') && parsed.pathname.endsWith('/'));
  } catch (_) {
    return true;
  }
}

function isSafeExternalUrl(url) {
  try {
    var parsed = new URL(url, window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}
