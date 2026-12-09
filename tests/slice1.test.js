const { CATEGORIES, categorize } = require('../src/categorizer');
const { createDataStore } = require('../src/dataStore');
const ExpenseTracker = require('../src/expenseTracker');
const { StatementImportProcessor, ImportError } = require('../src/statementImportProcessor');
const BudgetSetupManager = require('../src/budgetSetupManager');
const { Transaction } = require('../src/models');
const { createApp } = require('../src/server');
const { installTestSession } = require('./httpSessionHelper');

function closeStore(store) {
  if (store && typeof store.close === 'function') store.close();
}

describe('AC-U3 and AC-U5 categorizer', () => {
  test('CATEGORIES AC-U3: categories are in required order', () => {
    // Arrange
    const expected = ['Housing', 'Groceries', 'Dining', 'Transportation', 'Entertainment', 'Utilities', 'Other'];
    // Act / Assert
    expect(CATEGORIES).toEqual(expected);
  });

  test.each([
    ['SHELL OIL 123', 'Transportation'],
    ['walmart supercenter', 'Groceries'],
    ['RENT PAYMENT DEC', 'Housing'],
    ['Shell station coffee', 'Dining'],
    ['Current account fee', 'Other'],
    ['', 'Other'],
  ])('AC-U3/AC-U5 categorize(%p)', (description, expected) => {
    // Arrange / Act
    const result = categorize(description);
    // Assert
    expect(result).toBe(expected);
  });
});

describe('Slice 1 in-memory data store and import', () => {
  test('AC-U1: valid statement saves and lists both transactions with categories', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const tracker = new ExpenseTracker(store);
    const processor = new StatementImportProcessor(tracker);
    const csv = 'Date,Description,Amount\n2026-12-05,SHELL OIL 123,-30\n2026-12-06,Direct Deposit,200';
    // Act
    const result = processor.uploadStatement('statement.csv', csv, 1);
    // Assert
    expect(result).toHaveLength(2);
    expect(store.getTransactions(1)).toHaveLength(2);
    expect(result[0].getCategory()).toBe('Transportation');
    expect(result[0].getAmount()).toBe(-30);
    expect(store.getTransactions(1)[1].category).toBe('Other');
    closeStore(store);
  });

  test('AC-U2: invalid statement leaves existing financial data unchanged', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const tracker = new ExpenseTracker(store);
    const processor = new StatementImportProcessor(tracker);
    processor.uploadStatement(
      'first.csv',
      'Date,Description,Amount\n2026-12-05,Walmart,-10',
      1
    );
    // Act
    let error;
    try {
      processor.uploadStatement(
        'bad.csv',
        'Date,Description,Amount\n2026-12-05,Good,-5\n2026-02-30,Bad,-1',
        1
      );
    } catch (caught) {
      error = caught;
    }
    // Assert
    expect(error).toBeInstanceOf(ImportError);
    expect(error.message).toContain('invalid date');
    expect(store.getTransactions(1)).toHaveLength(1);
    closeStore(store);
  });

  test('AC-U2: unsupported PDF is rejected before saving', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const processor = new StatementImportProcessor(new ExpenseTracker(store));
    // Act
    const run = () => processor.uploadStatement('statement.pdf', 'Date,Description,Amount', 1);
    // Assert
    expect(run).toThrow(ImportError);
    expect(run).toThrow('Unsupported file type');
    expect(store.getTransactions(1)).toHaveLength(0);
    closeStore(store);
  });

  test('saveImportedTransactions rolls back every row when saving fails', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const first = new Transaction({
      date: '2026-12-05',
      description: 'First',
      amount: -5,
      category: 'Other',
    });
    const failing = {
      getDate: () => { throw new Error('forced save failure'); },
    };
    // Act
    const run = () => store.saveImportedTransactions(1, [first, failing]);
    // Assert
    expect(run).toThrow('forced save failure');
    expect(store.getTransactions(1)).toHaveLength(0);
    closeStore(store);
  });

  test('AC-U4: exclude and restore imported transaction changes stored state', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const tracker = new ExpenseTracker(store);
    const processor = new StatementImportProcessor(tracker);
    const setup = new BudgetSetupManager(store);
    setup.setMonthlyIncome(1, 1000);
    const imported = processor.uploadStatement(
      'statement.csv',
      'Date,Description,Amount\n2026-12-05,Walmart,-100',
      1
    )[0];
    // Act
    const excluded = tracker.markAsRecorded(1, imported.getId(), true);
    // Assert
    expect(store.getTransactions(1)[0].excluded).toBe(true);
    expect(store.loadBudget(1).getTransactions()[0].isExcluded()).toBe(true);
    // Act
    tracker.markAsRecorded(1, imported.getId(), false);
    // Assert
    expect(store.getTransactions(1)[0].excluded).toBe(false);
    expect(store.loadBudget(1).getTransactions()[0].isExcluded()).toBe(false);
    expect(excluded.isExcluded()).toBe(true);
    closeStore(store);
  });

  test('income is separate: NULL is unset and zero is valid', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const setup = new BudgetSetupManager(store);
    // Act / Assert
    expect(store.getMonthlyIncome(1)).toBeNull();
    setup.setMonthlyIncome(1, 0);
    expect(store.getMonthlyIncome(1)).toBe(0);
    closeStore(store);
  });

  test('exclusion rejects a manual or foreign transaction', () => {
    // Arrange
    const store = createDataStore(':memory:');
    const tracker = new ExpenseTracker(store);
    store.db.prepare(`
      INSERT INTO transactions
        (user_id, date, description, amount, category, source, excluded)
      VALUES (?, ?, ?, ?, ?, 'manual', 0)
    `).run(1, '2026-12-05', 'Cash', -10, 'Other');
    const id = Number(store.db.prepare('SELECT id FROM transactions').get().id);
    // Act
    const run = () => tracker.markAsRecorded(1, id, true);
    // Assert
    expect(run).toThrow('Transaction not found or not imported');
    closeStore(store);
  });
});

