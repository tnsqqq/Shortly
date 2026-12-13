const form = document.getElementById('urlForm');
const urlInput = document.getElementById('urlInput');
const message = document.getElementById('message');
const shortUrlCard = document.getElementById('shortUrlCard');
const shortUrl = document.getElementById('shortUrl');
const urlList = document.getElementById('urlList');
const refreshBtn = document.getElementById('refreshBtn');
const copyBtn = document.getElementById('copyBtn');
const aliasInput = document.getElementById('aliasInput');
const expiresAtInput = document.getElementById('expiresAtInput');
const themeToggle = document.getElementById('themeToggle');

const authView = document.getElementById('auth-view');
const appView = document.getElementById('app-view');
const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const navEmail = document.getElementById('navEmail');
const showRegisterBtn = document.getElementById('showRegisterBtn');
const showLoginBtn = document.getElementById('showLoginBtn');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const loginTab = document.querySelector('[data-tab="login"]');
const registerTab = document.querySelector('[data-tab="register"]');
const loginEmail = document.getElementById('loginEmail');
const loginPassword = document.getElementById('loginPassword');
const registerEmail = document.getElementById('registerEmail');
const registerPassword = document.getElementById('registerPassword');
const loginMessage = document.getElementById('authMessage');
const registerMessage = document.getElementById('registerMessage');

let urlRefreshInProgress = false;
let refreshQueued = false;
let hasLoadedUrlList = false;
const shortIdsPerRequest = 100;
let isDarkMode = false;

function getShortUrl(shortId) {
  return `${window.location.origin}/${shortId}`;
}

function setMessage(element, text, type = '') {
  element.textContent = text;
  element.className = `message ${type}`.trim();
}

function applyTheme() {
  const label = isDarkMode ? 'Switch to light mode' : 'Switch to dark mode';
  document.documentElement.dataset.theme = isDarkMode ? 'dark' : 'light';
  themeToggle.setAttribute('aria-label', label);
  themeToggle.setAttribute('title', label);
  themeToggle.setAttribute('aria-pressed', String(isDarkMode));
}

try {
  isDarkMode = window.localStorage.getItem('shortly.theme') === 'dark';
} catch (error) {
  console.error('Unable to read theme preference from localStorage:', error);
}

applyTheme();

themeToggle.addEventListener('click', () => {
  isDarkMode = !isDarkMode;
  applyTheme();

  try {
    window.localStorage.setItem('shortly.theme', isDarkMode ? 'dark' : 'light');
  } catch (error) {
    console.error('Unable to save theme preference to localStorage:', error);
  }
});

function isAuthenticated() {
  return !!sessionStorage.getItem('shortly.authed');
}

function setAuthenticated(value) {
  if (value) {
    sessionStorage.setItem('shortly.authed', '1');
  } else {
    sessionStorage.removeItem('shortly.authed');
  }
  updateNav();
}

async function fetchJson(path, options = {}) {
  const headers = { ...options.headers };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });

  if (response.status === 401) {
    throw new Error('Session expired. Please log in again.');
  }

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function checkSession() {
  try {
    const { ok, status, data } = await fetchJson('/api/auth/me');
    if (ok && data && data.email) {
      setAuthenticated(true);
      navEmail.textContent = data.email;
      showApp();
      return;
    }
  } catch {
    // fall through to unauthenticated
  }

  setAuthenticated(false);
  showAuth();
}

function updateNav() {
  const authed = isAuthenticated();
  loginBtn.classList.toggle('hidden', authed);
  logoutBtn.classList.toggle('hidden', !authed);
  navEmail.classList.toggle('hidden', !authed);
}

function showApp() {
  authView.classList.add('hidden');
  appView.classList.remove('hidden');
  loadUrls({ showLoading: true });
}

function showAuth() {
  appView.classList.add('hidden');
  authView.classList.remove('hidden');
  loginForm.classList.remove('hidden');
  registerForm.classList.add('hidden');
  loginTab.classList.add('auth-tab-active');
  registerTab.classList.remove('auth-tab-active');
}

async function login({ email, password }, messageEl) {
  const { ok, status, data, error } = await fetchJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  if (!ok) {
    setMessage(messageEl, data.message || data.error || 'Unable to log in', 'error');
    return false;
  }

  setAuthenticated(true);
  navEmail.textContent = data.email;
  showApp();
  return true;
}

async function register({ email, password }, messageEl) {
  const { ok, status, data, error } = await fetchJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  if (!ok) {
    setMessage(registerMessage, error || data || 'Unable to create account', 'error');
    return false;
  }

  setMessage(registerMessage, 'Account created. Please log in.', 'success');
  return true;
}

