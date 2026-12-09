const { Transaction } = require('./models');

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
}

module.exports = ExpenseTracker;
