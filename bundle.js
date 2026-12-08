let taxonomyCache = null;
let pdfJsLoaded = false;
let mammothLoaded = false;

// ═══════════════════════════════════════════════
// CAREERMATCH — BUNDLE.JS
// All modules inlined. No server / ES imports needed.
// Works via file:// and any static host.
// ═══════════════════════════════════════════════

// === UTILITIES ===

// HTML-escape any text that came from a user, a CV, a job post or an AI reply.
function escapeHTML(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
const esc = escapeHTML;

// crypto.randomUUID only exists in secure contexts (https / localhost / file).
// Falls back so the app still works when served over plain http on a LAN.
function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0'));
  return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') +
    '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
}

function hexToRgba(hex, alpha) {
  hex = hex.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// === STORAGE ===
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
  JOBS_META: 'cm_jobs_meta',
  MATCHES: 'cm_matches_',
  SETTINGS: 'cm_settings_',
  OPENAI_KEY: 'cm_openai_key',
  ACTIVITY: 'cm_activity_',
};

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
    if (typeof showError === 'function') {
      showError('Could not save — browser storage is full or blocked. Remove old data in Settings.');
    }
    return false;
  }
}

function _del(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

// ── Users ────────────────────────────────────

function getUsers() { return _get(KEYS.USERS) || []; }
function getUserById(id) { return getUsers().find(u => u.id === id) || null; }
function getUserByEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  return getUsers().find(u => (u.email || '').toLowerCase() === e) || null;
}
function saveUser(user) {
  const users = getUsers();
  const idx = users.findIndex(u => u.id === user.id);
  if (idx >= 0) users[idx] = user; else users.push(user);
  return _set(KEYS.USERS, users);
}

// ── Session ──────────────────────────────────

function getSession() {
  const s = _get(KEYS.SESSION);
  if (!s) return null;
  if (new Date(s.expires_at) < new Date()) { clearSession(); return null; }
  return s;
}
function saveSession(session) { return _set(KEYS.SESSION, session); }
function clearSession() { _del(KEYS.SESSION); }
function getCurrentUser() {
  const session = getSession();
  if (!session) return null;
  return getUserById(session.user_id);
}

// ── Profile ──────────────────────────────────

function getProfile(userId) { return _get(KEYS.PROFILE + userId) || null; }

// Keys that start with "_" are derived at runtime (e.g. _quals) and never stored.
function saveProfile(userId, profile) {
  const clean = {};
  Object.keys(profile || {}).forEach(k => { if (k[0] !== '_') clean[k] = profile[k]; });
  return _set(KEYS.PROFILE + userId, { ...clean, updated_at: new Date().toISOString() });
}

// ── CV ───────────────────────────────────────

function getCV(userId) { return _get(KEYS.CV + userId) || null; }
function saveCV(userId, cvData) {
  return _set(KEYS.CV + userId, { ...cvData, uploaded_at: new Date().toISOString() });
}
// Change parts of the CV (e.g. remove a wrongly detected skill) without touching the upload date.
function updateCV(userId, patch) {
  const cv = getCV(userId);
  if (!cv) return null;
  const next = { ...cv, ...patch };
  _set(KEYS.CV + userId, next);
  return next;
}
function deleteCV(userId) { _del(KEYS.CV + userId); }

// ── Qualifications ───────────────────────────

function getQualifications(userId) { return _get(KEYS.QUALS + userId) || []; }
function saveQualification(userId, qual) {
  const quals = getQualifications(userId);
  const idx = quals.findIndex(q => q.id === qual.id);
  if (idx >= 0) quals[idx] = qual;
  else quals.push({ ...qual, id: qual.id || uuid() });
  return _set(KEYS.QUALS + userId, quals);
}
function deleteQualification(userId, qualId) {
  return _set(KEYS.QUALS + userId, getQualifications(userId).filter(q => q.id !== qualId));
}

// ── Jobs ─────────────────────────────────────

function getJobs() { return _get(KEYS.JOBS) || []; }
function saveJobs(jobs) { return _set(KEYS.JOBS, jobs); }
function getJobById(id) { return getJobs().find(j => j.id === id) || null; }
function upsertJob(job) {
  const jobs = getJobs();
  const idx = jobs.findIndex(j => j.id === job.id);
  if (idx >= 0) jobs[idx] = job; else jobs.unshift(job);
  return _set(KEYS.JOBS, jobs);
}
function deleteJob(id) { return saveJobs(getJobs().filter(j => j.id !== id)); }

function isSampleJob(job) { return !!(job && (job.is_sample || /^seed-/.test(job.id || ''))); }

// Loads the job list. Sample listings are refreshed every few days so their
// "posted" dates don't go stale; jobs the user added themselves are always kept.
const SEED_VERSION = 3;
function loadJobs() {
  let jobs = getJobs();
  const meta = _get(KEYS.JOBS_META) || {};
  const ageDays = meta.seeded_at ? (Date.now() - new Date(meta.seeded_at).getTime()) / 86400000 : Infinity;
  if (!jobs.length || meta.version !== SEED_VERSION || ageDays > 3) {
    const own = jobs.filter(j => !isSampleJob(j));
    jobs = own.concat(generateSeedJobs());
    saveJobs(jobs);
    _set(KEYS.JOBS_META, { version: SEED_VERSION, seeded_at: new Date().toISOString() });
  }
  return jobs;
}

// ── Matches ──────────────────────────────────

function getMatches(userId) { return _get(KEYS.MATCHES + userId) || []; }
function saveMatches(userId, matches) { return _set(KEYS.MATCHES + userId, matches); }
function getMatchForJob(userId, jobId) { return getMatches(userId).find(m => m.job_id === jobId) || null; }

// ── Settings ─────────────────────────────────

function getSettings(userId) {
  return Object.assign({ preferred_location: '', min_match_score: 0, job_alert_frequency: 'daily' },
    _get(KEYS.SETTINGS + userId) || {});
}
function saveSettings(userId, settings) { return _set(KEYS.SETTINGS + userId, settings); }

// ── OpenAI Key ───────────────────────────────

function getOpenAIKey() { return _get(KEYS.OPENAI_KEY) || ''; }
function saveOpenAIKey(key) { return _set(KEYS.OPENAI_KEY, key); }
function clearOpenAIKey() { _del(KEYS.OPENAI_KEY); }

// ── Activity log ─────────────────────────────

function getActivity(userId) { return _get(KEYS.ACTIVITY + userId) || []; }
function logActivity(userId, entry) {
  const log = getActivity(userId);
  log.unshift({ ...entry, id: uuid(), at: new Date().toISOString() });
  _set(KEYS.ACTIVITY + userId, log.slice(0, 50));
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
  if (!users.length) clearOpenAIKey(); // nobody left on this device → don't leave the key behind
}

// Everything we hold about one person, for the "Download my data" button.
function exportUserData(userId) {
  const user = getUserById(userId) || {};
  return {
    exported_at: new Date().toISOString(),
    account: { name: user.name, email: user.email, location: user.location, created_at: user.created_at },
    profile: getProfile(userId),
    qualifications: getQualifications(userId),
    cv: getCV(userId),
    settings: getSettings(userId),
    activity: getActivity(userId),
  };
}

// ── Shared profile helpers ────────────────────

// Combined, de-duplicated skill list from the profile and the CV.
function userSkillList(profile, cv) {
  const seen = new Set(), out = [];
  [].concat((profile && profile.skills) || [], (cv && cv.skills) || []).forEach(function (s) {
    const name = typeof s === 'string' ? s : s && s.skill;
    if (!name) return;
    const k = name.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(name); }
  });
  return out;
}

// True when we know enough about the person to produce a meaningful match score.
function hasMatchInputs(profile, cv) {
  return !!(cv || (profile && ((profile.skills && profile.skills.length) || profile.headline)));
}

// One definition of "profile completeness" used by the dashboard and the profile page.
function profileCompleteness(user, profile, cv, quals) {
  profile = profile || {};
  const items = [
    { label: 'Basic info', done: !!(user && user.name && user.email) },
    { label: 'Location set', done: !!(profile.location || (user && user.location)) },
    { label: 'CV uploaded', done: !!cv },
    { label: 'Skills added', done: userSkillList(profile, cv).length > 0 },
    { label: 'Headline added', done: !!profile.headline },
    { label: 'Qualification added', done: !!(quals && quals.length) },
  ];
  const pct = Math.round(items.filter(i => i.done).length / items.length * 100);
  return { items, pct };
}

// === (AUTH, UI, MATCHING, ETC. FOLLOW) ===

// === AUTH ===
// ═══════════════════════════════════════════════
// CAREERMATCH — AUTH
// localStorage-based auth stubbed for MySQL migration.
// NOTE: this is a client-side demo login. Anyone with access to this browser
// profile can read the stored data. Phase 2 moves auth to a server (JWT + bcrypt).
// ═══════════════════════════════════════════════

const SESSION_DURATION_DAYS = 7;
const PBKDF2_ITERATIONS = 150000;

// Small pure-JS SHA-256 — only used when Web Crypto is unavailable (plain http on a LAN).
function sha256Hex(str) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const bytes = new TextEncoder().encode(str);
  const l = bytes.length, withPad = new Uint8Array(((l + 9 + 63) >> 6) << 6);
  withPad.set(bytes); withPad[l] = 0x80;
  const dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 4, (l * 8) >>> 0); dv.setUint32(withPad.length - 8, Math.floor(l * 8 / 4294967296));
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64), rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < withPad.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) >>> 0);
  }
  return h.map(v => v.toString(16).padStart(8, '0')).join('');
}

function _hasSubtle() {
  return typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.importKey === 'function';
}

