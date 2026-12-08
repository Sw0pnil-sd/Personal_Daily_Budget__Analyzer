const { Budget, FixedExpense, Transaction } = require('../src/models');
const BudgetCalculator = require('../src/budgetCalculator');

function makeBudget(income, fixed = [], txs = []) {
  return new Budget(
    income,
    fixed.map(([name, amount]) => new FixedExpense(name, amount)),
    txs.map(t => new Transaction(t))
  );
}

const OCT_20 = new Date(2026, 9, 20); // 31-day month, 12 days left including today

describe('BudgetCalculator.getRemainingSpendableIncome (REQ-16, REQ-17)', () => {
  test('TC-07 REQ-17: income 1400, rent 1000 and debits 100 and 88 leave 212', () => {
    // Arrange
    const budget = makeBudget(1400, [['Rent', 1000]], [
      { date: '2026-10-05', description: 'Store', amount: -100 },
      { date: '2026-10-12', description: 'Gas', amount: -88 },
    ]);
    const calc = new BudgetCalculator(budget);
    // Act
    const result = calc.getRemainingSpendableIncome(OCT_20);
    // Assert
    expect(result).toBeCloseTo(212, 2);
  });

  test('TC-06 REQ-16: an excluded transaction does not change the remaining income', () => {
    // Arrange
    const budget = makeBudget(1400, [['Rent', 1000]], [
      { date: '2026-10-05', amount: -50, excluded: true },
    ]);
    // Act
    const result = new BudgetCalculator(budget).getRemainingSpendableIncome(OCT_20);
    // Assert
    expect(result).toBeCloseTo(400, 2);
  });

  test('credits are not counted as income or spending', () => {
    // Arrange
    const budget = makeBudget(1400, [['Rent', 1000]], [{ date: '2026-10-05', amount: 200 }]);
    // Act
    const result = new BudgetCalculator(budget).getRemainingSpendableIncome(OCT_20);
    // Assert
    expect(result).toBeCloseTo(400, 2);
  });

  test('transactions from other months are ignored', () => {
    // Arrange
    const budget = makeBudget(1000, [], [
      { date: '2026-09-30', amount: -100 },
      { date: '2026-11-01', amount: -100 },
    ]);
    // Act
    const result = new BudgetCalculator(budget).getRemainingSpendableIncome(OCT_20);
    // Assert
    expect(result).toBeCloseTo(1000, 2);
  });

  test('negative remaining income is returned, not rejected (UC-2 alternative flow)', () => {
    // Arrange
    const budget = makeBudget(500, [['Rent', 800]]);
    // Act
    const result = new BudgetCalculator(budget).getRemainingSpendableIncome(OCT_20);
    // Assert
    expect(result).toBeCloseTo(-300, 2);
  });
});

describe('BudgetCalculator.getDaysRemaining boundaries (REQ-18)', () => {
  // Table-driven boundary test: [description, year, monthIndex, day, expectedDaysRemaining]
  test.each([
    ['first day of a 31-day month', 2026, 0, 1, 31],
    ['last day of a 31-day month', 2026, 0, 31, 1],
    ['first day of a 30-day month', 2026, 10, 1, 30],
    ['last day of a 30-day month', 2026, 10, 30, 1],
    ['last day of Feb (non-leap)', 2026, 1, 28, 1],
    ['last day of Feb (leap year)', 2028, 1, 29, 1],
    ['first day of Feb (leap year)', 2028, 1, 1, 29],
    ['mid-month (Oct 20)', 2026, 9, 20, 12],
  ])('%s', (_label, year, monthIndex, day, expected) => {
    // Arrange
    const calc = new BudgetCalculator(makeBudget(0));
    const today = new Date(year, monthIndex, day);
    // Act
    const result = calc.getDaysRemaining(today);
    // Assert
    expect(result).toBe(expected);
  });
});

describe('BudgetCalculator.getDailyRecommendation (REQ-18)', () => {
  test('TC-08 REQ-18: 212 remaining on Oct 20 gives about 17.67 (12 days, counting today)', () => {
    // Arrange
    const budget = makeBudget(1400, [['Rent', 1000]], [{ date: '2026-10-05', amount: -188 }]);
    // Act
    const result = new BudgetCalculator(budget).getDailyRecommendation(OCT_20);
    // Assert
    expect(result).toBeCloseTo(17.6667, 4);
  });

  test('on the last day the full remaining amount is the recommendation (no divide by zero)', () => {
    // Arrange
    const budget = makeBudget(1400, [['Rent', 1000]], [{ date: '2026-10-05', amount: -188 }]);
    // Act
    const result = new BudgetCalculator(budget).getDailyRecommendation(new Date(2026, 9, 31));
    // Assert
    expect(result).toBeCloseTo(212, 2);
  });

  test('negative remaining gives a negative recommendation', () => {
    // Arrange
    const budget = makeBudget(500, [['Rent', 800]]); // remaining -300, 12 days
    // Act
    const result = new BudgetCalculator(budget).getDailyRecommendation(OCT_20);
    // Assert
    expect(result).toBeCloseTo(-25, 2);
  });
});

describe('BudgetCalculator negative tests', () => {
  test('constructor rejects a missing budget', () => {
    // Arrange / Act / Assert
    expect(() => new BudgetCalculator(undefined)).toThrow(TypeError);
  });

  test('constructor rejects a non-Budget object', () => {
    // Arrange / Act / Assert
    expect(() => new BudgetCalculator({ monthlyIncome: 100 })).toThrow(TypeError);
  });

  test('an invalid date is rejected', () => {
    // Arrange
    const calc = new BudgetCalculator(makeBudget(100));
    // Act
    const run = () => calc.getDaysRemaining('not a date');
    // Assert
    expect(run).toThrow(TypeError);
  });
});

// White-box branch tests for section 4: one test forces each labeled branch.
describe('BudgetCalculator.resolveToday white-box branches', () => {
  test('B1: no date given returns the current date', () => {
    // Arrange
    const before = Date.now();
    // Act
    const result = BudgetCalculator.resolveToday();
    // Assert
    expect(result).toBeInstanceOf(Date);
    expect(result.getTime()).toBeGreaterThanOrEqual(before);
    expect(result.getTime()).toBeLessThanOrEqual(Date.now());
  });

  test('B2a: a value that is not a Date throws TypeError', () => {
    // Arrange
    const notADate = 'not a date';
    // Act
    const run = () => BudgetCalculator.resolveToday(notADate);
    // Assert
    expect(run).toThrow(TypeError);
  });

  test('B2b: an invalid Date object throws TypeError', () => {
    // Arrange
    const invalidDate = new Date('invalid');
    // Act
    const run = () => BudgetCalculator.resolveToday(invalidDate);
    // Assert
    expect(run).toThrow(TypeError);
  });

  test('B3: a valid Date is returned unchanged', () => {
    // Arrange
    const valid = new Date(2026, 9, 20);
    // Act
    const result = BudgetCalculator.resolveToday(valid);
    // Assert
    expect(result).toBe(valid);
  });
});
