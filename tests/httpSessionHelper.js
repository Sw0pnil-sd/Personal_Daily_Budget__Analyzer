async function installTestSession(baseUrl, username) {
  const originalFetch = globalThis.fetch;
  const uniqueUsername = `${username}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const registerResponse = await originalFetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: uniqueUsername,
      password: 'testpassword',
    }),
  });
  if (!registerResponse.ok) {
    throw new Error(`Test registration failed: ${registerResponse.status}`);
  }

  const setCookie = registerResponse.headers.get('set-cookie');
  if (!setCookie) throw new Error('Test registration did not create a session cookie');
  const cookie = setCookie.split(';', 1)[0];

  globalThis.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : String(input);
    if (!url.startsWith(baseUrl)) return originalFetch(input, init);

    const headers = new Headers(init.headers || {});
    headers.set('cookie', cookie);
    return originalFetch(input, { ...init, headers });
  };

  const user = await registerResponse.clone().json();
  const restore = () => {
    globalThis.fetch = originalFetch;
  };
  restore.userId = user.id;
  return restore;
}

module.exports = { installTestSession };
