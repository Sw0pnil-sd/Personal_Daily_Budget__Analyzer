const { Transaction } = require('./models');
const { CATEGORIES } = require('./categorizer');
const { isRealDate } = require('./statementImportProcessor');

class ExpenseTracker {
  constructor(dataStore) {
    this.dataStore = dataStore;
  }

  saveImportedTransactions(userId, transactions) {
    if (!Array.isArray(transactions)) {
      throw new TypeError('transactions must be an array');
    }
    const saved = this.dataStore.saveImportedTransactions(userId, transactions);
    return saved.map(transaction => {
      transaction.source = 'imported';
      return transaction;
    });
  }

  markAsRecorded(userId, transactionId, excluded) {
    if (typeof excluded !== 'boolean') {
      throw new TypeError('excluded must be a boolean');
    }

    const current = this.dataStore.getTransaction(userId, transactionId);
    if (!current || current.source !== 'imported') {
      throw new Error('Transaction not found or not imported');
    }

    const updated = this.dataStore.setTransactionExclusion(userId, transactionId, excluded);
    if (!updated) {
      throw new Error('Transaction not found or not imported');
    }

    const transaction = new Transaction({
      id: updated.id,
      date: updated.date,
      description: updated.description,
      amount: updated.amount,
      category: updated.category,
      excluded: updated.excluded,
    });
    transaction.source = 'imported';
    return transaction;
  }

  recordExpense(userId, expense) {
    if (!expense || typeof expense !== 'object') {
      throw new TypeError('Expense data is required');
    }
    if (!isRealDate(expense.date)) {
      throw new RangeError('Invalid date');
    }
    if (typeof expense.description !== 'string' || expense.description.trim() === '') {
      throw new TypeError('Description is required');
    }
    if (typeof expense.amount !== 'number' || !Number.isFinite(expense.amount)) {
      throw new TypeError('Amount must be a number');
    }
    if (expense.amount <= 0) {
      throw new RangeError('Amount must be greater than 0');
    }
    if (Math.abs(expense.amount * 100 - Math.round(expense.amount * 100)) > 1e-9) {
      throw new RangeError('Amount must have at most 2 decimals');
    }
    if (!CATEGORIES.includes(expense.category)) {
      throw new RangeError('Invalid category');
    }

    return this.dataStore.saveManualExpense(userId, {
      date: expense.date,
      description: expense.description.trim(),
      amount: -(expense.amount + 0),
      category: expense.category,
    });
  }

  deleteManualExpense(userId, id) {
    const current = this.dataStore.getTransaction(userId, id);
    if (!current || current.source !== 'manual') {
      const error = new Error('Manual expense not found');
      error.statusCode = 404;
      throw error;
    }
    const deleted = this.dataStore.deleteManualExpense(userId, id);
    if (!deleted) {
      const error = new Error('Manual expense not found');
      error.statusCode = 404;
      throw error;
    }
  }
}

module.exports = ExpenseTracker;
