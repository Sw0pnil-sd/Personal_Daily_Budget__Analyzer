const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const path = require('path');
const { createDataStore } = require('./dataStore');
const BudgetSetupManager = require('./budgetSetupManager');
const ExpenseTracker = require('./expenseTracker');
const { StatementImportProcessor, ImportError } = require('./statementImportProcessor');
const BudgetCalculator = require('./budgetCalculator');
const { CATEGORIES } = require('./categorizer');
const AccountManager = require('./accountManager');

function transactionToJson(transaction) {
  return {
    id: transaction.getId(),
    date: transaction.getDate(),
    description: transaction.getDescription(),
    amount: transaction.getAmount(),
    category: transaction.getCategory(),
    source: transaction.source || 'imported',
    excluded: transaction.isExcluded(),
  };
}

function createApp(options = {}) {
  const dataStore = options.dataStore || createDataStore(options.dataStorePath || 'budget.db');
  const setupManager = new BudgetSetupManager(dataStore);
  const expenseTracker = new ExpenseTracker(dataStore);
  const statementProcessor = new StatementImportProcessor(expenseTracker);
  const accountManager = new AccountManager(dataStore);
  const sessionSecret = options.sessionSecret
    || process.env.SESSION_SECRET
    || crypto.randomBytes(32).toString('hex');
  const app = express();

  app.use(express.json());
  app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: options.secureCookies === true,
    },
  }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  function regenerateSession(req, user) {
    return new Promise((resolve, reject) => {
      req.session.regenerate(error => {
        if (error) return reject(error);
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.save(saveError => {
          if (saveError) return reject(saveError);
          resolve();
        });
      });
    });
  }

  app.post('/api/auth/register', async (req, res) => {
    try {
      const user = accountManager.register(
        req.body && req.body.username,
        req.body && req.body.password
      );
      await regenerateSession(req, user);
      res.status(201).json({ id: user.id, username: user.username });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const user = accountManager.login(
        req.body && req.body.username,
        req.body && req.body.password
      );
      await regenerateSession(req, user);
      res.json({ id: user.id, username: user.username });
    } catch (error) {
      res.status(401).json({ error: 'Invalid username or password' });
    }
  });

  app.get('/api/auth/me', (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const user = dataStore.findUserById(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    res.json({ id: user.id, username: user.username });
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(error => {
      if (error) {
        return res.status(500).json({ error: 'Could not log out' });
      }
      res.clearCookie('connect.sid');
      res.status(204).end();
    });
  });

  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/auth/')) return next();
    if (!req.session.userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const user = dataStore.findUserById(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    req.userId = req.session.userId;
    next();
  });

  app.put('/api/budget/income', (req, res) => {
    try {
      const monthlyIncome = setupManager.setMonthlyIncome(
        req.userId,
        req.body && req.body.amount
      );
      res.json({ monthlyIncome });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get('/api/budget/income', (req, res) => {
    const monthlyIncome = dataStore.getMonthlyIncome(req.userId);
    res.json({
      incomeSet: monthlyIncome !== null && monthlyIncome !== undefined,
      monthlyIncome: monthlyIncome === null || monthlyIncome === undefined
        ? null
        : monthlyIncome,
    });
  });

  app.get('/api/budget/daily-recommendation', (req, res) => {
    const budget = dataStore.loadBudget(req.userId);
    const monthlyIncome = budget.getMonthlyIncome();

    if (monthlyIncome === null || monthlyIncome === undefined) {
      return res.json({
        incomeSet: false,
        dailyRecommendation: null,
        remainingSpendableIncome: null,
        daysRemaining: null,
      });
    }

    const calculator = new BudgetCalculator(budget);
    res.json({
      incomeSet: true,
      dailyRecommendation: calculator.getDailyRecommendation(),
      remainingSpendableIncome: calculator.getRemainingSpendableIncome(),
      daysRemaining: calculator.getDaysRemaining(),
    });
  });

  app.get('/api/budget/spending-totals', (req, res) => {
    const budget = dataStore.loadBudget(req.userId);
    const calculator = new BudgetCalculator(budget);
    res.json(calculator.getSpendingTotals());
  });

  app.get('/api/budget/fixed-expenses', (req, res) => {
    res.json({ fixedExpenses: dataStore.getFixedExpenses(req.userId) });
  });

  app.post('/api/budget/fixed-expenses', (req, res) => {
    try {
      const fixedExpense = setupManager.addFixedExpense(
        req.userId,
        req.body && req.body.name,
        req.body && req.body.amount
      );
      res.status(201).json(fixedExpense);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.put('/api/budget/fixed-expenses/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        return res.status(404).json({ error: 'Fixed expense not found' });
      }
      const fixedExpense = setupManager.updateFixedExpense(
        req.userId,
        id,
        req.body && req.body.name,
        req.body && req.body.amount
      );
      res.json(fixedExpense);
    } catch (error) {
      res.status(error.statusCode || 400).json({ error: error.message });
    }
  });

  app.delete('/api/budget/fixed-expenses/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        return res.status(404).json({ error: 'Fixed expense not found' });
      }
      setupManager.deleteFixedExpense(req.userId, id);
      res.status(204).end();
    } catch (error) {
      res.status(error.statusCode || 400).json({ error: error.message });
    }
  });

  app.get('/api/categories', (req, res) => {
    res.json({ categories: CATEGORIES });
  });

  app.post('/api/expenses', (req, res) => {
    try {
      const expense = expenseTracker.recordExpense(
        req.userId,
        req.body || {}
      );
      res.status(201).json(expense);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete('/api/expenses/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(404).json({ error: 'Manual expense not found' });
    }
    try {
      expenseTracker.deleteManualExpense(req.userId, id);
      res.status(204).end();
    } catch (error) {
      res.status(error.statusCode || 404).json({ error: error.message });
    }
  });

  app.post('/api/statement', (req, res) => {
    try {
      const fileName = req.body && req.body.fileName;
      const text = req.body && req.body.text;
      const transactions = statementProcessor.uploadStatement(
        fileName,
        text,
        req.userId
      );
      res.json({ transactions: transactions.map(transactionToJson) });
    } catch (error) {
      if (error instanceof ImportError) {
        return res.status(400).json({ error: error.message });
      }
      return res.status(400).json({ error: error.message });
    }
  });

  app.get('/api/transactions', (req, res) => {
    res.json({ transactions: dataStore.getTransactions(req.userId) });
  });

  app.put('/api/transactions/:id/exclusion', (req, res) => {
    const transactionId = Number(req.params.id);
    if (!Number.isInteger(transactionId) || typeof (req.body && req.body.excluded) !== 'boolean') {
      return res.status(400).json({ error: 'excluded must be a boolean' });
    }

    let updated;
    try {
      updated = expenseTracker.markAsRecorded(
        req.userId,
        transactionId,
        req.body.excluded
      );
    } catch (_error) {
      return res.status(404).json({ error: 'Transaction not found or not imported' });
    }

    const json = transactionToJson(updated);
    json.source = 'imported';
    res.json(json);
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(3000, () => {
    console.log('Budget Analyzer running at http://localhost:3000');
  });
}

module.exports = { createApp };
