const { Budget } = require('./models');
const { CATEGORIES } = require('./categorizer');

// «control» class. Computes budget figures only: no database, no formatting.
// Every method takes an optional `today` (a Date) so tests can pick any date.
class BudgetCalculator {
  #budget;

  constructor(budget) {
    if (!(budget instanceof Budget)) {
      throw new TypeError('BudgetCalculator requires a Budget');
    }
    this.#budget = budget;
  }

  static resolveToday(today) {
    if (today === undefined) return new Date();                       // B1: no date given, use now
    if (!(today instanceof Date) || Number.isNaN(today.getTime())) {  // B2: not a Date, or an invalid Date
      throw new TypeError('today must be a valid Date');
    }
    return today;                                                     // B3: valid Date
  }

  getEligibleOtherTransactions(today) {
    const d = BudgetCalculator.resolveToday(today);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return this.#budget.getTransactions()
      .filter(t => !t.isExcluded())
      .filter(t => t.getAmount() < 0)
      .filter(t => String(t.getDate()).slice(0, 7) === monthKey);
  }

  // Sum of this month's non-excluded debits, as a positive number (REQ-16, REQ-17).
  // Credits (positive amounts) and other months are ignored.
  getOtherExpensesTotal(today) {
    return this.getEligibleOtherTransactions(today)
      .reduce((sum, t) => sum + -t.getAmount(), 0);
  }

  getFixedExpensesTotal() {
    return this.#budget.getFixedExpenses().reduce((sum, f) => sum + f.getAmount(), 0);
  }

  // REQ-17: income - fixed expenses - other recorded expenses. May be negative.
  getRemainingSpendableIncome(today) {
    return this.#budget.getMonthlyIncome()
      - this.getFixedExpensesTotal()
      - this.getOtherExpensesTotal(today);
  }

  // REQ-18: days left in the month INCLUDING today, so it is never 0.
  getDaysRemaining(today) {
    const d = BudgetCalculator.resolveToday(today);
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return daysInMonth - d.getDate() + 1;
  }

  // REQ-18: remaining spendable income / days remaining. Negative balances pass through (UC-2 alt flow).
  getDailyRecommendation(today) {
    return this.getRemainingSpendableIncome(today) / this.getDaysRemaining(today);
  }

  getSpendingTotals(today) {
    const fixedExpenses = this.#budget.getFixedExpenses()
      .map(expense => ({
        name: expense.getName(),
        amount: expense.getAmount(),
      }));

    const totalsByCategory = new Map();
    for (const transaction of this.getEligibleOtherTransactions(today)) {
      const category = CATEGORIES.includes(transaction.getCategory())
        ? transaction.getCategory()
        : 'Other';
      totalsByCategory.set(
        category,
        (totalsByCategory.get(category) || 0) - transaction.getAmount()
      );
    }

    const otherExpenses = CATEGORIES
      .filter(category => totalsByCategory.has(category))
      .map(category => ({
        category,
        total: totalsByCategory.get(category),
      }))
      .filter(entry => entry.total > 0);

    const otherExpensesTotal = otherExpenses
      .reduce((sum, entry) => sum + entry.total, 0);

    return {
      fixedExpenses,
      otherExpenses,
      totalSpending: this.getFixedExpensesTotal() + otherExpensesTotal,
    };
  }
}

module.exports = BudgetCalculator;