function _randomSaltHex() {
  const b = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

// Per-user random salt + PBKDF2 (or SHA-256 fallback). Returns {hash, salt, alg}.
async function hashPassword(password, saltHex, alg) {
  saltHex = saltHex || _randomSaltHex();
  alg = alg || (_hasSubtle() ? 'pbkdf2' : 'sha256');
  if (alg === 'pbkdf2') {
    if (!_hasSubtle()) throw new Error('This browser context cannot verify your password. Open the app over https or localhost.');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(saltHex), iterations: PBKDF2_ITERATIONS }, key, 256);
    return { hash: Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join(''), salt: saltHex, alg };
  }
  return { hash: sha256Hex(saltHex + ':' + password), salt: saltHex, alg: 'sha256' };
}

// Accounts created by the first version used an unsalted SHA-256 with a fixed suffix.
async function _legacyHash(password) {
  const str = password + 'cm_salt_2024';
  if (_hasSubtle() && crypto.subtle.digest) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256Hex(str);
}

async function verifyPassword(password, user) {
  if (user.password_salt) {
    const r = await hashPassword(password, user.password_salt, user.password_alg || 'pbkdf2');
    return r.hash === user.password_hash;
  }
  return (await _legacyHash(password)) === user.password_hash;
}

async function _setPassword(user, password) {
  const r = await hashPassword(password);
  user.password_hash = r.hash;
  user.password_salt = r.salt;
  user.password_alg = r.alg;
}

// ── Register ─────────────────────────────────

async function register({ name, email, password, location = '' }) {
  name = (name || '').trim();
  email = (email || '').trim();
  if (!name) throw new Error('Enter your full name.');
  if (!email) throw new Error('Enter your email address.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address, like you@example.com.');
  if (!password) throw new Error('Choose a password.');
  if (password.length < 8) throw new Error('Your password must be at least 8 characters.');
  if (getUserByEmail(email)) throw new Error('An account with this email already exists. Try signing in instead.');

  const user = {
    id: uuid(),
    name,
    email: email.toLowerCase(),
    location: (location || '').trim(),
    created_at: new Date().toISOString(),
  };
  await _setPassword(user, password);
  if (!saveUser(user)) throw new Error('Could not save your account because browser storage is unavailable.');
  await _createSession(user);
  return user;
}

// ── Login ─────────────────────────────────────

async function login({ email, password }) {
  if (!email || !email.trim()) throw new Error('Enter your email address.');
  if (!password) throw new Error('Enter your password.');

  const user = getUserByEmail(email);
  // Same message for both cases so the form doesn't reveal which emails are registered.
  if (!user || !(await verifyPassword(password, user))) {
    throw new Error('Email or password is incorrect.');
  }
  if (!user.password_salt) { await _setPassword(user, password); saveUser(user); } // upgrade old accounts
  await _createSession(user);
  return user;
}

function logout() {
  clearSession();
  window.location.href = 'login.html';
}

async function _createSession(user) {
  const expires = new Date();
  expires.setDate(expires.getDate() + SESSION_DURATION_DAYS);
  const session = {
    user_id: user.id,
    token: uuid(), // stub: replace with JWT on MySQL migration
    created_at: new Date().toISOString(),
    expires_at: expires.toISOString(),
  };
  saveSession(session);
  return session;
}

// ── Auth guard ────────────────────────────────

function requireAuth() {
  const user = getCurrentUser();
  if (!user) {
    clearSession(); // a session whose account no longer exists must not linger
    window.location.href = 'login.html';
    return null;
  }
  return user;
}

function redirectIfAuthed() {
  if (getCurrentUser()) window.location.href = 'index.html';
}

// ── Update user ───────────────────────────────

async function updatePassword(userId, currentPassword, newPassword) {
  const user = getUsers().find(u => u.id === userId);
  if (!user) throw new Error('Account not found.');
  if (!(await verifyPassword(currentPassword, user))) throw new Error('Your current password is incorrect.');
  if (!newPassword || newPassword.length < 8) throw new Error('Your new password must be at least 8 characters.');
  await _setPassword(user, newPassword);
  saveUser(user);
}

function updateUserMeta(userId, { name, email, location }) {
  const user = getUsers().find(u => u.id === userId);
  if (!user) throw new Error('Account not found.');
  if (email && email.trim().toLowerCase() !== user.email && getUserByEmail(email)) {
    throw new Error('That email is already in use.');
  }
  if (name && name.trim()) user.name = name.trim();
  if (email) user.email = email.trim().toLowerCase();
  if (location !== undefined) user.location = location.trim();
  saveUser(user);
  return user;
}

// ── Password strength ─────────────────────────