async function logout() {
  await fetchJson('/api/auth/logout', { method: 'POST' });
  setAuthenticated(false);
  showAuth();
}

function getSavedShortIds() {
  // Legacy localStorage ID list removed in Phase 3: links are owned by the user
  // and fetched from the API via cursor pagination.
  return [];
}

function saveShortId() {
  // No-op: short links are stored server-side per user.
  return true;
}

function removeSavedShortId() {
  // No-op: deletions are reflected by the API.
}

async function loadUrls({ showLoading = false } = {}) {
  if (!isAuthenticated()) {
    showAuth();
    return;
  }

  if (urlRefreshInProgress) {
    refreshQueued = true;
    return null;
  }

  urlRefreshInProgress = true;
  urlList.setAttribute('aria-busy', 'true');
  if (showLoading || !hasLoadedUrlList) {
    urlList.innerHTML = '<div class="url-item"><div class="url-meta">Loading your links...</div></div>';
  }

  let cursor;
  const allItems = [];

  try {
    do {
      const params = new URLSearchParams({ limit: shortIdsPerRequest });
      if (cursor) {
        params.set('cursor', cursor);
      }

      const { ok, status, data } = await fetchJson(`/api/urls?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!ok) {
        throw new Error(data.error || 'Unable to load links');
      }
      if (!Array.isArray(data.items)) {
        throw new Error('The link list response was invalid');
      }

      allItems.push(...data.items);
      cursor = data.nextCursor;
    } while (cursor);

    if (!allItems.length) {
      urlList.innerHTML = '<div class="url-item"><div class="url-meta">No links created yet.</div></div>';
      hasLoadedUrlList = true;
      return true;
    }

    urlList.innerHTML = allItems
      .map(
        (item) => {
          const shortLink = getShortUrl(item.shortId);
          return `
            <div class="url-item">
              <div class="url-meta">
                <a class="url-link" href="${shortLink}" target="_blank" rel="noreferrer">${shortLink}</a>
                <a class="url-link secondary" href="${item.redirectURL}" target="_blank" rel="noreferrer">${item.redirectURL}</a>
                ${item.expiresAt ? `<span style="color:#b00020">${new Date(item.expiresAt) < new Date() ? ' [expired]' : ` [expires ${new Date(item.expiresAt).toLocaleDateString()}]`}</span>` : ''}
              </div>
              <div class="url-item-actions">
                <button class="analytics-button" type="button" data-short-id="${item.shortId}" aria-label="View analytics">Analytics</button>
                <button class="delete-button" type="button" data-short-id="${item.shortId}" aria-label="Delete short link">Delete</button>
              </div>
            </div>
          `;
        }
      )
      .join('');
    hasLoadedUrlList = true;
    return true;
  } catch (error) {
    console.error('Unable to load saved links:', error);
    urlList.innerHTML = '<div class="url-item"><div class="url-meta">Unable to load your links. Try refreshing.</div></div>';
    hasLoadedUrlList = false;
    setMessage(message, 'Unable to refresh links. Please try again.', 'error');
    return false;
  } finally {
    urlRefreshInProgress = false;
    urlList.setAttribute('aria-busy', 'false');
    if (refreshQueued) {
      refreshQueued = false;
      loadUrls({ showLoading: true });
    }
  }
}

async function showAnalytics(shortId) {
  const range = window.prompt('Analytics range: 7d, 30d, or 90d', '7d');
  if (!['7d', '30d', '90d'].includes(range)) {
    return;
  }
  const { ok, data } = await fetchJson(`/api/urls/${encodeURIComponent(shortId)}/analytics?range=${range}`);
  if (!ok) {
    setMessage(message, data.error || 'Unable to load analytics', 'error');
    return;
  }
  const maxClicks = Math.max(1, ...data.clicksByDay.map((row) => row.clicks));
  const bars = data.clicksByDay.map((row) => {
    const height = Math.max(2, Math.round((row.clicks / maxClicks) * 80));
    return `<div title="${row.date}: ${row.clicks}"><div style="height:${height}px;background:currentColor;width:18px"></div><small>${row.date.slice(5)}</small></div>`;
  }).join('');
  const panel = document.createElement('div');
  panel.className = 'url-item';
  panel.innerHTML = `
    <div class="url-meta">
      <strong>Analytics: ${shortId}</strong>
      <span>Total: ${data.totalClicks} | Last 24h: ${data.last24Hours}</span>
      <div style="display:flex;align-items:end;gap:6px;height:100px">${bars || '<span>No clicks in range</span>'}</div>
      <span>Top referrers: ${data.topReferrers.map((row) => `${row.referrer} (${row.clicks})`).join(', ') || 'None'}</span>
      <span>Devices: ${data.devices.map((row) => `${row.device} (${row.clicks})`).join(', ') || 'None'}</span>
    </div>
  `;
  urlList.prepend(panel);
}

urlList.addEventListener('click', async (event) => {
  const analyticsButton = event.target.closest('.analytics-button');
  if (analyticsButton) {
    await showAnalytics(analyticsButton.dataset.shortId);
    return;
  }

  const deleteButton = event.target.closest('.delete-button');
  if (!deleteButton) {
    return;
  }

  const { shortId } = deleteButton.dataset;
  const shortLink = getShortUrl(shortId);
  if (!window.confirm(`Permanently delete ${shortLink}?`)) {
    return;
  }

  deleteButton.disabled = true;
  try {
    const { ok, data } = await fetchJson(`/api/urls/${encodeURIComponent(shortId)}`, {
      method: 'DELETE',
    });

    if (!ok) {
      throw new Error(data.error || 'Unable to delete short link');
    }

    setMessage(message, 'Short link deleted.', 'success');
    await loadUrls({ showLoading: true });
  } catch (error) {
    console.error('Unable to delete short link:', error);
    setMessage(message, error.message || 'Unable to delete short link. Please try again.', 'error');
    deleteButton.disabled = false;
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const originalUrl = urlInput.value.trim();

  try {
    setMessage('Creating short link...', '');
    const response = await fetch('/api/urls', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: originalUrl,
        alias: aliasInput.value.trim() || undefined,
        expiresAt: expiresAtInput.value || undefined,
      }),
      credentials: 'same-origin',
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to create short link');
    }

    shortUrl.href = data.shortUrl;
    shortUrl.textContent = data.shortUrl;
    shortUrlCard.classList.remove('hidden');
    const existingHint = shortUrlCard.querySelector('.expiry-hint');
    if (existingHint) {
      existingHint.remove();
    }
    if (data.expiresAt) {
      const hint = document.createElement('p');
      hint.className = 'message expiry-hint';
      hint.textContent = `This link expires on ${new Date(data.expiresAt).toLocaleString()}.`;
      shortUrlCard.appendChild(hint);
    }
    setMessage(
      'Short URL created successfully!',
      'success'
    );
    urlInput.value = '';
    aliasInput.value = '';
    expiresAtInput.value = '';
    await loadUrls();
  } catch (error) {
    setMessage(error.message, 'error');
  }
});

refreshBtn.addEventListener('click', async () => {
  if (await loadUrls({ showLoading: true })) {
    setMessage('Links refreshed', 'success');
  }
});

copyBtn.addEventListener('click', async () => {
  if (!shortUrl.href || shortUrl.href === `${window.location.origin}/#`) {
    return;
  }

  try {
    await navigator.clipboard.writeText(shortUrl.textContent);
    setMessage('Short link copied', 'success');
  } catch (error) {
    setMessage('Copy unavailable in this browser', 'error');
  }
});

function refreshDashboard() {
  loadUrls({ showLoading: true });
}

window.addEventListener('focus', refreshDashboard);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    refreshDashboard();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    loadUrls();
  }
});

