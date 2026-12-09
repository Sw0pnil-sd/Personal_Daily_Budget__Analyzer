const { Budget, FixedExpense, Transaction } = require('../src/models');
const BudgetCalculator = require('../src/budgetCalculator');
const { createDataStore } = require('../src/dataStore');
const { createApp } = require('../src/server');
const { installTestSession } = require('./httpSessionHelper');

const DEC_20 = new Date(2026, 11, 20);

function makeBudget(fixed = [], transactions = []) {
  return new Budget(
    2000,
    fixed.map(([name, amount]) => new FixedExpense(name, amount)),
    transactions.map(transaction => new Transaction(transaction))
  );
}

describe('Slice 2 AC-T acceptance criteria', () => {
  test('AC-T1: fixed expense Rent is returned individually', () => {
    // Arrange
    const budget = makeBudget([['Rent', 1000]]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.fixedExpenses).toEqual([{ name: 'Rent', amount: 1000 }]);
  });

  test('AC-T2: Groceries debits are grouped as a positive monthly total', () => {
    // Arrange
    const budget = makeBudget([], [
      { date: '2026-12-05', description: 'Walmart', amount: -45.20, category: 'Groceries' },
      { date: '2026-12-10', description: 'Kroger', amount: -30.00, category: 'Groceries' },
    ]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.otherExpenses).toEqual([{ category: 'Groceries', total: 75.2 }]);
  });

  test('AC-T3: a credit and an excluded debit do not change totals', () => {
    // Arrange
    const budget = makeBudget([['Rent', 1000]], [
      { date: '2026-12-05', description: 'Refund', amount: 200, category: 'Other' },
      { date: '2026-12-10', description: 'Excluded purchase', amount: -50, category: 'Groceries', excluded: true },
    ]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.fixedExpenses).toEqual([{ name: 'Rent', amount: 1000 }]);
    expect(result.otherExpenses).toEqual([]);
    expect(result.totalSpending).toBe(1000);
  });

  test('AC-T4: fixed and other spending combine into the total', () => {
    // Arrange
    const budget = makeBudget([['Rent', 1000]], [
      { date: '2026-12-05', description: 'Walmart', amount: -45.20, category: 'Groceries' },
      { date: '2026-12-10', description: 'Kroger', amount: -30.00, category: 'Groceries' },
    ]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.totalSpending).toBeCloseTo(1075.2, 2);
  });

  test('AC-T5: categories are returned in CATEGORIES order', () => {
    // Arrange
    const budget = makeBudget([], [
      { date: '2026-12-01', amount: -10, category: 'Other' },
      { date: '2026-12-02', amount: -20, category: 'Utilities' },
      { date: '2026-12-03', amount: -30, category: 'Entertainment' },
      { date: '2026-12-04', amount: -40, category: 'Transportation' },
      { date: '2026-12-05', amount: -50, category: 'Dining' },
      { date: '2026-12-06', amount: -60, category: 'Groceries' },
      { date: '2026-12-07', amount: -70, category: 'Housing' },
    ]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.otherExpenses.map(expense => expense.category)).toEqual([
      'Housing',
      'Groceries',
      'Dining',
      'Transportation',
      'Entertainment',
      'Utilities',
      'Other',
    ]);
  });

  test('previous-month spending does not contribute to totals', () => {
    // Arrange
    const budget = makeBudget([['Rent', 1000]], [
      { date: '2026-11-30', amount: -40, category: 'Dining' },
    ]);
    const calculator = new BudgetCalculator(budget);

    // Act
    const result = calculator.getSpendingTotals(DEC_20);

    // Assert
    expect(result.otherExpenses).toEqual([]);
    expect(result.totalSpending).toBe(1000);
  });

  test('GET spending-totals returns fixedExpenses in the required shape and raw totals', async () => {
    // Arrange
    const store = createDataStore(':memory:');
    const app = createApp({ dataStore: store });
    const server = await new Promise(resolve => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const restoreFetch = await installTestSession(baseUrl, 'slice2');
    store.db.prepare(
      'INSERT INTO fixed_expenses (user_id, name, amount) VALUES (?, ?, ?)'
    ).run(restoreFetch.userId, 'Rent', 1000);
    store.db.prepare(`
      INSERT INTO transactions
        (user_id, date, description, amount, category, source, excluded)
      VALUES (?, ?, ?, ?, ?, 'imported', 0)
    `).run(restoreFetch.userId, '2026-12-05', 'Walmart', -45.20, 'Groceries');

    // Act
    const response = await fetch(`${baseUrl}/api/budget/spending-totals`);
    const body = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(body.fixedExpenses).toEqual([{ name: 'Rent', amount: 1000 }]);
    expect(body.otherExpenses).toEqual([{ category: 'Groceries', total: 45.2 }]);
    expect(body.totalSpending).toBeCloseTo(1045.2, 2);

    await new Promise(resolve => server.close(resolve));
    restoreFetch();
    store.close();
  });
});