describe('Slice 1 HTTP endpoints', () => {
  let store;
  let server;
  let baseUrl;
  let restoreFetch;

  beforeAll(async () => {
    store = createDataStore(':memory:');
    const app = createApp({ dataStore: store });
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    restoreFetch = await installTestSession(baseUrl, 'slice1');
  });

  afterAll(async () => {
    restoreFetch();
    await new Promise(resolve => server.close(resolve));
    closeStore(store);
  });

  test('PUT income and recommendation use zero and unset income correctly', async () => {
    // Arrange
    const unsetResponse = await fetch(`${baseUrl}/api/budget/daily-recommendation`);
    // Act
    const unset = await unsetResponse.json();
    // Assert
    expect(unset.incomeSet).toBe(false);
    expect(unset.dailyRecommendation).toBeNull();

    // Arrange / Act
    const setResponse = await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 0 }),
    });
    const set = await setResponse.json();
    // Assert
    expect(setResponse.status).toBe(200);
    expect(set.monthlyIncome).toBe(0);
  });

  test('AC-U1 and AC-U5: POST statement saves categorized and Other transactions', async () => {
    // Arrange
    const csv = 'Date,Description,Amount\n2026-12-05,Walmart Supercenter,-45.20\n2026-12-06,Current account fee,-3';
    // Act
    const response = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'statement.csv', text: csv }),
    });
    const body = await response.json();
    // Assert
    expect(response.status).toBe(200);
    expect(body.transactions).toHaveLength(2);
    expect(body.transactions[0].category).toBe('Groceries');
    expect(body.transactions[1].category).toBe('Other');
  });

  test('AC-U2: invalid POST returns 400 and does not add transactions', async () => {
    // Arrange
    const before = await (await fetch(`${baseUrl}/api/transactions`)).json();
    // Act
    const response = await fetch(`${baseUrl}/api/statement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'statement.csv',
        text: 'Date,Description,Amount\n2026-02-30,Bad,-1',
      }),
    });
    const body = await response.json();
    const after = await (await fetch(`${baseUrl}/api/transactions`)).json();
    // Assert
    expect(response.status).toBe(400);
    expect(body.error).toContain('invalid date');
    expect(after.transactions).toHaveLength(before.transactions.length);
  });

  test('AC-U4: recommendation recalculates after exclude and restore', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 1000 }),
    });
    const imported = await (await fetch(`${baseUrl}/api/transactions`)).json();
    const transaction = imported.transactions[0];
    const before = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Act
    await fetch(`${baseUrl}/api/transactions/${transaction.id}/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: true }),
    });
    const excluded = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();
    // Assert
    expect(excluded.remainingSpendableIncome).toBeGreaterThan(before.remainingSpendableIncome);

    // Act
    await fetch(`${baseUrl}/api/transactions/${transaction.id}/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: false }),
    });
    const restored = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();
    // Assert
    expect(restored.remainingSpendableIncome).toBe(before.remainingSpendableIncome);
  });

  test('exclusion rejects a missing or invalid transaction', async () => {
    // Arrange / Act
    const response = await fetch(`${baseUrl}/api/transactions/99999/exclusion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ excluded: true }),
    });
    // Assert
    expect(response.status).toBe(404);
  });
});
