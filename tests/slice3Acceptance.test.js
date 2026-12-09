const { createDataStore } = require('../src/dataStore');
const BudgetSetupManager = require('../src/budgetSetupManager');
const BudgetCalculator = require('../src/budgetCalculator');
const { createApp } = require('../src/server');
const { installTestSession } = require('./httpSessionHelper');

describe('Slice 3 fixed expense acceptance criteria', () => {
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
    restoreFetch = await installTestSession(baseUrl, 'slice3');
  });

  afterEach(async () => {
    restoreFetch();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  test('AC-F1: adding Rent 1000 lists it and lowers remaining income by 1000', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2000 }),
    });

    // Act
    const addResponse = await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1000 }),
    });
    const added = await addResponse.json();
    const list = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`)).json();
    const totals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const recommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(addResponse.status).toBe(201);
    expect(added).toMatchObject({ name: 'Rent', amount: 1000 });
    expect(list.fixedExpenses).toEqual([
      { id: added.id, name: 'Rent', amount: 1000 },
    ]);
    expect(totals.fixedExpenses).toEqual([{ name: 'Rent', amount: 1000 }]);
    expect(recommendation.remainingSpendableIncome).toBe(1000);
  });

  test('AC-F2: editing Rent to 1100 updates totals and daily recommendation', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2000 }),
    });
    const rent = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1000 }),
    })).json();

    // Act
    const editResponse = await fetch(`${baseUrl}/api/budget/fixed-expenses/${rent.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1100 }),
    });
    const edited = await editResponse.json();
    const totals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const recommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(editResponse.status).toBe(200);
    expect(edited).toEqual({ id: rent.id, name: 'Rent', amount: 1100 });
    expect(totals.fixedExpenses).toEqual([{ name: 'Rent', amount: 1100 }]);
    expect(totals.totalSpending).toBe(1100);
    expect(recommendation.remainingSpendableIncome).toBe(900);
  });

  test('AC-F3: deleting Rent removes it and restores remaining income', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2000 }),
    });
    const rent = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1000 }),
    })).json();

    // Act
    const deleteResponse = await fetch(`${baseUrl}/api/budget/fixed-expenses/${rent.id}`, {
      method: 'DELETE',
    });
    const list = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`)).json();
    const totals = await (await fetch(`${baseUrl}/api/budget/spending-totals`)).json();
    const recommendation = await (await fetch(`${baseUrl}/api/budget/daily-recommendation`)).json();

    // Assert
    expect(deleteResponse.status).toBe(204);
    expect(list.fixedExpenses).toEqual([]);
    expect(totals.fixedExpenses).toEqual([]);
    expect(totals.totalSpending).toBe(0);
    expect(recommendation.remainingSpendableIncome).toBe(2000);
  });

  test('AC-F4: blank name, negative amount, and text amount show errors and save nothing', async () => {
    // Arrange
    const cases = [
      { name: '  ', amount: 100 },
      { name: 'Rent', amount: -1 },
      { name: 'Rent', amount: 'abc' },
    ];

    // Act / Assert
    for (const input of cases) {
      const response = await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.error).toBeTruthy();
    }
    const list = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`)).json();
    expect(list.fixedExpenses).toEqual([]);
  });

  test('AC-F5: amount zero is accepted and listed as 0.00', async () => {
    // Arrange
    // No Arrange setup is needed beyond the in-memory user.

    // Act
    const response = await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  Subscription  ', amount: 0 }),
    });
    const fixedExpense = await response.json();
    const list = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`)).json();

    // Assert
    expect(response.status).toBe(201);
    expect(fixedExpense).toEqual({
      id: expect.any(Number),
      name: 'Subscription',
      amount: 0,
    });
    expect(list.fixedExpenses[0].amount).toBe(0);
  });

  test('fixed expense validation rejects more than 2 decimals and accepts boundaries', () => {
    // Arrange
    // Act / Assert
    expect(BudgetSetupManager.validateFixedExpense('Rent', 0))
      .toEqual({ name: 'Rent', amount: 0 });
    expect(BudgetSetupManager.validateFixedExpense('Rent', 0.01).amount).toBe(0.01);
    expect(() => BudgetSetupManager.validateFixedExpense('Rent', -0.01))
      .toThrow(RangeError);
    expect(() => BudgetSetupManager.validateFixedExpense('  ', 100))
      .toThrow(TypeError);
    expect(() => BudgetSetupManager.validateFixedExpense('Rent', 1.234))
      .toThrow(RangeError);
  });

  test('AC-F2: update and delete of another or missing expense return 404', async () => {
    // Arrange
    // No expense exists for demo user.

    // Act
    const updateResponse = await fetch(`${baseUrl}/api/budget/fixed-expenses/999`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 100 }),
    });
    const deleteResponse = await fetch(`${baseUrl}/api/budget/fixed-expenses/999`, {
      method: 'DELETE',
    });

    // Assert
    expect(updateResponse.status).toBe(404);
    expect(deleteResponse.status).toBe(404);
  });

  test('duplicate names are allowed and remain separate expenses', async () => {
    // Arrange
    // Act
    const first = await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 100 }),
    });
    const second = await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 200 }),
    });
    const list = await (await fetch(`${baseUrl}/api/budget/fixed-expenses`)).json();

    // Assert
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(list.fixedExpenses.map(expense => expense.amount)).toEqual([100, 200]);
  });

  test('fixed expense changes recalculate through BudgetCalculator', async () => {
    // Arrange
    await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2000 }),
    });
    await fetch(`${baseUrl}/api/budget/fixed-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rent', amount: 1000 }),
    });

    // Act
    const budget = store.loadBudget(restoreFetch.userId);
    const calculator = new BudgetCalculator(budget);
    const result = calculator.getSpendingTotals();

    // Assert
    expect(calculator.getRemainingSpendableIncome()).toBe(1000);
    expect(result.fixedExpenses).toEqual([{ name: 'Rent', amount: 1000 }]);
  });
});
