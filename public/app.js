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
const savedLinksKey = 'shortly.shortIds';
let urlRefreshInProgress = false;
let refreshQueued = false;
let hasLoadedUrlList = false;
const shortIdsPerRequest = 100;
let isDarkMode = false;

try {
  isDarkMode = window.localStorage.getItem('shortly.theme') === 'dark';
} catch (error) {
  console.error('Unable to read theme preference from localStorage:', error);
}

function applyTheme() {
  const label = isDarkMode ? 'Switch to light mode' : 'Switch to dark mode';
  document.documentElement.dataset.theme = isDarkMode ? 'dark' : 'light';
  themeToggle.setAttribute('aria-label', label);
  themeToggle.setAttribute('title', label);
  themeToggle.setAttribute('aria-pressed', String(isDarkMode));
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

function isValidShortId(shortId) {
  return /^[A-Za-z0-9_-]{3,30}$/.test(shortId);
}

function getShortUrl(shortId) {
  return `${window.location.origin}/${shortId}`;
}

function setMessage(text, type = '') {
  message.textContent = text;
  message.className = `message ${type}`.trim();
}

function getSavedShortIds() {
  try {
    const storedIds = JSON.parse(window.localStorage.getItem(savedLinksKey) || '[]');
    return Array.isArray(storedIds)
      ? [...new Set(storedIds.filter(isValidShortId))]
      : [];
  } catch (error) {
    console.error('Unable to read saved links from localStorage:', error);
    return [];
  }
}

function saveShortId(shortId) {
  try {
    const ids = getSavedShortIds().filter((id) => id !== shortId);
    window.localStorage.setItem(savedLinksKey, JSON.stringify([shortId, ...ids]));
    return true;
  } catch (error) {
    console.error('Unable to save link in localStorage:', error);
    return false;
  }
}

function removeSavedShortId(shortId) {
  try {
    const storedIds = JSON.parse(window.localStorage.getItem(savedLinksKey) || '[]');
    if (!Array.isArray(storedIds)) {
      return;
    }

    const remainingIds = storedIds.filter(
      (savedId) => isValidShortId(savedId) && savedId !== shortId
    );
    window.localStorage.setItem(savedLinksKey, JSON.stringify(remainingIds));
  } catch (error) {
    console.error('Unable to remove deleted link from localStorage:', error);
  }
}

async function loadUrls({ showLoading = false } = {}) {
  if (urlRefreshInProgress) {
    refreshQueued = true;
    return null;
  }

  urlRefreshInProgress = true;
  urlList.setAttribute('aria-busy', 'true');
  if (showLoading || !hasLoadedUrlList) {
    urlList.innerHTML = '<div class="url-item"><div class="url-meta">Loading saved links...</div></div>';
  }

  try {
    const shortIds = getSavedShortIds();
    const items = [];
    for (let index = 0; index < shortIds.length; index += shortIdsPerRequest) {
      const batch = shortIds.slice(index, index + shortIdsPerRequest);
      const response = await fetch(`/api/urls?ids=${encodeURIComponent(batch.join(','))}`, {
        cache: 'no-store',
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load links');
      }
      if (!Array.isArray(data)) {
        throw new Error('The link stats response was invalid');
      }
      items.push(...data);
    }

    const itemsById = new Map(items.map((item) => [item.shortId, item]));
    const returnedIds = new Set(items.map((item) => item.shortId));
    const goneIds = shortIds.filter((shortId) => !returnedIds.has(shortId));
    if (goneIds.length) {
      goneIds.forEach(removeSavedShortId);
    }

    const savedItems = shortIds
      .map((shortId) => itemsById.get(shortId))
      .filter(Boolean);

    if (!savedItems.length) {
      urlList.innerHTML = '<div class="url-item"><div class="url-meta"><span class="url-link secondary">No links created in this browser yet.</span></div></div>';
      hasLoadedUrlList = true;
      return true;
    }

    urlList.innerHTML = savedItems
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
    urlList.innerHTML = '<div class="url-item"><div class="url-meta">Unable to load saved links. Try refreshing.</div></div>';
    hasLoadedUrlList = false;
    setMessage('Unable to refresh links. Please try again.', 'error');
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

urlList.addEventListener('click', async (event) => {
  const deleteButton = event.target.closest('.delete-button');
  if (!deleteButton) {
    return;
  }

  const { shortId } = deleteButton.dataset;
  const shortLink = getShortUrl(shortId);
  if (!window.confirm(`Permanently delete ${shortLink}? It will stop working for everyone.`)) {
    return;
  }

  deleteButton.disabled = true;
  try {
    const response = await fetch(`/url/${encodeURIComponent(shortId)}`, {
      method: 'DELETE',
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to delete short link');
    }

    removeSavedShortId(shortId);
    setMessage('Short link deleted. It no longer works for anyone.', 'success');
    await loadUrls({ showLoading: true });
  } catch (error) {
    console.error('Unable to delete short link:', error);
    setMessage(error.message || 'Unable to delete short link. Please try again.', 'error');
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
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to create short link');
    }

    const saved = saveShortId(data.shortId);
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
      saved
        ? 'Short URL created successfully!'
        : 'Short URL created, but this browser could not save it to localStorage.',
      saved ? 'success' : 'error'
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
    refreshDashboard();
  }
});

setInterval(() => {
  if (!document.hidden) {
    loadUrls();
  }
}, 15000);

loadUrls({ showLoading: true });
