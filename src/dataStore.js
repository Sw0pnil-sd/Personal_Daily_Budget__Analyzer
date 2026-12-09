const { DatabaseSync } = require('node:sqlite');
const { Budget, FixedExpense, Transaction } = require('./models');

function createDataStore(path = ':memory:') {
  const db = new DatabaseSync(path);

  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT
    );

    CREATE TABLE IF NOT EXISTS budgets (
      user_id INTEGER PRIMARY KEY,
      monthly_income REAL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS fixed_expenses (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('imported', 'manual')),
      excluded INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    INSERT OR IGNORE INTO users (id, username, password_hash)
    VALUES (1, 'demo', NULL);
  `);

  function getMonthlyIncome(userId) {
    const row = db.prepare(
      'SELECT monthly_income FROM budgets WHERE user_id = ?'
    ).get(userId);
    return row ? row.monthly_income : null;
  }

  function setMonthlyIncome(userId, amount) {
    db.prepare(`
      INSERT INTO budgets (user_id, monthly_income)
      VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET monthly_income = excluded.monthly_income
    `).run(userId, amount);
  }

  function loadBudget(userId) {
    const fixedRows = db.prepare(
      'SELECT id, name, amount FROM fixed_expenses WHERE user_id = ?'
    ).all(userId);
    const transactionRows = db.prepare(
      'SELECT id, date, description, amount, category, excluded FROM transactions WHERE user_id = ?'
    ).all(userId);

    return new Budget(
      getMonthlyIncome(userId),
      fixedRows.map(row => new FixedExpense(row.name, row.amount, row.id)),
      transactionRows.map(row => new Transaction({
        id: row.id,
        date: row.date,
        description: row.description,
        amount: row.amount,
        category: row.category,
        excluded: row.excluded === 1,
      }))
    );
  }

  function getTransactions(userId) {
    return db.prepare(`
      SELECT id, date, description, amount, category, source, excluded
      FROM transactions
      WHERE user_id = ?
      ORDER BY id
    `).all(userId).map(row => ({
      id: row.id,
      date: row.date,
      description: row.description,
      amount: row.amount,
      category: row.category,
      source: row.source,
      excluded: row.excluded === 1,
    }));
  }

  function saveImportedTransactions(userId, transactions) {
    db.exec('BEGIN');
    try {
      const insert = db.prepare(`
        INSERT INTO transactions
          (user_id, date, description, amount, category, source, excluded)
        VALUES (?, ?, ?, ?, ?, 'imported', 0)
      `);
      const saved = [];

      for (const transaction of transactions) {
        const result = insert.run(
          userId,
          transaction.getDate(),
          transaction.getDescription(),
          transaction.getAmount(),
          transaction.getCategory()
        );
        const id = Number(result.lastInsertRowid);
        saved.push(new Transaction({
          id,
          date: transaction.getDate(),
          description: transaction.getDescription(),
          amount: transaction.getAmount(),
          category: transaction.getCategory(),
          excluded: false,
        }));
      }

      db.exec('COMMIT');
      return saved;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function getTransaction(userId, transactionId) {
    const row = db.prepare(`
      SELECT id, date, description, amount, category, source, excluded
      FROM transactions
      WHERE id = ? AND user_id = ?
    `).get(transactionId, userId);
    if (!row) return null;
    return {
      id: row.id,
      date: row.date,
      description: row.description,
      amount: row.amount,
      category: row.category,
      source: row.source,
      excluded: row.excluded === 1,
    };
  }

  function setTransactionExclusion(userId, transactionId, excluded) {
    const result = db.prepare(`
      UPDATE transactions
      SET excluded = ?
      WHERE id = ? AND user_id = ? AND source = 'imported'
    `).run(excluded ? 1 : 0, transactionId, userId);
    if (result.changes !== 1) return null;
    return getTransaction(userId, transactionId);
  }

  function close() {
    db.close();
  }

  return {
    db,
    getMonthlyIncome,
    setMonthlyIncome,
    loadBudget,
    getTransactions,
    saveImportedTransactions,
    getTransaction,
    setTransactionExclusion,
    close,
  };
}

module.exports = { createDataStore };
