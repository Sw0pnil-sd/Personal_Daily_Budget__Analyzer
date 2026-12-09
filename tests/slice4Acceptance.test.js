const { createDataStore } = require('../src/dataStore');
const { createApp } = require('../src/server');
const ExpenseTracker = require('../src/expenseTracker');
const { installTestSession } = require('./httpSessionHelper');

describe('Slice 4 manual expense acceptance criteria', () => {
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
    restoreFetch = await installTestSession(baseUrl, 'slice4');
  });

  afterEach(async () => {
    restoreFetch();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  test('AC-M1: recording Dinner 30.00 Dining this month adds 30 to Dining and lowers recommendation', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100 }),
    });
    const beforeTotals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const beforeRecommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Act
    const response = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        description: 'Dinner',
        amount: 30,
        category: 'Dining',
      }),
    });
    const expense = await response.json();
    const afterTotals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const afterRecommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(response.status).toBe(201);
    expect(expense).toMatchObject({
      date,
      description: 'Dinner',
      amount: -30,
      category: 'Dining',
      source: 'manual',
      excluded: false,
    });
    expect(afterTotals.otherExpenses).toContainEqual({ category: 'Dining', total: 30 });
    expect(afterTotals.totalSpending).toBeCloseTo(beforeTotals.totalSpending + 30, 2);
    expect(afterRecommendation.remainingSpendableIncome)
      .toBeCloseTo(beforeRecommendation.remainingSpendableIncome - 30, 2);
  });

  test('AC-M2: deleting a manual expense restores totals and recommendation', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100 }),
    });
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const created = await (await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        description: 'Dinner',
        amount: 30,
        category: 'Dining',
      }),
    })).json();
    const beforeDeleteTotals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const beforeDeleteRecommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Act
    const deleteResponse = await fetch(`${baseUrl}/api/expenses/${created.id}`, {
      method: 'DELETE',
    });
    const afterDeleteTotals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const afterDeleteRecommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(deleteResponse.status).toBe(204);
    expect(afterDeleteTotals.totalSpending).toBe(beforeDeleteTotals.totalSpending - 30);
    expect(afterDeleteTotals.otherExpenses).not.toContainEqual({ category: 'Dining', total: 30 });
    expect(afterDeleteRecommendation.remainingSpendableIncome)
      .toBeCloseTo(beforeDeleteRecommendation.remainingSpendableIncome + 30, 2);
  });

  test.each([
    ['0', { date: '2026-12-09', description: 'Dinner', amount: 0, category: 'Dining' }, 'Amount'],
    ['-5', { date: '2026-12-09', description: 'Dinner', amount: -5, category: 'Dining' }, 'Amount'],
    ['abc', { date: '2026-12-09', description: 'Dinner', amount: 'abc', category: 'Dining' }, 'Amount'],
    ['1.234', { date: '2026-12-09', description: 'Dinner', amount: 1.234, category: 'Dining' }, 'Amount'],
    ['blank description', { date: '2026-12-09', description: '   ', amount: 30, category: 'Dining' }, 'Description'],
    ['invalid date', { date: '2026-02-30', description: 'Dinner', amount: 30, category: 'Dining' }, 'date'],
    ['invalid category', { date: '2026-12-09', description: 'Dinner', amount: 30, category: 'Food' }, 'category'],
  ])('AC-M3: %s is rejected with a field-specific error and nothing is saved', async (_label, input, fieldFragment) => {
    // Arrange
    // Act
    const response = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await response.json();
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();

    // Assert
    expect(response.status).toBe(400);
    expect(body.error).toContain(fieldFragment);
    expect(transactions.transactions).toHaveLength(0);
  });

  test('AC-M4: a manual expense dated last month is saved but not counted', async () => {
    // Arrange
    const now = new Date();
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const date = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}-15`;
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 100 }),
    });

    // Act
    const response = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date,
        description: 'Past dinner',
        amount: 30,
        category: 'Dining',
      }),
    });
    const expense = await response.json();
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();
    const totals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();

    // Assert
    expect(response.status).toBe(201);
    expect(expense.source).toBe('manual');
    expect(expense.amount).toBe(-30);
    expect(transactions.transactions).toHaveLength(1);
    expect(transactions.transactions[0]).toMatchObject({
      date,
      description: 'Past dinner',
      source: 'manual',
      excluded: false,
    });
    expect(totals.otherExpenses).not.toContainEqual({ category: 'Dining', total: 30 });
  });

  test('AC-M5: transactions API identifies manual and imported sources and rejects cross-source actions', async () => {
    // Arrange
    const manualResponse = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: '2026-12-09',
        description: 'Dinner',
        amount: 30,
        category: 'Dining',
      }),
    });
    const manual = await manualResponse.json();

    const importedResponse = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'statement.csv',
        text: 'Date,Description,Amount\n2026-12-09,SHELL OIL 123,-20',
      }),
    });
    expect(importedResponse.status).toBe(200);

    // Act
    const transactions = await (await fetch(`${baseUrl}/api/transactions`)).json();
    const deleteImportedResponse = await fetch(
      `${baseUrl}/api/expenses/${transactions.transactions.find(transaction => transaction.source === 'imported').id}`,
      { method: 'DELETE' }
    );
    const excludeManualResponse = await fetch(
      `${baseUrl}/api/transactions/${manual.id}/exclusion`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ excluded: true }),
      }
    );
    const after = await (await fetch(`${baseUrl}/api/transactions`)).json();

    // Assert
    expect(transactions.transactions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'manual' }),
        expect.objectContaining({ source: 'imported' }),
      ])
    );
    expect(deleteImportedResponse.status).toBe(404);
    expect(excludeManualResponse.status).toBe(404);
    expect(after.transactions).toHaveLength(2);
  });

  test('Boundary: 0.01 and 1.23 are accepted; 0 and 1.234 are rejected', () => {
    // Arrange
    const tracker = new ExpenseTracker(store);
    const validCase = {
      date: '2026-12-09',
      description: 'Boundary',
      amount: 0.01,
      category: 'Dining',
    };

    // Act / Assert
    expect(tracker.recordExpense(1, validCase).amount).toBe(-0.01);
    expect(tracker.recordExpense(1, { ...validCase, amount: 1.23 }).amount).toBe(-1.23);
    expect(() => tracker.recordExpense(1, { ...validCase, amount: 0 }))
      .toThrow(/Amount/i);
    expect(() => tracker.recordExpense(1, { ...validCase, amount: 1.234 }))
      .toThrow(/Amount/i);
  });
});
