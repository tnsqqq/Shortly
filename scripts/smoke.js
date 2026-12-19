const baseUrl = (process.env.BASE_URL || 'http://localhost:8001').replace(/\/$/, '');
const email = `staging-${Date.now()}@example.com`;
const password = 'SmokeTest1234!';
let cookie = '';

async function request(path, options = {}) {
  const headers = { ...options.headers };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (cookie) {
    headers.Cookie = cookie;
  }
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers, redirect: 'manual' });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) {
    cookie = setCookie.split(';', 1)[0];
  }
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, headers: response.headers, body };
}

async function main() {
  const health = await request('/health');
  if (health.status !== 200) {
    throw new Error(`health failed: ${health.status}`);
  }

  let response = await request('/api/auth/register', {
    method: 'POST',
    headers: { Origin: baseUrl },
    body: JSON.stringify({ email, password }),
  });
  if (response.status !== 201) {
    throw new Error(`register failed: ${response.status}`);
  }

  response = await request('/api/auth/login', {
    method: 'POST',
    headers: { Origin: baseUrl },
    body: JSON.stringify({ email, password }),
  });
  if (response.status !== 200) {
    throw new Error(`login failed: ${response.status}`);
  }

  let sawRateLimit = false;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    response = await request('/api/auth/login', {
      method: 'POST',
      headers: { Origin: baseUrl },
      body: JSON.stringify({ email, password: 'WrongPassword123!' }),
    });
    if (response.status === 429) {
      sawRateLimit = true;
      break;
    }
  }

  response = await request('/api/urls', {
    method: 'POST',
    headers: { Origin: baseUrl },
    body: JSON.stringify({
      url: 'https://example.com/smoke',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }),
  });
  if (response.status !== 201) {
    throw new Error(`create failed: ${response.status}`);
  }
  const shortId = response.body.shortId;

  response = await request(`/${shortId}`);
  if (response.status !== 302) {
    throw new Error(`redirect failed: ${response.status}`);
  }

  response = await request(`/api/urls/${encodeURIComponent(shortId)}/analytics?range=7d`);
  if (response.status !== 200) {
    throw new Error(`analytics failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  const expiresAt = Date.now() + 3000;
  response = await request(`/api/urls/${encodeURIComponent(shortId)}`, {
    method: 'PATCH',
    headers: { Origin: baseUrl },
    body: JSON.stringify({ expiresAt: new Date(expiresAt).toISOString() }),
  });
  if (response.status !== 200) {
    throw new Error(`expiry patch failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  await new Promise((resolve) => setTimeout(resolve, expiresAt - Date.now() + 500));
  response = await request(`/${shortId}`);
  if (response.status !== 410) {
    throw new Error(`expired redirect failed: ${response.status}`);
  }

  response = await request(`/api/urls/${encodeURIComponent(shortId)}`, {
    method: 'DELETE',
    headers: { Origin: baseUrl },
    body: JSON.stringify({}),
  });
  if (response.status !== 200) {
    throw new Error(`delete failed: ${response.status}`);
  }

  console.log(JSON.stringify({
    health: health.status,
    register: 201,
    login: 200,
    create: 201,
    redirect: 302,
    analytics: 200,
    expiryRedirect: 410,
    rateLimit: sawRateLimit ? 429 : 'not-triggered',
    delete: 200,
  }));
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
