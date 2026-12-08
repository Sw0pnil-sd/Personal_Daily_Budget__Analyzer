const { performance } = require('perf_hooks');
const { Budget, FixedExpense, Transaction } = require('../src/models');
const BudgetCalculator = require('../src/budgetCalculator');

// NFR-1 (SRS wording): The system shall update spending summaries and daily spending
// recommendations within 2 seconds of a change in financial data, for budgets containing
// up to 500 transactions.
//
// LIMITATION: this test times ONLY the BudgetCalculator recalculation, in-process.
// It does not include the HTTP request, the database read or browser rendering, which are
// not built or measured yet. A pass here does NOT show that NFR-1 is fully satisfied.

describe('NFR-1 performance (calculation step only)', () => {
  test('TC-09 NFR-1: recalculating with 500 transactions takes under 2000 ms (calculation only)', () => {
    // Arrange: exactly 500 debits in October 2026 (the upper limit named in the SRS)
    const transactions = Array.from({ length: 500 }, (_, i) => new Transaction({
      date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
      description: `Item ${i}`,
      amount: -(1 + (i % 50)),
    }));
    const budget = new Budget(20000, [new FixedExpense('Rent', 1000)], transactions);
    const calc = new BudgetCalculator(budget);
    const today = new Date(2026, 9, 20);
    const runs = 5;
    let slowest = 0;
    let remaining;

    // Act: recalculate remaining income and the daily recommendation, keep the slowest run
    for (let i = 0; i < runs; i++) {
      const start = performance.now();
      remaining = calc.getRemainingSpendableIncome(today);
      calc.getDailyRecommendation(today);
      slowest = Math.max(slowest, performance.now() - start);
    }
    console.log(`NFR-1 TC-09: slowest of ${runs} runs with 500 transactions = ${slowest.toFixed(3)} ms (calculation only)`);

    // Assert: the calculation really used all 500 transactions (10 x sum 1..50 = 12750), and was fast
    expect(remaining).toBeCloseTo(20000 - 1000 - 12750, 2);
    expect(slowest).toBeLessThan(2000);
  });
});