function passwordStrength(password) {
  if (!password) return 'weak';
  if (/^(password|12345678|123456789|qwertyui|letmein1|iloveyou)/i.test(password)) return 'weak';
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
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
  if (!toastContainer || !document.body.contains(toastContainer)) {
    toastContainer = document.createElement('div');
    toastContainer.className = 'toast-container';
    toastContainer.setAttribute('role', 'status');
    toastContainer.setAttribute('aria-live', 'polite');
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

// The message is plain text (set via textContent), so skill names, file names and
// error messages can never inject markup.
function toast(message, type = 'info', duration = 4000) {
  const container = getToastContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.innerHTML = ICONS[type] || ICONS.info;
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(icon);
  el.appendChild(text);
  container.appendChild(el);

  setTimeout(() => {
    el.classList.add('removing');
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 600); // safety net if animations are disabled
  }, duration);
}

const showSuccess = (msg, dur) => toast(msg, 'success', dur);
const showError = (msg, dur) => toast(msg, 'error', dur || 6000);
const showInfo = (msg, dur) => toast(msg, 'info', dur);
const showWarning = (msg, dur) => toast(msg, 'warning', dur);

// ── MODAL ─────────────────────────────────────
// `title` is plain text. `body` and `footer` are HTML — escape anything user-supplied.

function createModal({ id, title, body, footer = '', size = '' }) {
  const existing = document.getElementById(id);
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = id;

  backdrop.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="${id}-title">
      <div class="modal-header">
        <h3 class="modal-title" id="${id}-title">${esc(title)}</h3>
        <button class="modal-close" aria-label="Close" type="button">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
    </div>
  `;

  document.body.appendChild(backdrop);

  const onKey = function (e) { if (e.key === 'Escape') closeModal(id); };
  backdrop._onKey = onKey;
  document.addEventListener('keydown', onKey);

  backdrop.querySelector('.modal-close').addEventListener('click', () => closeModal(id));
  backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(id); });

  requestAnimationFrame(() => {
    backdrop.classList.add('open');
    const first = backdrop.querySelector('input, textarea, select, .modal-footer .btn-primary, .modal-footer .btn');
    if (first) first.focus({ preventScroll: true });
  });
  return backdrop;
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el._onKey) document.removeEventListener('keydown', el._onKey);
  el.classList.remove('open');
  setTimeout(() => el.remove(), 300);
}

// ── CONFIRM DIALOG ────────────────────────────
// Resolves true/false. Closing with Esc, the X or the backdrop counts as "cancel".

function confirmDialog(message, title = 'Are you sure?', confirmLabel = 'Confirm') {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (!done) { done = true; resolve(v); } };
    const modal = createModal({
      id: 'confirm-dialog',
      title,
      body: `<p style="color:var(--text-secondary)">${esc(message)}</p>`,
      footer: `
        <button class="btn btn-secondary" id="confirm-cancel" type="button">Cancel</button>
        <button class="btn btn-danger" id="confirm-ok" type="button">${esc(confirmLabel)}</button>
      `
    });
    modal.querySelector('#confirm-cancel').addEventListener('click', () => { closeModal('confirm-dialog'); finish(false); });
    modal.querySelector('#confirm-ok').addEventListener('click', () => { closeModal('confirm-dialog'); finish(true); });
    // Dismissed any other way → false
    const obs = new MutationObserver(() => { if (!document.body.contains(modal)) { obs.disconnect(); finish(false); } });
    obs.observe(document.body, { childList: true });
  });
}

// ── BUTTON LOADING STATE ──────────────────────

function setButtonLoading(btn, loading, loadingText = 'Loading…') {
  if (!btn) return;
  if (loading) {
    if (btn._originalText === undefined) btn._originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `
      <svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <path d="M21 12a9 9 0 11-6.219-8.56"/>
      </svg>
      ${esc(loadingText)}
    `;
  } else {
    btn.disabled = false;
    if (btn._originalText !== undefined) btn.innerHTML = btn._originalText;
    btn._originalText = undefined;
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
// icon / title / description / action are trusted HTML supplied by our own pages.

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
    <div class="score-badge ${cls}" title="Match score">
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
    <div class="score-ring ${cls}" style="width:${size}px;height:${size}px" role="img" aria-label="Match score ${score} percent">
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


// === SKILL EXTRACTOR / MATCHER ===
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
// Extracts skills from CV / job text using the taxonomy
// ═══════════════════════════════════════════════

// Words that are also everyday English or common names. They only count when the
// CV capitalises them the way a skill would be written ("Go", "Word", "Teams").
const CASE_SENSITIVE_SKILLS = new Set([
  'go', 'r', 'rust', 'swift', 'express', 'rails', 'word', 'teams', 'sage', 'ruby', 'scala',
  'oracle', 'english', 'tax', 'sales', 'planning', 'training', 'transport', 'research',
  'filing', 'administration', 'coordination', 'assessment', 'teaching', 'reporting',
  'compliance', 'treasury', 'maintenance', 'facebook', 'instagram', 'twitter/x', 'excel',
]);

// "Go" and "R" are far too short to match on their own; they need programming context.
const SPECIAL_SKILL_PATTERNS = {
  'go': /(?<![A-Za-z0-9])(?:Golang|Go(?=\s*[,;|\/)•·\n]|\s+(?:programming|language|developer|lang|microservices))|\(Go\))/,
  'r': /(?<![A-Za-z0-9&])R(?=\s*[,;|\/)•·\n]|\s+(?:programming|language|studio|shiny|markdown))|\(R\)/,
};
// Common English words that are also product names. They only count when they stand
// alone like an item in a list ("..., Word, Excel"), not inside a sentence.
['teams', 'word', 'express', 'sage', 'swift', 'rails', 'ruby', 'rust', 'scala'].forEach(function (w) {
  const name = w.charAt(0).toUpperCase() + w.slice(1);
  SPECIAL_SKILL_PATTERNS[w] = new RegExp('(?<![A-Za-z0-9])' + name + '(?=\\s*(?:[,;|/)•·:\\n]|$)|\\s+(?:programming|language|developer|framework|software|pastel|erp|\\d))');
});

// Extra ways people write skills on CVs → the taxonomy skill they mean.
const SKILL_ALIASES = {
  'nodejs': 'Node.js', 'node js': 'Node.js', 'reactjs': 'React', 'react.js': 'React',
  'vuejs': 'Vue', 'vue.js': 'Vue', 'angularjs': 'Angular', 'angular.js': 'Angular',
  'nextjs': 'Next.js', 'postgres': 'PostgreSQL', 'k8s': 'Kubernetes', 'mongo': 'MongoDB',
  'ms excel': 'Excel', 'microsoft excel': 'Excel', 'ms word': 'Word', 'microsoft word': 'Word',
  'ms powerpoint': 'PowerPoint', 'microsoft powerpoint': 'PowerPoint', 'ms office': 'Microsoft Office',
  'office 365': 'Microsoft Office', 'microsoft 365': 'Microsoft Office',
  'amazon web services': 'AWS', 'microsoft azure': 'Azure', 'gcp': 'Google Cloud',
  'google cloud platform': 'Google Cloud', 'github': 'Git', 'gitlab': 'Git',
  'powerbi': 'Power BI', 'power-bi': 'Power BI', 'natural language processing': 'NLP',
  'cicd': 'CI/CD', 'restful': 'REST API', 'rest apis': 'REST API', 'html5': 'HTML', 'css3': 'CSS',
  't-sql': 'SQL', 'pl/sql': 'SQL', 'mssql': 'SQL', 'chartered accountant': 'CA(SA)',
  'bachelor of commerce': 'BCom', 'b.com': 'BCom', 'bachelor of laws': 'LLB', 'll.b': 'LLB',
  'adwords': 'Google Ads', 'microsoft teams': 'Teams', 'ms teams': 'Teams', 'ga4': 'Google Analytics', 'supply chain': 'Supply Chain Management',
  'scrum master': 'Scrum', 'k-means': 'Machine Learning', 'sci-kit learn': 'Scikit-learn',
  'sklearn': 'Scikit-learn', 'react native': 'React', 'springboot': 'Spring Boot',
};

const _regexCache = {};
function _escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Returns a RegExp that tests text for one skill (or alias), word-boundary safe.
function skillRegex(skill) {
  const key = skill.toLowerCase();
  if (_regexCache[key]) return _regexCache[key];
  let re;
  if (SPECIAL_SKILL_PATTERNS[key]) re = SPECIAL_SKILL_PATTERNS[key];
  else {
    const flags = CASE_SENSITIVE_SKILLS.has(key) ? '' : 'i';
    re = new RegExp('(?<![A-Za-z0-9])' + _escapeRegex(skill).replace(/\s+/g, '\\s+') + '(?![A-Za-z0-9])', flags);
  }
  _regexCache[key] = re;
  return re;
}

function textHasSkill(text, skill) {
  if (!text || !skill) return false;
  return skillRegex(skill).test(text);
}

async function extractSkills(text) {
  const taxonomy = await loadTaxonomy();
  const found = [], seen = new Set();
  text = String(text || '');

  function add(skill, category) {
    const k = skill.toLowerCase();
    if (!seen.has(k)) { seen.add(k); found.push({ skill, category }); }
  }

  for (const { skill, category } of taxonomy) {
    if (textHasSkill(text, skill)) add(skill, category);
  }
  for (const [alias, skillName] of Object.entries(SKILL_ALIASES)) {
    const entry = taxonomy.find(t => t.skill === skillName);
    if (entry && !seen.has(skillName.toLowerCase()) && new RegExp('(?<![A-Za-z0-9])' + _escapeRegex(alias).replace(/\s+/g, '\\s+') + '(?![A-Za-z0-9])', 'i').test(text)) {
      add(entry.skill, entry.category);
    }
  }
  return found;
}

async function extractSkillNames(text) {
  return (await extractSkills(text)).map(s => s.skill);
}

function groupByCategory(skills) {
  const groups = {};
  for (const { skill, category } of skills) {
    if (!groups[category]) groups[category] = [];
    groups[category].push(skill);
  }
  return groups;
}

// ── SKILL SYNONYMS (used when comparing a job's required skills to yours) ──
const SKILL_SYNONYMS = {
  'javascript': ['js', 'javascript', 'ecmascript', 'es6', 'es2015', 'vanilla js'],
  'typescript': ['ts', 'typescript'],
  'python': ['python', 'python3', 'python2'],
  'react': ['react', 'reactjs', 'react.js'],
  'vue': ['vue', 'vuejs', 'vue.js'],
  'angular': ['angular', 'angularjs', 'angular.js'],
  'node.js': ['node', 'nodejs', 'node.js'],
  'next.js': ['next', 'nextjs', 'next.js'],
  'postgresql': ['postgres', 'postgresql'],
  'mongodb': ['mongo', 'mongodb'],
  'kubernetes': ['k8s', 'kubernetes'],
  'microsoft office': ['ms office', 'microsoft office', 'office 365', 'microsoft 365'],
  'excel': ['excel', 'ms excel', 'microsoft excel', 'spreadsheets'],
  'word': ['word', 'ms word', 'microsoft word'],
  'powerpoint': ['powerpoint', 'ms powerpoint', 'microsoft powerpoint'],
  'sql': ['sql', 't-sql', 'pl/sql', 'mssql'],
  'machine learning': ['machine learning', 'artificial intelligence'],
  'deep learning': ['deep learning', 'neural networks'],
  'aws': ['aws', 'amazon web services', 'amazon aws'],
  'azure': ['azure', 'microsoft azure'],
  'google cloud': ['google cloud', 'gcp', 'google cloud platform'],
  'docker': ['docker', 'containerization'],
  'ci/cd': ['ci/cd', 'cicd', 'devops pipeline'],
  'rest api': ['rest', 'rest api', 'restful', 'rest apis'],
  'graphql': ['graphql', 'gql'],
  'css': ['css', 'css3'],
  'html': ['html', 'html5'],
  'git': ['git', 'github', 'gitlab', 'version control', 'source control'],
  'linux': ['linux', 'unix'],
  'agile': ['agile', 'scrum', 'kanban'],
  'project management': ['project management', 'pmp', 'prince2'],
  'ca(sa)': ['ca(sa)', 'chartered accountant'],
  'bcom': ['bcom', 'b.com', 'bachelor of commerce'],
  'llb': ['llb', 'll.b', 'bachelor of laws'],
  'sace': ['sace', 'south african council for educators'],
  'google analytics': ['google analytics', 'ga4'],
  'sap': ['sap', 'sap erp', 'sap hana'],
  'power bi': ['power bi', 'powerbi', 'microsoft power bi'],
  'communication': ['communication', 'communication skills', 'verbal communication', 'written communication'],
  'leadership': ['leadership', 'people management', 'team leadership', 'managing teams'],
  'analytical skills': ['analytical skills', 'analytical', 'analysis'],
  'research': ['research', 'research skills', 'academic research'],
  'teamwork': ['teamwork', 'team player', 'collaboration'],
};

const _synonymLookup = {};
for (const [canonical, synonyms] of Object.entries(SKILL_SYNONYMS)) {
  for (const syn of synonyms) _synonymLookup[syn.toLowerCase()] = canonical;
}

function normalizeSkill(skill) {
  const lower = String(skill || '').toLowerCase().trim();
  return _synonymLookup[lower] || lower;
}

// ── SKILL RARITY ──────────────────────────────
// A skill that few jobs ask for is a stronger signal than one that every job lists.
const _freqCache = { sig: '', freq: {} };
function getSkillFrequency(jobs) {
  const sig = jobs.length + ':' + jobs.map(j => j.id).join('|');
  if (_freqCache.sig === sig) return _freqCache.freq;
  const freq = {};
  jobs.forEach(function (job) {
    const seen = new Set();
    (job.skills_required || []).forEach(function (s) {
      const n = normalizeSkill(s);
      if (!seen.has(n)) { seen.add(n); freq[n] = (freq[n] || 0) + 1; }
    });
  });
  _freqCache.sig = sig; _freqCache.freq = freq;
  return freq;
}

function getSkillWeight(skill, freqTable, totalJobs) {
  if (!totalJobs || totalJobs < 8) return 1; // too little data to say what's "rare"
  const pct = (freqTable[normalizeSkill(skill)] || 1) / totalJobs;
  if (pct < 0.1) return 1.6;
  if (pct < 0.25) return 1.25;
  if (pct < 0.5) return 1.0;
  return 0.8;
}

// A required skill counts as matched if it is on your profile (synonyms allowed)
// OR it is clearly written in your CV text — so a skill like "Teamwork" that isn't
// in the taxonomy is still found.
function skillOverlap(userSkills, requiredSkills, freqTable, totalJobs, cvText) {
  const userNorm = new Set(userSkills.map(normalizeSkill));
  const matched = [], missing = [];
  let matchedW = 0, totalW = 0;
  requiredSkills.forEach(function (s) {
    const w = getSkillWeight(s, freqTable || {}, totalJobs);
    totalW += w;
    if (userNorm.has(normalizeSkill(s)) || (cvText && textHasSkill(cvText, s))) {
      matched.push(s); matchedW += w;
    } else missing.push(s);
  });
  return { matched, missing, matchedWeightSum: matchedW, totalWeightSum: totalW };
}

// ── COMPONENT SCORERS ─────────────────────────
// Weights add up to exactly 100.
const SCORE_MAX = { skills: 45, title: 20, experience: 10, years: 10, education: 10, location: 5 };

function scoreSkillMatch(overlap, hasRequired) {
  if (!hasRequired || !overlap.totalWeightSum) return Math.round(SCORE_MAX.skills * 0.5); // job lists no skills → neutral
  return Math.round((overlap.matchedWeightSum / overlap.totalWeightSum) * SCORE_MAX.skills);
}

// Education ----------------------------------------------------------------
const EDUCATION_KEYWORDS = {
  technology: ['computer science', 'software', 'information technology', 'information systems', 'engineering', 'bsc', 'beng', 'btech', 'informatics', 'mathematics'],
  finance: ['accounting', 'finance', 'economics', 'bcom', 'ca(sa)', 'cima', 'acca', 'cfa', 'commerce', 'actuarial'],
  healthcare: ['medicine', 'nursing', 'pharmacy', 'physiotherapy', 'health', 'mbchb', 'bpharm', 'bns', 'radiography'],
  legal: ['law', 'llb', 'legal', 'jurisprudence'],
  education: ['education', 'teaching', 'pedagogy', 'bed', 'pgce'],
  marketing: ['marketing', 'communications', 'media', 'journalism', 'bachelor of arts', 'business management'],
  engineering: ['engineering', 'mechanical', 'electrical', 'civil', 'chemical', 'beng', 'bsc eng', 'industrial'],
  hr: ['human resources', 'industrial psychology', 'psychology', 'organisational', 'labour relations'],
  operations: ['supply chain', 'logistics', 'operations', 'industrial engineering', 'business management'],
};
const JOB_CATEGORY_KEYWORDS = {
  technology: ['developer', 'programmer', 'software', 'devops', 'data', 'cloud', 'it', 'tech', 'ux', 'ui', 'cyber'],
  finance: ['accountant', 'finance', 'financial', 'auditor', 'analyst', 'banker', 'trader', 'tax', 'bookkeeper'],
  healthcare: ['nurse', 'doctor', 'pharmacist', 'therapist', 'clinical', 'medical', 'health', 'radiographer'],
  legal: ['lawyer', 'attorney', 'legal', 'advocate', 'counsel', 'paralegal'],
  education: ['teacher', 'lecturer', 'educator', 'tutor', 'professor'],
  marketing: ['marketing', 'brand', 'digital', 'content', 'seo', 'social media', 'sales'],
  engineering: ['civil', 'mechanical', 'electrical', 'structural', 'chemical', 'engineer'],
  hr: ['human resources', 'recruiter', 'talent', 'people', 'hr'],
  operations: ['supply chain', 'logistics', 'operations', 'procurement', 'warehouse'],
};
const DEGREE_RE = /\b(bsc|ba|bcom|b\.com|btech|beng|bed|bpharm|llb|mbchb|honours|hons|masters|msc|mba|phd|diploma|degree|certificate|pgce|nqf)\b/i;

function _hasWord(text, kw) {
  return new RegExp('(?<![a-z0-9])' + _escapeRegex(kw) + '(?![a-z0-9])', 'i').test(text);
}

function qualificationsFromCVText(cvText) {
  if (!cvText) return [];
  const out = [];
  const re = /\b(bsc|ba|bcom|b\.com|btech|beng|bed|bpharm|llb|mbchb|honours|msc|mba|phd|pgce|national diploma|diploma|bachelor|master)\b[^,.;\n]{0,50}/gi;
  let m;
  while ((m = re.exec(cvText)) && out.length < 6) out.push({ title: m[0], institution: '' });
  return out;
}

function scoreEducationRelevance(quals, jobTitle, cvText) {
  let list = quals && quals.length ? quals : qualificationsFromCVText(cvText);
  if (!list.length) return 0;
  let category = null;
  for (const [cat, kws] of Object.entries(JOB_CATEGORY_KEYWORDS)) {
    if (kws.some(k => _hasWord(jobTitle, k))) { category = cat; break; }
  }
  const relevant = category ? EDUCATION_KEYWORDS[category] : [];
  let score = 0, gotRelevant = false, gotDegree = false;
  list.forEach(function (q) {
    const text = ((q.title || '') + ' ' + (q.institution || '')).toLowerCase();
    if (!gotRelevant && relevant.some(k => _hasWord(text, k))) { gotRelevant = true; score += 7; }
    if (!gotDegree && DEGREE_RE.test(text)) { gotDegree = true; score += 3; }
  });
  return Math.min(SCORE_MAX.education, score);
}

// Years of experience ------------------------------------------------------
function requiredYears(job) {
  const m = (job.description || '').match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/i);
  if (m && parseInt(m[1], 10) <= 25) return parseInt(m[1], 10);
  const byLevel = { junior: 1, mid: 3, senior: 6 };
  if (byLevel[job.experience_level]) return byLevel[job.experience_level];
  const t = (job.title || '').toLowerCase();
  if (/\b(junior|graduate|entry|trainee|intern)\b/.test(t)) return 1;
  if (/\b(senior|lead|principal|head|director)\b/.test(t)) return 6;
  return 3;
}

function scoreExperienceYears(userYears, job) {
  if (userYears === undefined || userYears === null || userYears === '') return Math.round(SCORE_MAX.years * 0.5);
  const diff = (parseInt(userYears, 10) || 0) - requiredYears(job);
  if (diff >= 0 && diff <= 3) return 10; // right on target
  if (diff > 3) return 7;                // more experienced than needed
  if (diff === -1) return 7;             // very close
  if (diff >= -3) return 4;              // a bit short
  return 1;                              // well short
}

// Experience level ---------------------------------------------------------
const LEVEL_RANK = { junior: 1, mid: 2, senior: 3 };

function levelFromYears(y) {
  if (y === undefined || y === null || y === '') return null;
  y = parseInt(y, 10) || 0;
  return y < 2 ? 'junior' : y < 6 ? 'mid' : 'senior';
}

function scoreExperienceMatch(userLevel, jobLevel) {
  if (!jobLevel || jobLevel === 'any') return SCORE_MAX.experience;
  if (!userLevel) return Math.round(SCORE_MAX.experience * 0.5);
  const diff = Math.abs((LEVEL_RANK[userLevel] || 2) - (LEVEL_RANK[jobLevel] || 2));
  return diff === 0 ? 10 : diff === 1 ? 6 : 2;
}

// Title ----------------------------------------------------------------------
const TITLE_NOISE = new Set(['senior', 'junior', 'lead', 'principal', 'graduate', 'trainee', 'intern', 'head', 'the', 'of', 'and', 'for', 'in', 'at', 'to', 'a', 'an', 'years', 'year', 'experience', 'remote']);

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    prev = cur;
  }
  return prev[n];
}

function _titleTokens(s) {
  return String(s || '').toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .map(w => w.replace(/s$/, ''))               // developers → developer
    .filter(w => w.length > 1 && !TITLE_NOISE.has(w) && !/^\d+$/.test(w));
}

function titleSimilarity(a, b) {
  const ta = _titleTokens(a), tb = _titleTokens(b);
  if (!ta.length || !tb.length) return 0;
  const sa = new Set(ta);
  // How much of the JOB's title is covered by yours (a longer personal headline shouldn't be penalised)
  const covered = tb.filter(w => sa.has(w)).length / tb.length;
  const ja = ta.join(' '), jb = tb.join(' ');
  const edit = 1 - levenshtein(ja, jb) / Math.max(ja.length, jb.length);
  return Math.max(covered, edit * 0.6);
}

// Your headline can read "Senior Software Developer · 8 years"; use just the role part.
function cleanTitle(t) {
  return String(t || '').split(/[·|•–—@]|\s-\s|,/)[0].trim();
}

function scoreTitleMatch(userTitles, jobTitle) {
  if (!userTitles || !userTitles.length) return Math.round(SCORE_MAX.title * 0.3); // nothing to compare → small neutral
  const best = Math.max.apply(null, userTitles.map(t => titleSimilarity(cleanTitle(t), jobTitle)));
  return Math.round(Math.min(1, best) * SCORE_MAX.title);
}

// Location -------------------------------------------------------------------
const PROVINCES = ['gauteng', 'western cape', 'kwazulu-natal', 'eastern cape', 'limpopo', 'mpumalanga', 'north west', 'free state', 'northern cape'];
const CITY_PROVINCE = {
  johannesburg: 'gauteng', sandton: 'gauteng', pretoria: 'gauteng', centurion: 'gauteng', midrand: 'gauteng',
  randburg: 'gauteng', boksburg: 'gauteng', germiston: 'gauteng', soweto: 'gauteng', ekurhuleni: 'gauteng',
  benoni: 'gauteng', roodepoort: 'gauteng', 'cape town': 'western cape', stellenbosch: 'western cape',
  paarl: 'western cape', george: 'western cape', durban: 'kwazulu-natal', pietermaritzburg: 'kwazulu-natal',
  umhlanga: 'kwazulu-natal', 'port elizabeth': 'eastern cape', gqeberha: 'eastern cape', 'east london': 'eastern cape',
  polokwane: 'limpopo', nelspruit: 'mpumalanga', mbombela: 'mpumalanga', witbank: 'mpumalanga',
  bloemfontein: 'free state', rustenburg: 'north west', kimberley: 'northern cape',
};

function provinceOf(loc) {
  const l = String(loc || '').toLowerCase();
  for (const p of PROVINCES) if (l.includes(p)) return p;
  for (const [city, p] of Object.entries(CITY_PROVINCE)) if (_hasWord(l, city)) return p;
  return '';
}

function scoreLocationMatch(userLocation, job) {
  if (job.remote || /\bremote\b/i.test(job.location || '')) return SCORE_MAX.location;
  if (!userLocation || !job.location) return 0;
  const ul = userLocation.toLowerCase(), jl = job.location.toLowerCase();
  const uCity = ul.split(',')[0].trim(), jCity = jl.split(',')[0].trim();
  if (ul === jl || (uCity && uCity === jCity)) return 5;
  const up = provinceOf(ul), jp = provinceOf(jl);
  return up && up === jp ? 3 : 0;
}

// ── MAIN MATCH FUNCTION ──────────────────────

function matchJobToProfile(job, profile, cv, allJobs) {
  profile = profile || {};
  const jobsForRarity = allJobs && allJobs.length ? allJobs : getJobs();
  const freq = getSkillFrequency(jobsForRarity);
  const totalJobs = jobsForRarity.length;

  const userSkills = userSkillList(profile, cv);
  const cvText = cv && cv.raw_text ? cv.raw_text : '';
  const quals = profile._quals || profile.qualifications || [];
  const userYears = (profile.experience_years !== undefined && profile.experience_years !== null && profile.experience_years !== '')
    ? profile.experience_years
    : (cv && cv.experience_years != null ? cv.experience_years : null);
  const userTitles = [profile.headline, cv && cv.detected_title].filter(Boolean);
  const userLevel = profile.experience_level || (cv && cv.experience_level) || levelFromYears(userYears) || null;
  const userLoc = profile._preferred_location || profile.location || '';

  const required = job.skills_required || [];
  const overlap = skillOverlap(userSkills, required, freq, totalJobs, cvText);

  const breakdown = {
    skills: scoreSkillMatch(overlap, required.length > 0),
    title: scoreTitleMatch(userTitles, job.title || ''),
    experience: scoreExperienceMatch(userLevel, job.experience_level),
    years: scoreExperienceYears(userYears, job),
    education: scoreEducationRelevance(quals, job.title || '', cvText),
    location: scoreLocationMatch(userLoc, job),
  };
  const total = Math.max(0, Math.min(100, Object.values(breakdown).reduce((a, b) => a + b, 0)));

  return {
    job_id: job.id,
    score: total,
    matched_skills: overlap.matched,
    missing_skills: overlap.missing,
    breakdown,
    computed_at: new Date().toISOString(),
  };
}

function matchAllJobs(jobs, profile, cv) {
  return jobs
    .map(job => ({ job, match: matchJobToProfile(job, profile, cv, jobs) }))
    .sort((a, b) => b.match.score - a.match.score);
}

function scoreLabel(score) {
  if (score >= 70) return { label: 'Strong match', cls: 'high' };
  if (score >= 40) return { label: 'Partial match', cls: 'mid' };
  return { label: 'Low match', cls: 'low' };
}

function breakdownRows(breakdown) {
  const rows = [
    { label: 'Skills match', value: breakdown.skills || 0, max: SCORE_MAX.skills, colour: 'blue' },
    { label: 'Job title fit', value: breakdown.title || 0, max: SCORE_MAX.title, colour: 'green' },
    { label: 'Experience level', value: breakdown.experience || 0, max: SCORE_MAX.experience, colour: 'amber' },
    { label: 'Years of experience', value: breakdown.years || 0, max: SCORE_MAX.years, colour: 'teal' },
    { label: 'Education fit', value: breakdown.education || 0, max: SCORE_MAX.education, colour: 'violet' },
    { label: 'Location', value: breakdown.location || 0, max: SCORE_MAX.location, colour: 'brand' },
  ];
  return rows.map(r => Object.assign({}, r, { pct: Math.min(100, Math.round((r.value / r.max) * 100)) }));
}

// ── Manual skill entry + suggestions ─────────

function parseSkillInput(input) {
  return String(input || '')
    .split(/[,;|\n]/)
    .map(s => s.trim())
    .filter(s => s.length > 1 && s.length < 80)
    .filter((s, i, arr) => arr.findIndex(x => x.toLowerCase() === s.toLowerCase()) === i);
}

// Suggest taxonomy skills that fit a job title, so people can add what they forgot.
async function suggestSkillsForTitle(title, exclude) {
  const taxonomy = await loadTaxonomy();
  const t = String(title || '').toLowerCase();
  const categoryMap = [
    ['developer', 'Technology'], ['engineer', 'Technology'], ['programmer', 'Technology'], ['devops', 'Technology'],
    ['data', 'Technology'], ['cloud', 'Technology'], ['software', 'Technology'], ['cyber', 'Technology'],
    ['accountant', 'Finance'], ['finance', 'Finance'], ['auditor', 'Finance'], ['analyst', 'Finance'], ['bookkeeper', 'Finance'],
    ['nurse', 'Healthcare'], ['doctor', 'Healthcare'], ['clinical', 'Healthcare'], ['pharmacist', 'Healthcare'], ['medical', 'Healthcare'],
    ['lawyer', 'Legal'], ['attorney', 'Legal'], ['legal', 'Legal'], ['paralegal', 'Legal'],
    ['teacher', 'Education'], ['lecturer', 'Education'], ['trainer', 'Education'],
    ['marketing', 'Marketing & Sales'], ['sales', 'Marketing & Sales'], ['brand', 'Marketing & Sales'],
    ['hr', 'Human Resources'], ['human resources', 'Human Resources'], ['recruiter', 'Human Resources'],
    ['logistics', 'Operations & Logistics'], ['supply', 'Operations & Logistics'], ['procurement', 'Operations & Logistics'],
    ['civil', 'Engineering'], ['mechanical', 'Engineering'], ['electrical', 'Engineering'],
  ];
  let target = 'General';
  for (const [kw, cat] of categoryMap) if (_hasWord(t, kw)) { target = cat; break; }
  const have = new Set((exclude || []).map(s => s.toLowerCase()));
  return taxonomy
    .filter(x => x.category === target)
    .map(x => x.skill)
    .filter(s => !have.has(s.toLowerCase()))
    .slice(0, 14);
}


// === JOB LINKS ===
// ═══════════════════════════════════════════════
// CAREERMATCH — JOB LINKS + SEED DATA
// Build search URLs, render job cards, generate sample jobs
// ═══════════════════════════════════════════════

function _slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

function buildLinkedInURL(ctx) {
  const q = [ctx.title, ctx.skills && ctx.skills[0]].filter(Boolean).join(' ');
  return 'https://www.linkedin.com/jobs/search/?keywords=' + encodeURIComponent(q) +
    '&location=' + encodeURIComponent(ctx.location || 'South Africa') + '&f_TPR=r2592000';
}

function buildIndeedURL(ctx) {
  const q = [ctx.title, ctx.skills && ctx.skills[0]].filter(Boolean).join(' ');
  return 'https://za.indeed.com/jobs?q=' + encodeURIComponent(q) +
    '&l=' + encodeURIComponent(ctx.location || 'South Africa') + '&fromage=30&sort=date';
}

// CareerJunction, PNet and JobMail change their own search URLs from time to time, so we
// search each site through Google (site:). That link keeps working whatever the site does.
function _siteSearch(domain, ctx) {
  const q = 'site:' + domain + ' ' + [ctx.title, ctx.location && ctx.location.split(',')[0]].filter(Boolean).join(' ');
  return 'https://www.google.com/search?q=' + encodeURIComponent(q);
}
function buildCareerJunctionURL(ctx) { return _siteSearch('careerjunction.co.za', ctx); }
function buildPNetURL(ctx) { return _siteSearch('pnet.co.za', ctx); }
function buildJobMailURL(ctx) { return _siteSearch('jobmail.co.za', ctx); }
function buildBizcommunityURL(ctx) { return 'https://www.bizcommunity.com/jobs/Search.aspx?s=' + encodeURIComponent(ctx.title); }

const SOURCE_META = {
  linkedin: { label: 'LinkedIn', color: '#0077B5', icon: 'linkedin' },
  indeed: { label: 'Indeed', color: '#003A9B', icon: 'indeed' },
  careerjunction: { label: 'CareerJunction', color: '#E55A00', icon: 'careerjunction' },
  pnet: { label: 'PNet', color: '#0D9488', icon: 'pnet' },
  jobmail: { label: 'JobMail', color: '#7C3AED', icon: 'jobmail' },
  manual: { label: 'Added by you', color: '#475569', icon: 'manual' },
};
// Chips use CSS variables, so keep plain maps for pages that still want them.
const SRC_COLORS = Object.fromEntries(Object.entries(SOURCE_META).map(([k, v]) => [k, v.color]));
const SRC_LABELS = Object.fromEntries(Object.entries(SOURCE_META).map(([k, v]) => [k, v.label]));

function getSourceLabel(source) { return (SOURCE_META[source] && SOURCE_META[source].label) || source || 'Unknown'; }

function buildApplyLinks(job, userLocation) {
  const links = [];
  const ctx = {
    title: job.title,
    location: userLocation || job.location || 'South Africa',
    skills: (job.skills_required || []).slice(0, 2),
  };

  if (job.source_url && isSafeExternalUrl(job.source_url)) {
    const meta = SOURCE_META[job.source] || { label: getSourceLabel(job.source), color: '#475569', icon: job.source };
    links.push({ platform: meta.label, icon: meta.icon, url: job.source_url, color: meta.color, isOriginal: true });
  }

  [
    { source: 'linkedin', platform: 'LinkedIn', url: buildLinkedInURL(ctx), color: '#0077B5' },
    { source: 'indeed', platform: 'Indeed', url: buildIndeedURL(ctx), color: '#003A9B' },
    { source: 'careerjunction', platform: 'CareerJunction', url: buildCareerJunctionURL(ctx), color: '#E55A00' },
    { source: 'pnet', platform: 'PNet', url: buildPNetURL(ctx), color: '#0D9488' },
  ].forEach(function (f) {
    if (f.source !== job.source) links.push({ platform: f.platform, icon: f.source, url: f.url, color: f.color, isOriginal: false });
  });
  return links;
}

// Real, live searches built from the person's own headline / skills / location.
// This is how they find genuine postings for the roles that fit their CV.
function buildLiveSearchLinks(profile, cv, user) {
  profile = profile || {};
  const skills = userSkillList(profile, cv);
  let title = cleanTitle(profile.headline) || cleanTitle(cv && cv.detected_title) || '';
  if (!title && skills.length) title = skills.slice(0, 2).join(' ');
  if (!title) return [];
  const location = profile._preferred_location || profile.location || (user && user.location) || 'South Africa';
  const ctx = { title, location, skills: [] };
  return [
    { platform: 'LinkedIn', source: 'linkedin', url: buildLinkedInURL(ctx), color: '#0077B5' },
    { platform: 'Indeed', source: 'indeed', url: buildIndeedURL(ctx), color: '#003A9B' },
    { platform: 'CareerJunction', source: 'careerjunction', url: buildCareerJunctionURL(ctx), color: '#E55A00' },
    { platform: 'PNet', source: 'pnet', url: buildPNetURL(ctx), color: '#0D9488' },
  ].map(l => Object.assign(l, { query: title, location }));
}

function isJobSearchUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(url, window.location.href);
    const path = parsed.pathname.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return path.includes('/jobs/search') || parsed.search.includes('keywords=') || parsed.search.includes('q=') ||
      parsed.search.includes('search=') || host.includes('google.') ||
      (host.includes('careerjunction') && parsed.pathname.endsWith('/'));
  } catch (_) { return true; }
}

function isSafeExternalUrl(url) {
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) { return false; }
}

function getExternalListingAction(url) {
  return isJobSearchUrl(url) ? 'Search for this role on' : 'View original posting on';
}

// ── SHARED JOB CARD ───────────────────────────
// Used by both the dashboard and the jobs page. All text is escaped.
function renderJobCard(job, match, opts) {
  opts = opts || {};
  const maxSkills = opts.maxSkills || 5;
  const sl = scoreLabel(match ? match.score : 0);
  const skills = (job.skills_required || []);
  const matchedSet = new Set(((match && match.matched_skills) || []).map(x => x.toLowerCase()));
  const meta = SOURCE_META[job.source] || { label: job.source || 'Unknown', color: '#8492a6' };
  const hasUrl = job.source_url && isSafeExternalUrl(job.source_url);
  const id = encodeURIComponent(job.id);
  const level = job.experience_level ? job.experience_level.charAt(0).toUpperCase() + job.experience_level.slice(1) : '';

  const chip = hasUrl
    ? `<a class="src-chip" style="--c:${meta.color}" href="${esc(job.source_url)}" target="_blank" rel="noopener noreferrer" title="Opens ${esc(meta.label)} in a new tab"><span class="src-dot"></span>${esc(meta.label)} ↗</a>`
    : `<span class="src-chip" style="--c:${meta.color}"><span class="src-dot"></span>${esc(meta.label)}</span>`;

  return `
  <article class="job-card" tabindex="0" role="link" data-job-id="${id}" aria-label="${esc(job.title)} at ${esc(job.company)}">
    <div class="job-card-top">
      <div class="job-card-meta">
        <div class="job-company-logo" aria-hidden="true">${esc((job.company || '?').slice(0, 2))}</div>
        <div class="job-title-wrap">
          <div class="job-title">${esc(job.title)}</div>
          <div class="job-company">${esc(job.company)}</div>
        </div>
      </div>
      ${match ? scoreBadge(match.score) : ''}
    </div>
    <div class="job-details">
      <span class="job-detail"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>${esc(job.location)}</span>
      ${level ? `<span class="job-detail">${esc(level)}</span>` : ''}
      ${job.salary_range ? `<span class="job-detail job-salary">${esc(job.salary_range)}</span>` : ''}
      ${job.remote ? '<span class="badge badge-teal" style="font-size:11px">Remote</span>' : ''}
      ${isSampleJob(job) ? '<span class="badge badge-muted" style="font-size:11px" title="Example listing used to demonstrate matching">Sample</span>' : ''}
    </div>
    <div class="job-card-skills">
      ${skills.slice(0, maxSkills).map(s => `<span class="skill-tag${matchedSet.has(s.toLowerCase()) ? ' matched' : ''}">${esc(s)}</span>`).join('')}
      ${skills.length > maxSkills ? `<span class="skill-tag skill-more">+${skills.length - maxSkills} more</span>` : ''}
    </div>
    <div class="job-card-footer">
      ${chip}
      <div class="job-actions">
        ${match ? `<span class="badge ${sl.cls === 'high' ? 'badge-green' : sl.cls === 'mid' ? 'badge-amber' : 'badge-red'}">${sl.label}</span>` : ''}
        <a class="btn btn-secondary btn-sm" href="job-detail.html?id=${id}">${opts.viewLabel || 'View details'}</a>
      </div>
    </div>
  </article>`;
}

// Makes whole cards clickable (mouse + keyboard) without inline onclick handlers.
function bindJobCards(container) {
  if (!container || container._cardsBound) return;
  container._cardsBound = true;
  const go = card => { window.location.href = 'job-detail.html?id=' + card.getAttribute('data-job-id'); };
  container.addEventListener('click', function (e) {
    const card = e.target.closest('.job-card');
    if (!card || e.target.closest('a, button')) return;
    go(card);
  });
  container.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('job-card')) {
      e.preventDefault(); go(e.target);
    }
  });
}

// ── Seed (sample) job generator ───────────────
// These are EXAMPLE listings that let a new user see matching work immediately.
// They are not live vacancies — real postings come from the "Search live" links
// and from jobs the user adds themselves (see "Add a job" on the Jobs page).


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
  ].map(function (job) { return Object.assign({}, job, { id: job.id || uuid(), is_sample: true }); });
}


// ── Relative time formatter ───────────────────

function timeAgo(isoString) {
  const t = new Date(isoString).getTime();
  if (!isFinite(t)) return '';
  const diff = Math.max(0, Date.now() - t);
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
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const MAMMOTH_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
const MAX_CV_BYTES = 10 * 1024 * 1024;

async function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the file reader. Check your internet connection and try again.'));
    document.head.appendChild(s);
  });
}

async function ensurePdfJs() {
  if (pdfJsLoaded && window.pdfjsLib) return;
  await loadScript(PDFJS_CDN);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  pdfJsLoaded = true;
}

async function ensureMammoth() {
  if (mammothLoaded && window.mammoth) return;
  await loadScript(MAMMOTH_CDN);
  mammothLoaded = true;
}

// Collapse spaces/tabs but KEEP line breaks — the title and section detection need them.
function normalizeCVText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function parsePDF(file) {
  await ensurePdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let out = '', lastY = null;
    content.items.forEach(function (item) {
      const y = item.transform ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) out += '\n';
      else if (out && !/[\s\n]$/.test(out)) out += ' ';
      out += item.str;
      if (item.hasEOL) out += '\n';
      if (y !== null) lastY = y;
    });
    pages.push(out);
  }
  return normalizeCVText(pages.join('\n\n'));
}

async function parseDOCX(file) {
  await ensureMammoth();
  const arrayBuffer = await file.arrayBuffer();
  const result = await window.mammoth.extractRawText({ arrayBuffer });
  return normalizeCVText(result.value);
}

async function parseCV(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (file.size > MAX_CV_BYTES) throw new Error('That file is larger than 10 MB. Export a smaller PDF or Word file and try again.');
  if (ext === 'doc') throw new Error('Old .doc files can’t be read. Open it in Word, choose Save As → .docx (or PDF), then upload that.');
  if (ext !== 'pdf' && ext !== 'docx') throw new Error('Upload your CV as a PDF or a Word .docx file.');

  let rawText = '';
  try {
    rawText = ext === 'pdf' ? await parsePDF(file) : await parseDOCX(file);
  } catch (e) {
    if (/file reader/i.test(e.message)) throw e;
    throw new Error('We couldn’t open that file. It may be damaged or password-protected — try exporting it again.');
  }

  if (!rawText || rawText.length < 50) {
    throw new Error('No text found in this file. It looks like a scanned image — export your CV as a text-based PDF or .docx and try again.');
  }
  return {
    raw_text: rawText,
    filename: file.name,
    file_size: file.size,
    word_count: rawText.split(/\s+/).filter(Boolean).length,
  };
}

// Everything we learn from a CV in one call: skills, title, years, level, location, contact.
async function analyseCV(parsed) {
  const text = parsed.raw_text;
  const skills = await extractSkillNames(text);
  const years = inferExperienceYears(text);
  const title = detectJobTitle(text);
  return Object.assign({}, parsed, {
    skills,
    detected_title: title,
    experience_years: years,
    experience_level: inferExperienceLevel(text, years, title),
    detected_location: extractLocation(text),
    email: extractEmail(text),
    phone: extractPhone(text),
  });
}

// ── Extract structured sections from CV text ──

function extractCVSections(text) {
  const sections = { contact: '', summary: '', experience: '', education: '', skills: '', other: '' };
  const markers = {
    summary: ['professional summary', 'summary', 'profile', 'objective', 'about me'],
    experience: ['work experience', 'experience', 'employment history', 'employment', 'work history', 'career history'],
    education: ['education', 'qualifications', 'academic', 'tertiary'],
    skills: ['technical skills', 'key skills', 'skills', 'competencies', 'technologies', 'expertise'],
  };
  const lines = text.split('\n');
  const heads = [];
  lines.forEach(function (line, i) {
    const l = line.trim().toLowerCase().replace(/[:\s]+$/, '');
    if (l.length > 40) return;
    for (const [name, kws] of Object.entries(markers)) if (kws.indexOf(l) >= 0) heads.push({ name, i });
  });
  heads.forEach(function (h, idx) {
    const end = heads[idx + 1] ? heads[idx + 1].i : lines.length;
    sections[h.name] = lines.slice(h.i + 1, end).join('\n').trim();
  });
  if (heads.length) sections.contact = lines.slice(0, heads[0].i).join('\n').trim();
  return sections;
}

// ── Job title ─────────────────────────────────

const TITLE_WORDS = 'developer|engineer|analyst|manager|accountant|nurse|teacher|designer|consultant|administrator|coordinator|specialist|officer|technician|scientist|lawyer|attorney|pharmacist|recruiter|marketer|representative|assistant|director|lecturer|architect|artisan|clerk|driver|supervisor|executive|practitioner|therapist|associate|trainee|intern|bookkeeper|paralegal|buyer|planner|controller|auditor|tutor|writer|programmer|admin|receptionist|secretary';

// A CV nearly always shows the person's role near the top ("Senior Software Developer").
function detectJobTitle(text) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 14);
  const re = new RegExp('\\b(' + TITLE_WORDS + ')\\b', 'i');
  for (const line of lines) {
    if (line.length > 70 || /@|https?:|www\./i.test(line) || /\d{5,}/.test(line)) continue;
    if (/\b(curriculum vitae|resume|cv)\b/i.test(line) && line.length < 25) continue;
    if (re.test(line) && line.split(/\s+/).length <= 8) return line.replace(/[.:;,\s]+$/, '');
  }
  const m = text.slice(0, 600).match(new RegExp('((?:[A-Z][\\w&/-]+\\s){0,3}(?:' + TITLE_WORDS + '))\\b'));
  return m ? m[1].trim() : '';
}

// ── Years of experience ───────────────────────

const _MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function inferExperienceYears(text) {
  const t = String(text || '');
  // 1. The CV says it outright: "8+ years of experience"
  let explicit = 0, m;
  const exRe = /(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:['’]s)?\s*(?:of\s+)?(?:\w+\s+){0,3}?experience/gi;
  while ((m = exRe.exec(t))) { const n = parseInt(m[1], 10); if (n <= 45) explicit = Math.max(explicit, n); }
  if (explicit) return explicit;

  // 2. Otherwise add up the date ranges of jobs, ignoring overlaps and study periods.
  const now = new Date();
  const mon = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  const pt = '(?:' + mon + '\\s+)?((?:19|20)\\d{2})';
  const rangeRe = new RegExp(pt + '\\s*(?:-|–|—|to)\\s*(?:' + pt + '|(present|current|now|date|ongoing))', 'gi');
  const spans = [];
  while ((m = rangeRe.exec(t))) {
    const ls = t.lastIndexOf('\n', m.index) + 1, le = t.indexOf('\n', m.index + m[0].length);
    const around = t.slice(ls, le === -1 ? t.length : le); // judge the line itself, not its neighbours
    if (/universit|college|school|matric|grade\s*\d|\bb\.?sc\b|\bb\.?com\b|\bdegree\b|diploma|honours|graduat|\bnqf\b|certificate|course/i.test(around)) continue;
    const startMonth = (m[0].match(new RegExp(mon, 'i')) || [''])[0].slice(0, 3).toLowerCase();
    const sy = parseInt(m[1], 10), sm = _MONTHS[startMonth] != null ? _MONTHS[startMonth] : 0;
    const ey = m[2] ? parseInt(m[2], 10) : now.getFullYear();
    const em = m[2] ? 11 : now.getMonth();
    const a = sy * 12 + sm, b = ey * 12 + em;
    if (b >= a && sy >= 1980 && ey <= now.getFullYear()) spans.push([a, b]);
  }
  if (!spans.length) return null;
  spans.sort((x, y) => x[0] - y[0]);
  let total = 0, cur = spans[0].slice();
  for (let i = 1; i < spans.length; i++) {
    if (spans[i][0] <= cur[1]) cur[1] = Math.max(cur[1], spans[i][1]);
    else { total += cur[1] - cur[0]; cur = spans[i].slice(); }
  }
  total += cur[1] - cur[0];
  const years = Math.round(total / 12);
  return years > 45 ? null : years;
}

function inferExperienceLevel(text, years, title) {
  const head = (title || '') + ' ' + String(text || '').slice(0, 300);
  if (/\b(senior|principal|head of|director|chief|vp)\b/i.test(head) && (years == null || years >= 4)) return 'senior';
  if (/\b(junior|graduate|intern|trainee|entry[- ]level)\b/i.test(head) && (years == null || years <= 3)) return 'junior';
  const fromYears = levelFromYears(years);
  return fromYears || 'mid';
}

// ── Contact + location ────────────────────────

function extractName(text) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 5)) {
    if (/^[A-Z][a-zA-Z'’-]+(?: [A-Z][a-zA-Z'’-]+){1,3}$/.test(line) && line.length < 60 && !new RegExp('\\b(' + TITLE_WORDS + ')\\b', 'i').test(line)) return line;
  }
  return '';
}

function extractEmail(text) {
  const m = String(text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0] : '';
}

function extractPhone(text) {
  const m = String(text || '').match(/(?:\+27|\b0)[\d\s\-()]{8,14}\d/);
  return m ? m[0].trim() : '';
}

// Returns "City, Province" where we can, e.g. "Sandton, Gauteng".
function extractLocation(text) {
  const t = String(text || '').toLowerCase();
  for (const [city, prov] of Object.entries(CITY_PROVINCE)) {
    if (_hasWord(t, city)) {
      const nice = s => s.replace(/\b\w/g, c => c.toUpperCase()).replace('Kwazulu-natal', 'KwaZulu-Natal');
      return nice(city) + ', ' + nice(prov);
    }
  }
  for (const p of PROVINCES) if (t.includes(p)) return p.replace(/\b\w/g, c => c.toUpperCase()).replace('Kwazulu-natal', 'KwaZulu-Natal');
  return '';
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// Turn pasted job-ad text into a job object (used by "Add a job").
async function buildJobFromText({ title, company, location, url, description, remote }) {
  const skills = await extractSkillNames(description + ' ' + title);
  const text = (title + ' ' + description).toLowerCase();
  let level = 'mid';
  if (/\b(senior|lead|principal|head of|manager|director)\b/.test(text.slice(0, title.length + 1))) level = 'senior';
  else if (/\b(junior|graduate|entry|trainee|intern)\b/.test(text.slice(0, title.length + 1))) level = 'junior';
  else {
    const ym = description.match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i);
    if (ym) level = levelFromYears(parseInt(ym[1], 10)) || 'mid';
  }
  const safeUrl = url && isSafeExternalUrl(url) ? url : '';
  let source = 'manual';
  try { if (safeUrl) { const h = new URL(safeUrl).hostname; for (const k of Object.keys(SOURCE_META)) if (h.includes(k)) source = k; } } catch (_) { /* ignore */ }
  return {
    id: 'own-' + uuid(),
    title: title.trim(),
    company: company.trim() || 'Company not listed',
    location: location.trim() || 'South Africa',
    description: description.trim(),
    skills_required: skills,
    experience_level: level,
    source, source_url: safeUrl,
    salary_range: '',
    remote: !!remote || /\bremote\b/i.test(location),
    fetched_at: new Date().toISOString(),
    is_sample: false,
  };
}


// === OPENAI ===
// ═══════════════════════════════════════════════
// CAREERMATCH — OPENAI SERVICE
// CV improvement + job matching suggestions
// Key stored in localStorage (user-supplied). When you use an AI feature, the
// relevant CV / job text is sent to OpenAI — and nowhere else.
// ═══════════════════════════════════════════════

const API_URL = 'https://api.openai.com/v1/chat/completions';
const MODEL = 'gpt-4o-mini';

async function callOpenAI(messages, opts = {}) {
  const key = getOpenAIKey();
  if (!key) throw new Error('Add your OpenAI API key in Settings to use AI features.');

  const body = {
    model: MODEL,
    messages,
    max_tokens: opts.max_tokens || 1200,
    temperature: opts.temperature != null ? opts.temperature : 0.7,
  };
  if (opts.json) body.response_format = { type: 'json_object' };

  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify(body),
    });
  } catch (_) {
    throw new Error('Couldn’t reach OpenAI. Check your internet connection and try again.');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('OpenAI rejected your API key. Check it in Settings.');
    if (res.status === 429) throw new Error('OpenAI says you’re sending requests too fast, or your quota is used up. Wait a moment and try again.');
    throw new Error((err.error && err.error.message) || `OpenAI error: ${res.status}`);
  }

  const data = await res.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error('OpenAI returned an empty reply. Try again.');
  return content.trim();
}

function _parseJSON(raw) {
  const clean = String(raw).replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  return JSON.parse(clean);
}

async function getCVImprovements({ cvText, jobTitle, missingSkills, matchScore }) {
  const messages = [
    {
      role: 'system',
      content: `You are an expert South African career coach and CV specialist.
Give specific, actionable CV advice for the South African job market. Be encouraging but honest.
Never invent qualifications, employers or experience the CV does not show. Reply with JSON only.`,
    },
    {
      role: 'user',
      content: `Analyse this CV text and suggest improvements.

Job target: ${jobTitle || 'General'}
Current match score: ${matchScore}%
Missing skills: ${(missingSkills && missingSkills.join(', ')) || 'None identified'}

CV text (first 3000 characters):
${(cvText || 'No CV uploaded yet').slice(0, 3000)}

Return ONLY valid JSON in this exact format:
{
  "overall_assessment": "2-3 sentence overall assessment",
  "quick_wins": [ { "title": "Short action title", "detail": "Specific actionable advice", "impact": "high|medium|low" } ],
  "missing_skills_advice": [ { "skill": "Skill name", "how_to_get": "How to acquire this skill", "resource": "Suggested resource or course" } ],
  "bullet_examples": [ { "weak": "Weak example bullet", "strong": "Improved bullet using STAR format" } ],
  "summary_suggestion": "Suggested professional summary paragraph"
}`,
    },
  ];
  const raw = await callOpenAI(messages, { max_tokens: 1500, temperature: 0.6, json: true });
  try { return _parseJSON(raw); } catch {
    return { overall_assessment: raw, quick_wins: [], missing_skills_advice: [], bullet_examples: [], summary_suggestion: '' };
  }
}

async function analyseJobDescription(description) {
  const messages = [
    { role: 'system', content: 'You are a job description analyst. Extract structured data. Return only valid JSON.' },
    {
      role: 'user',
      content: `Extract key information from this job description. Return ONLY valid JSON:

${String(description || '').slice(0, 3000)}

Format:
{
  "key_requirements": ["must-have requirements"],
  "nice_to_haves": ["optional skills"],
  "culture_hints": ["company culture signals"],
  "red_flags": ["any concerning elements"],
  "interview_tips": ["likely interview topics for the role"]
}`,
    },
  ];
  const raw = await callOpenAI(messages, { max_tokens: 800, temperature: 0.4, json: true });
  try { return _parseJSON(raw); } catch {
    return { key_requirements: [], nice_to_haves: [], culture_hints: [], red_flags: [], interview_tips: [] };
  }
}

async function draftCoverLetter({ cvText, jobTitle, company, userLocation, userName }) {
  const messages = [
    { role: 'system', content: 'You are a professional cover letter writer for the South African job market. Write concise, specific letters. Only use facts that appear in the CV text provided; never invent experience.' },
    {
      role: 'user',
      content: `Write a professional cover letter for this application.

Position: ${jobTitle}
Company: ${company}
Applicant: ${userName || ''}
Applicant location: ${userLocation || 'South Africa'}

CV text (first 2500 characters):
${(cvText || '').slice(0, 2500)}

Write 3 short paragraphs. Be professional, specific and genuine. Avoid clichés.`,
    },
  ];
  return callOpenAI(messages, { max_tokens: 700, temperature: 0.75 });
}

async function generateHeadline(cvText) {
  const messages = [
    { role: 'system', content: 'Write a professional headline. Return only the headline text, nothing else.' },
    { role: 'user', content: `Based on this CV, write a clear professional headline (max 120 characters, e.g. "Senior Software Developer · 8 years in fintech"):\n\n${(cvText || '').slice(0, 2000)}\n\nReturn ONLY the headline.` },
  ];
  const h = await callOpenAI(messages, { max_tokens: 60, temperature: 0.6 });
  return h.replace(/^["'“]|["'”]$/g, '').slice(0, 120);
}

async function validateOpenAIKey(key) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: 'Hi' }], max_tokens: 5 }),
    });
    if (res.status === 401) return { valid: false, error: 'OpenAI rejected this key. Check you copied all of it.' };
    if (res.status === 429) return { valid: true, error: null };
    if (res.ok) return { valid: true, error: null };
    return { valid: false, error: `OpenAI returned error ${res.status}.` };
  } catch {
    return { valid: false, error: 'Couldn’t reach OpenAI. Check your internet connection.' };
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
  const user = requireAuth();
  if (!user) return null;

  const settings = getSettings(user.id);
  // Runtime-only (underscore) fields feed the matcher; saveProfile never stores them.
  const profile = Object.assign({}, getProfile(user.id) || {}, {
    _quals: getQualifications(user.id),
    _preferred_location: settings.preferred_location || '',
  });
  const cv = getCV(user.id);
  const initials = user.name.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const strongCount = getMatches(user.id).filter(m => m.score >= 70).length;
  const badgeTip = strongCount + ' strong match' + (strongCount === 1 ? '' : 'es');

  document.title = title + ' — CareerMatch';
  document.body.innerHTML =
    '<a class="skip-link" href="#page-root">Skip to content</a>' +
    '<div class="app-shell">' +
    '<aside class="sidebar" id="sidebar" aria-label="Main navigation">' +
    '<a href="index.html" class="sidebar-logo">' +
    '<div class="sidebar-logo-mark">' + briefcaseIcon(18, '#fff') + '</div>' +
    '<span class="sidebar-logo-text">Career<span>Match</span></span></a>' +
    '<nav class="sidebar-nav">' +
    '<span class="sidebar-section-label">Menu</span>' +
    _navItem('index.html', 'Dashboard', homeIcon(), activePage, 0, '') +
    _navItem('jobs.html', 'Jobs', briefcaseIcon(), activePage, strongCount, badgeTip) +
    _navItem('profile.html', 'My profile', userIcon(), activePage, 0, '') +
    _navItem('settings.html', 'Settings', settingsIcon(), activePage, 0, '') +
    (!cv ?
      '<div style="margin-top:var(--s5);padding:0 var(--s2)"><a href="profile.html#cv" class="btn btn-primary btn-full btn-sm">' +
      uploadIcon(13) + 'Upload CV</a></div>' : '') +
    '</nav>' +
    '<div class="sidebar-footer">' +
    '<button type="button" class="sidebar-user" id="sidebar-user-btn" aria-label="Sign out">' +
    '<div class="avatar avatar-sm">' + esc(initials) + '</div>' +
    '<div class="sidebar-user-info"><div class="sidebar-user-name truncate">' + esc(user.name) + '</div>' +
    '<div class="sidebar-user-email truncate">' + esc(user.email) + '</div></div>' +
    '<span class="sidebar-signout">Sign out</span></button>' +
    '</div></aside>' +
    '<div class="sidebar-overlay" id="sidebar-overlay"></div>' +
    '<div class="main-content">' +
    '<header class="topbar"><div style="display:flex;align-items:center;gap:var(--s3)">' +
    '<button class="topbar-menu-btn" id="menu-btn" type="button" aria-label="Open menu" aria-controls="sidebar">' +
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg></button>' +
    '<span class="topbar-title">' + esc(title) + '</span></div>' +
    '<div class="topbar-right">' +
    (activePage !== 'jobs.html' ? '<a href="jobs.html" class="btn btn-secondary btn-sm">' + briefcaseIcon(14) + ' Jobs</a>' : '') +
    '<a href="profile.html" class="avatar avatar-sm" title="' + esc(user.name) + '" aria-label="My profile">' + esc(initials) + '</a>' +
    '</div></header>' +
    '<main class="page-content" id="page-root" tabindex="-1"></main>' +
    '</div>' +
    '<nav class="bottom-tabs" aria-label="Main navigation"><div class="bottom-tabs-inner">' +
    _bottomTab('index.html', 'Dashboard', homeIcon(), activePage, false) +
    _bottomTab('jobs.html', 'Jobs', briefcaseIcon(), activePage, strongCount > 0) +
    _bottomTab('profile.html', 'Profile', userIcon(), activePage, false) +
    _bottomTab('settings.html', 'Settings', settingsIcon(), activePage, false) +
    '</div></nav></div>';

  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const menuBtn = document.getElementById('menu-btn');
  const setOpen = open => { sidebar.classList.toggle('open', open); overlay.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.onclick = () => setOpen(!sidebar.classList.contains('open'));
  overlay.onclick = () => setOpen(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  document.getElementById('sidebar-user-btn').onclick = async function () {
    if (await confirmDialog('You’ll need to sign in again to see your matches.', 'Sign out of ' + user.email + '?', 'Sign out')) logout();
  };

  return { user, profile, cv };
}

function _navItem(href, label, icon, activePage, badge, tip) {
  const isActive = activePage === href;
  return '<a href="' + href + '" class="nav-item' + (isActive ? ' active' : '') + '"' + (isActive ? ' aria-current="page"' : '') + '>' +
    icon + label + (badge ? '<span class="nav-badge" title="' + esc(tip || '') + '">' + badge + '</span>' : '') + '</a>';
}

function _bottomTab(href, label, icon, activePage, hasDot) {
  const isActive = activePage === href;
  return '<a href="' + href + '" class="bottom-tab' + (isActive ? ' active' : '') + '"' + (isActive ? ' aria-current="page"' : '') + '>' +
    '<span style="position:relative">' + icon + (hasDot ? '<span class="bottom-tab-dot"></span>' : '') + '</span>' + label + '</a>';
}

// ── Icon helpers (colour follows the surrounding text) ──

function briefcaseIcon(s = 18, stroke = 'currentColor') {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg>`;
}
function homeIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
}
function userIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
}
function settingsIcon(s = 18) {
  return `<svg class="nav-icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`;
}
function uploadIcon(s = 14) {
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
}
