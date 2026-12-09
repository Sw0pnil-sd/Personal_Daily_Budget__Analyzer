// Budget Setup Manager (IBudgetSetup). For now: input validation only.
// Saving to the Data Store is added later.
class BudgetSetupManager {
  constructor(dataStore) {
    this.dataStore = dataStore;
  }

  // REQ-1: monthly income must be a non-negative finite number.
  static validateMonthlyIncome(amount) {
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      throw new TypeError('Monthly income must be a number');
    }
    if (amount < 0) {
      throw new RangeError('Monthly income cannot be negative');
    }
    return amount + 0; // turns -0 into 0
  }

  setMonthlyIncome(userId, amount) {
    const validated = BudgetSetupManager.validateMonthlyIncome(amount);
    this.dataStore.setMonthlyIncome(userId, validated);
    return validated;
  }
}

module.exports = BudgetSetupManager;
