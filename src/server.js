const express = require('express');
const path = require('path');
const { createDataStore } = require('./dataStore');
const BudgetSetupManager = require('./budgetSetupManager');
const ExpenseTracker = require('./expenseTracker');
const { StatementImportProcessor, ImportError } = require('./statementImportProcessor');
const BudgetCalculator = require('./budgetCalculator');

const DEMO_USER_ID = 1;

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
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.put('/api/budget/income', (req, res) => {
    try {
      const monthlyIncome = setupManager.setMonthlyIncome(
        DEMO_USER_ID,
        req.body && req.body.amount
      );
      res.json({ monthlyIncome });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get('/api/budget/income', (_req, res) => {
    const monthlyIncome = dataStore.getMonthlyIncome(DEMO_USER_ID);
    res.json({
      incomeSet: monthlyIncome !== null && monthlyIncome !== undefined,
      monthlyIncome: monthlyIncome === null || monthlyIncome === undefined
        ? null
        : monthlyIncome,
    });
  });

  app.get('/api/budget/daily-recommendation', (_req, res) => {
    const budget = dataStore.loadBudget(DEMO_USER_ID);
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

  app.get('/api/budget/spending-totals', (_req, res) => {
    const budget = dataStore.loadBudget(DEMO_USER_ID);
    const calculator = new BudgetCalculator(budget);
    res.json(calculator.getSpendingTotals());
  });

  app.post('/api/statement', (req, res) => {
    try {
      const fileName = req.body && req.body.fileName;
      const text = req.body && req.body.text;
      const transactions = statementProcessor.uploadStatement(
        fileName,
        text,
        DEMO_USER_ID
      );
      res.json({ transactions: transactions.map(transactionToJson) });
    } catch (error) {
      if (error instanceof ImportError) {
        return res.status(400).json({ error: error.message });
      }
      return res.status(400).json({ error: error.message });
    }
  });

  app.get('/api/transactions', (_req, res) => {
    res.json({ transactions: dataStore.getTransactions(DEMO_USER_ID) });
  });

  app.put('/api/transactions/:id/exclusion', (req, res) => {
    const transactionId = Number(req.params.id);
    if (!Number.isInteger(transactionId) || typeof (req.body && req.body.excluded) !== 'boolean') {
      return res.status(400).json({ error: 'excluded must be a boolean' });
    }

    let updated;
    try {
      updated = expenseTracker.markAsRecorded(
        DEMO_USER_ID,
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

module.exports = { createApp, DEMO_USER_ID };
