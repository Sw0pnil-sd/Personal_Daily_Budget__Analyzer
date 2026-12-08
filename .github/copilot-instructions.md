# Budget Analyzer spec (read before every change)

Users set monthly income and fixed expenses, import bank statements,
and see spending totals and a daily spending recommendation.
Source of truth: SRS v2.0 and spec.md (REQ-1 to REQ-24, NFR-1 to NFR-5, UC-1, UC-2).

## Stack
- Node.js with CommonJS (require). Server code in src/,
  browser code in public/js/. Jest tests in tests/.
- Web server framework: Express (the only runtime package so far).
  Ask before adding ANY other package (no multer, no supertest, no bcrypt,
  no ORM, no frontend framework).
- Data store: SQLite through Node's built-in `node:sqlite` (DatabaseSync),
  file `budget.db` (git-ignored). Tests use an in-memory database (':memory:').
- Frontend: plain HTML, CSS and JavaScript in public/, served by
  express.static. No build step.

## Architecture rules (do not change)
- Client-server plus layered (3-tier): Budget Interface (browser) ->
  application layer (src/) -> Data Store. No microservices.
- All calculations live in BudgetCalculator. Routes and the browser do no math.
- The API returns raw numbers. The browser formats every amount with
  DailyRecommendationView.formatAmount (NFR-3). Load
  public/js/dailyRecommendationView.js with a <script> tag.
- Only BudgetSetupManager and ExpenseTracker write to the Data Store.
  StatementImportProcessor never touches the database: it calls
  ExpenseTracker.saveImportedTransactions(transactions).
- Routes read data with dataStore.loadBudget(userId), which returns a
  Budget (with FixedExpense and Transaction objects), and pass it to
  new BudgetCalculator(budget).
- Every table has a user_id column from the start. Until the Authentication
  slice exists, all requests use the seeded demo user (id 1). The user id must
  never come from the request body or URL (NFR-5).
- NFR-2: the prototype runs on plain HTTP at http://localhost:3000. Do NOT
  generate certificates or add HTTPS. NFR-2 is a disclosed gap.

## Reuse, don't rewrite (already tested - do not change signatures or behavior)
- src/models.js: Budget(monthlyIncome, fixedExpenses, transactions),
  FixedExpense(name, amount, id), Transaction({id, date, description,
  amount, category, excluded}). Fields are private; use the getters.
- src/statementImportProcessor.js: StatementImportProcessor.parseStatement(
  fileName, text) returns Transaction objects (category 'Other') or throws
  ImportError. Do not edit it; categorize its output afterwards.
- src/budgetCalculator.js: getRemainingSpendableIncome(today),
  getDaysRemaining(today), getDailyRecommendation(today),
  getFixedExpensesTotal(), getOtherExpensesTotal(today). `today` is an
  optional Date. Add new methods; do not change existing ones.
- src/budgetSetupManager.js: BudgetSetupManager.validateMonthlyIncome(amount).
- public/js/dailyRecommendationView.js: DailyRecommendationView.formatAmount(n)
  and displayRecommendation(amount).
- Do not edit or delete existing tests. All existing tests must keep passing.

## Business rules (SRS v2.0)
- Amounts are signed like the CSV: negative = debit (spending),
  positive = credit. Manual expenses (later slice) are stored as debits.
- Spending counts only non-excluded debits dated in the current calendar
  month (server local date). Credits (deposits, refunds) never count as
  income or reduce spending (REQ-17).
- One continuing budget per user: income and fixed expenses carry forward;
  old transactions stay stored but don't count.
- Income may be "not entered" (NULL in the database). Then the API returns
  incomeSet: false and the UI prompts for income instead of showing a
  recommendation (REQ-1). Zero income is valid and different from NULL.
- Negative remaining income and negative recommendations are shown, not
  rejected. Amounts are rounded only for display.
- Importing the same file twice imports the rows twice. There is no automatic
  duplicate detection; the user excludes duplicates manually (REQ-16).

## Data store (src/dataStore.js)
Tables (all with user_id):
- users(id, username UNIQUE, password_hash) - seed id 1, username 'demo'
  with password_hash NULL until the Authentication slice.
- budgets(user_id PRIMARY KEY, monthly_income REAL NULL)
- fixed_expenses(id, user_id, name, amount)
- transactions(id, user_id, date TEXT 'YYYY-MM-DD', description, amount REAL,
  category, source 'imported' | 'manual', excluded INTEGER 0/1)
createDataStore(path) takes ':memory:' in tests and 'budget.db' in server.js.

## NFRs
- NFR-1: totals and recommendation update within 2 s for up to
  500 transactions.
- NFR-2: HTTPS with TLS 1.2+ (not implemented in the localhost prototype).
- NFR-3: amounts show two decimals and a minus sign if negative.
- NFR-4: passwords stored only as salted hashes (Authentication slice).
- NFR-5: users can only access their own data.

## Feature specs
- Slice behavior, rules, acceptance criteria and interfaces are in spec.md.
  Follow it exactly; it is attached to each prompt with #file:spec.md.

## Later slices (add acceptance criteria before building each one)
- Budget setup: fixed expense add/edit/delete (REQ-2, REQ-3, REQ-5).
  Name non-blank, amount >= 0.
- Manual expense entry and deletion (REQ-12): date, description,
  amount > 0 with at most 2 decimals, category chosen from CATEGORIES
  (default Other); stored as a debit with source 'manual'.
- Authentication - LAST slice, not optional (REQ-22 to REQ-24, NFR-4, NFR-5):
  username trimmed, non-empty, unique case-insensitively (store lowercase);
  password at least 8 characters; hash with crypto.scrypt and a random
  16-byte salt; log in automatically after registering; the same error for an
  unknown username or a wrong password; logout ends the session; all /api/budget
  and /api/transactions routes return 401 without a session; the user id comes
  only from the session. Sessions: express-session (pre-approved package).

## Conventions
- Name each test with its AC-ID (or TC-ID). Mark Arrange, Act, Assert.
- Test modules directly with an in-memory data store. Check screens manually.
- Run npx jest --verbose after every change; the existing tests must still pass.
- If this spec doesn't answer a question, ask me. Don't guess.
