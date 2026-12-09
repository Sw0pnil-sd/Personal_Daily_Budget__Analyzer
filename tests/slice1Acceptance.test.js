const { createDataStore } = require('../src/dataStore');
const { createApp } = require('../src/server');
const { installTestSession } = require('./httpSessionHelper');

describe('Slice 1 acceptance criteria', () => {
  let store;
  let server;
  let baseUrl;
  let restoreFetch;

  beforeEach(async () => {
    store = createDataStore(':memory:');
    const app = createApp({ dataStore: store });
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    restoreFetch = await installTestSession(baseUrl, 'slice1acceptance');
  });

  afterEach(async () => {
    restoreFetch();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  test('AC-U1: a valid two-row CSV is saved and listed with every required field', async () => {
    // Arrange
    const csv = [
      'Date,Description,Amount',
      '2026-12-05,SHELL OIL 123,-30.00',
      '2026-12-06,Direct Deposit,200',
    ].join('\n');

    // Act
    const uploadResponse = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'statement.csv', text: csv }),
    });
    const uploadBody = await uploadResponse.json();
    const listResponse = await fetch(`${baseUrl}/api/transactions`);
    const listBody = await listResponse.json();

    // Assert
    expect(uploadResponse.status).toBe(200);
    expect(uploadBody.transactions).toHaveLength(2);
    expect(listResponse.status).toBe(200);
    expect(listBody.transactions).toHaveLength(2);
    expect(listBody.transactions[0]).toMatchObject({
      date: '2026-12-05',
      description: 'SHELL OIL 123',
      amount: -30,
      category: 'Transportation',
      source: 'imported',
      excluded: false,
    });
    expect(listBody.transactions[1]).toMatchObject({
      date: '2026-12-06',
      description: 'Direct Deposit',
      amount: 200,
      category: 'Other',
      source: 'imported',
      excluded: false,
    });
  });

  test.each([
    ['statement.pdf', 'Date,Description,Amount\n2026-12-05,A,-1', 'Unsupported file type'],
    ['statement.csv', 'Date,Description,Amount\n2026-02-30,Bad,-1', 'invalid date'],
    ['statement.csv', 'Day,Memo,Cost\n2026-12-05,A,-1', 'Invalid header'],
    ['statement.csv', 'Date,Description,Amount\n2026-12-05,A,$5.00', 'invalid amount'],
  ])('AC-U2: %s is rejected and existing transactions remain unchanged', async (fileName, text, errorFragment) => {
    // Arrange
    await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'statement.csv',
        text: 'Date,Description,Amount\n2026-12-05,Existing,-10',
      }),
    });

    // Act
    const response = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, text }),
    });
    const body = await response.json();
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();

    // Assert
    expect(response.status).toBe(400);
    expect(body.error).toContain(errorFragment);
    expect(transactions.transactions).toHaveLength(1);
    expect(transactions.transactions[0].description).toBe('Existing');
  });

  test('AC-U3: a matching description is imported with the first matching category', async () => {
    // Arrange
    const csv = 'Date,Description,Amount\n2026-12-05,Shell station coffee,-12';

    // Act
    const response = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'statement.csv', text: csv }),
    });
    const body = await response.json();
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();

    // Assert
    expect(response.status).toBe(200);
    expect(body.transactions[0].category).toBe('Dining');
    expect(transactions.transactions[0].category).toBe('Dining');
  });

  test('AC-U4: excluding a current-month debit lowers the recommendation and restoring it reloads it', async () => {
    // Arrange
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100 }),
    });
    await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'statement.csv',
        text: `Date,Description,Amount\n${date},Walmart,-20`,
      }),
    });
    const transaction = (await (await fetch(`${baseUrl}/api/transactions`)).json()).transactions[0];

    // Act
    const before = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();
    const excludeResponse = await fetch(`${baseUrl}/api/transactions/${transaction.id}/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: true }),
    });
    const excluded = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Act
    const restoreResponse = await fetch(`${baseUrl}/api/transactions/${transaction.id}/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: false }),
    });
    const restored = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(before.incomeSet).toBe(true);
    expect(before.remainingSpendableIncome).toBe(80);
    expect(excludeResponse.status).toBe(200);
    expect(excluded.remainingSpendableIncome).toBe(100);
    expect(excluded.dailyRecommendation).toBeGreaterThan(before.dailyRecommendation);
    expect(restoreResponse.status).toBe(200);
    expect(restored.remainingSpendableIncome).toBe(80);
    expect(restored.dailyRecommendation).toBe(before.dailyRecommendation);
  });

  test('AC-U5: an unmatched description is saved and listed as Other', async () => {
    // Arrange
    const csv = 'Date,Description,Amount\n2026-12-05,Current account fee,-4';

    // Act
    const response = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'statement.csv', text: csv }),
    });
    const body = await response.json();
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();

    // Assert
    expect(response.status).toBe(200);
    expect(body.transactions[0].category).toBe('Other');
    expect(transactions.transactions).toHaveLength(1);
    expect(transactions.transactions[0]).toMatchObject({
      date: '2026-12-05',
      description: 'Current account fee',
      amount: -4,
      category: 'Other',
      source: 'imported',
      excluded: false,
    });
  });
});
