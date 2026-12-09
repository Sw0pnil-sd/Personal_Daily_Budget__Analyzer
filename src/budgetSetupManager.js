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

  static validateFixedExpense(name, amount) {
    if (typeof name !== 'string' || name.trim() === '') {
      throw new TypeError('Fixed expense name is required');
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      throw new TypeError('Fixed expense amount must be a number');
    }
    if (amount < 0) {
      throw new RangeError('Fixed expense amount cannot be negative');
    }
    if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-9) {
      throw new RangeError('Fixed expense amount must have at most 2 decimals');
    }
    return { name: name.trim(), amount: amount + 0 };
  }

  addFixedExpense(userId, name, amount) {
    const validated = BudgetSetupManager.validateFixedExpense(name, amount);
    return this.dataStore.addFixedExpense(userId, validated.name, validated.amount);
  }

  updateFixedExpense(userId, id, name, amount) {
    const validated = BudgetSetupManager.validateFixedExpense(name, amount);
    const updated = this.dataStore.updateFixedExpense(
      userId,
      id,
      validated.name,
      validated.amount
    );
    if (!updated) {
      const error = new Error('Fixed expense not found');
      error.statusCode = 404;
      throw error;
    }
    return updated;
  }

  deleteFixedExpense(userId, id) {
    const deleted = this.dataStore.deleteFixedExpense(userId, id);
    if (!deleted) {
      const error = new Error('Fixed expense not found');
      error.statusCode = 404;
      throw error;
    }
  }
}

module.exports = BudgetSetupManager;