setInterval(() => {
  if (!document.hidden && isAuthenticated()) {
    loadUrls();
  }
}, 15000);

loginTab.addEventListener('click', () => {
  loginForm.classList.remove('hidden');
  registerForm.classList.add('hidden');
  loginTab.classList.add('auth-tab-active');
  registerTab.classList.remove('auth-tab-active');
  loginEmail.focus();
});

registerTab.addEventListener('click', () => {
  registerForm.classList.remove('hidden');
  loginForm.classList.add('hidden');
  registerTab.classList.add('auth-tab-active');
  loginTab.classList.remove('auth-tab-active');
  registerEmail.focus();
});

showRegisterBtn.addEventListener('click', () => {
  registerForm.classList.remove('hidden');
  loginForm.classList.add('hidden');
  registerTab.classList.add('auth-tab-active');
  loginTab.classList.remove('auth-tab-active');
  registerEmail.focus();
});

showLoginBtn.addEventListener('click', () => {
  loginForm.classList.remove('hidden');
  registerForm.classList.add('hidden');
  loginTab.classList.add('auth-tab-active');
  registerTab.classList.remove('auth-tab-active');
  loginEmail.focus();
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = loginEmail.value.trim();
  const password = loginPassword.value;
  await login({ email, password }, loginMessage);
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = registerEmail.value.trim();
  const password = registerPassword.value;
  await register({ email, password }, registerMessage);
});

logoutBtn.addEventListener('click', async () => {
  await logout();
});

checkSession();
