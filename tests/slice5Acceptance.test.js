const { createDataStore } = require('../src/dataStore');
const { createApp } = require('../src/server');

async function registerSession(baseUrl, username, password = '12345678') {
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await response.json();
  const setCookie = response.headers.get('set-cookie');
  const cookie = setCookie ? setCookie.split(';', 1)[0] : null;
  return { response, body, cookie };
}

function authenticatedFetch(baseUrl, cookie) {
  return (path, options = {}) => {
    const headers = new Headers(options.headers || {});
    if (cookie) headers.set('cookie', cookie);
    return fetch(`${baseUrl}${path}`, { ...options, headers });
  };
}

describe('Slice 5 authentication acceptance criteria', () => {
  let store;
  let server;
  let baseUrl;

  beforeEach(async () => {
    store = createDataStore(':memory:');
    const app = createApp({
      dataStore: store,
      sessionSecret: 'slice5-test-secret',
    });
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  test('AC-A1: registering " Galib " creates galib, logs in, and starts with an empty budget', async () => {
    // Arrange
    // No user or budget exists in the new in-memory store.

    // Act
    const registration = await registerSession(baseUrl, ' Galib ', '12345678');
    const api = authenticatedFetch(baseUrl, registration.cookie);
    const meResponse = await api('/api/auth/me');
    const me = await meResponse.json();
    const incomeResponse = await api('/api/budget/income');
    const income = await incomeResponse.json();
    const totalsResponse = await api('/api/budget/spending-totals');
    const totals = await totalsResponse.json();
    const transactionsResponse = await api('/api/transactions');
    const transactions = await transactionsResponse.json();

    // Assert
    expect(registration.response.status).toBe(201);
    expect(registration.body.username).toBe('galib');
    expect(meResponse.status).toBe(200);
    expect(me.username).toBe('galib');
    expect(income).toEqual({ incomeSet: false, monthlyIncome: null });
    expect(totals.fixedExpenses).toEqual([]);
    expect(totals.otherExpenses).toEqual([]);
    expect(totals.totalSpending).toBe(0);
    expect(transactions.transactions).toEqual([]);
  });

  test('AC-A2: duplicate normalized username, blank username, and 7-character password are rejected; 8-character password is accepted', async () => {
    // Arrange
    const first = await registerSession(baseUrl, 'galib', '12345678');

    // Act
    const duplicate = await registerSession(baseUrl, ' GALIB ', 'abcdefgh');
    const blank = await registerSession(baseUrl, '   ', '12345678');
    const shortPassword = await registerSession(baseUrl, 'swopnil', '1234567');
    const validPassword = await registerSession(baseUrl, 'swopnil', '12345678');

    // Assert
    expect(first.response.status).toBe(201);
    expect(duplicate.response.status).toBe(400);
    expect(blank.response.status).toBe(400);
    expect(shortPassword.response.status).toBe(400);
    expect(validPassword.response.status).toBe(201);
  });

  test('AC-A3: wrong password and unknown username return the same invalid-credentials error', async () => {
    // Arrange
    await registerSession(baseUrl, 'galib', '12345678');

    // Act
    const wrongResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'galib', password: 'wrongpass' }),
    });
    const wrong = await wrongResponse.json();
    const unknownResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'unknown', password: '12345678' }),
    });
    const unknown = await unknownResponse.json();

    // Assert
    expect(wrongResponse.status).toBe(401);
    expect(unknownResponse.status).toBe(401);
    expect(wrong).toEqual({ error: 'Invalid username or password' });
    expect(unknown).toEqual({ error: 'Invalid username or password' });
  });

  test('AC-A4: logout destroys the session and protected routes return 401', async () => {
    // Arrange
    const registration = await registerSession(baseUrl, 'galib', '12345678');
    const api = authenticatedFetch(baseUrl, registration.cookie);

    // Act
    const beforeLogout = await api('/api/budget/income');
    const logoutResponse = await api('/api/auth/logout', { method: 'POST' });
    const afterLogout = await fetch(`${baseUrl}/api/budget/income`);

    // Assert
    expect(beforeLogout.status).toBe(200);
    expect(logoutResponse.status).toBe(204);
    expect(afterLogout.status).toBe(401);
  });

  test('AC-A5: user B cannot see user A data and cannot exclude or delete A rows', async () => {
    // Arrange
    const registrationA = await registerSession(baseUrl, 'usera', '12345678');
    const registrationB = await registerSession(baseUrl, 'userb', '12345678');
    const apiA = authenticatedFetch(baseUrl, registrationA.cookie);
    const apiB = authenticatedFetch(baseUrl, registrationB.cookie);

    await apiA('/api/budget/income', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2000 }),
    });
    await apiA('/api/budget/fixed-expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1000 }),
    });
    await apiA('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: '2026-12-09',
        description: 'Dinner',
        amount: 30,
        category: 'Dining',
      }),
    });
    await apiA('/api/statement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'statement.csv',
        text: 'Date,Description,Amount\n2026-12-09,SHELL OIL 123,-20',
      }),
    });

    const aTransactions = await (await apiA('/api/transactions')).json();
    const manualA = aTransactions.transactions.find(transaction => transaction.source === 'manual');
    const importedA = aTransactions.transactions.find(transaction => transaction.source === 'imported');

    // Act
    const bIncome = await (await apiB('/api/budget/income')).json();
    const bFixed = await (await apiB('/api/budget/fixed-expenses')).json();
    const bTransactions = await (await apiB('/api/transactions')).json();
    const excludeA = await apiB(`/api/transactions/${importedA.id}/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: true }),
    });
    const deleteA = await apiB(`/api/expenses/${manualA.id}`, {
      method: 'DELETE',
    });

    // Assert
    expect(bIncome).toEqual({ incomeSet: false, monthlyIncome: null });
    expect(bFixed.fixedExpenses).toEqual([]);
    expect(bTransactions.transactions).toEqual([]);
    expect(excludeA.status).toBe(404);
    expect(deleteA.status).toBe(404);
  });

  test('AC-A6: password_hash never contains plaintext and same-password users have different hashes', () => {
    // Arrange
    // Direct account creation through the database is not used; both accounts are created through registration.

    // Act
    const accountA = store.findUserByUsername('usera');
    const accountB = store.findUserByUsername('userb');

    // This test creates the two accounts as required.
    let a;
    let b;
    const AccountManager = require('../src/accountManager');
    const manager = new AccountManager(store);
    a = manager.register('usera', '12345678');
    b = manager.register('userb', '12345678');
    const rows = store.db.prepare(
      'SELECT username, password_hash FROM users WHERE username IN (?, ?) ORDER BY username'
    ).all('usera', 'userb');

    // Assert
    expect(rows).toHaveLength(2);
    expect(rows.every(row => !row.password_hash.includes('12345678'))).toBe(true);
    expect(rows.every(row => row.password_hash.startsWith('scrypt$'))).toBe(true);
    expect(rows[0].password_hash).not.toBe(rows[1].password_hash);
    expect(a.id).not.toBe(b.id);
  });
});
