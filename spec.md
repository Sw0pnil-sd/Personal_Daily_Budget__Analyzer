q# Budget Analyzer · Slices 1 and 2: Upload a bank statement, Spending totals

This is the feature spec for the Vibe Coding Workshop. Attach it in Copilot Chat with
`#file:spec.md`. Project-wide rules (stack, architecture, code to reuse, data store) are in
`.github/copilot-instructions.md`, which Copilot reads automatically.

The spec has two layers:

- **Behavior layer** (human-led): rules, examples, and acceptance criteria.
- **Technical layer** (AI-drafted, human-verified): the interface the code must follow.

---

# Slice 1: Upload a bank statement

## Traceability

| Source | ID | Text |
|---|---|---|
| User story | #3 | As a user, I want to add bank statement transactions so the app can analyze my spending. |
| User story | #4 | As a user, I want transactions to be categorized so I can see where my money is going. |
| SRS | REQ-6 | The system shall allow users to upload CSV bank statement files for transaction processing. |
| SRS | REQ-7 | The system shall reject an invalid, unreadable, or unsupported file in its entirety, display an error message, and leave existing financial data unchanged. |
| SRS | REQ-8 | The system shall extract the date, description, and signed amount of each transaction. |
| SRS | REQ-9 | The system shall automatically assign each imported transaction a category from a defined list; transactions with no matching category shall be assigned Other. |
| SRS | REQ-10 | The system shall save successfully imported transactions for later spending calculations. |
| SRS | REQ-11 | The system shall display the imported transactions, including their assigned categories. |
| SRS | REQ-16 | The system shall allow users to exclude imported transactions from spending calculations and restore them. |
| SRS | REQ-20 | The system shall recalculate the daily spending recommendation when income or expenses change. |
| Use case | UC-1 | Upload Bank Statement |

## Rules (decided by the team)

- **R1.** Only `.csv` files are accepted. The header must be exactly `Date,Description,Amount`, dates are `YYYY-MM-DD`, and amounts have at most 2 decimals with no `$` or commas.
- **R2.** One bad row rejects the whole file. Nothing is saved, and the error message names the row.
- **R3.** A negative amount is a debit (spending). A positive amount is a credit; it is saved and listed but never counts as income or spending.
- **R4.** Categories are matched case-insensitively as substrings of the description. The first matching category in this order wins; no match gives Other:

  | Order | Category | Keywords |
  |---|---|---|
  | 1 | Housing | rent payment, apartment, landlord, property management |
  | 2 | Groceries | walmart, kroger, aldi, grocery |
  | 3 | Dining | restaurant, cafe, coffee, pizza, mcdonald |
  | 4 | Transportation | shell, exxon, gas, uber, lyft |
  | 5 | Entertainment | netflix, spotify, cinema, steam |
  | 6 | Utilities | electric, water, internet, phone |
  | 7 | Other | (no match) |

- **R5.** The user can exclude an imported transaction from totals and restore it. Excluding never deletes it. Only imported transactions can be excluded.
- **R6.** Nothing is excluded automatically. Uploading the same file twice saves the rows twice; the user excludes duplicates, and rent already entered as a fixed expense.
- **R7.** Only transactions dated in the current calendar month (server local date) count toward spending and the recommendation.

## Acceptance criteria

| ID | Given | When | Then |
|----|-------|------|------|
| AC-U1 | a valid CSV with two rows | it is uploaded | both transactions are saved and listed with date, description, amount, and category |
| AC-U2 | `statement.pdf`, or a CSV with the date 2026-02-30 | it is uploaded | parseStatement's error message is shown and nothing is saved (REQ-7) |
| AC-U3 | a row whose description matches a category rule | it is imported | it gets that category (REQ-9) |
| AC-U4 | income is set and a current-month debit has been imported | the user excludes it and the daily recommendation reloads; then restores it | while excluded it no longer counts; after restoring it counts again (REQ-16, REQ-20) |
| AC-U5 | a row that matches no category rule | it is imported | it is saved and listed with the category Other (REQ-9) |

Boundary and partition examples for AC-U3 and AC-U5 (`categorize(description)`):

| Input | Result |
|---|---|
| `categorize("SHELL OIL 123")` | `"Transportation"` |
| `categorize("walmart supercenter")` | `"Groceries"` (case-insensitive) |
| `categorize("RENT PAYMENT DEC")` | `"Housing"` |
| `categorize("Shell station coffee")` | `"Dining"` (Dining comes before Transportation) |
| `categorize("Current account fee")` | `"Other"` (no bare "rent" keyword) |
| `categorize("")` | `"Other"` |

Examples for AC-U2 (all rejected, nothing saved):

| Input | Error message contains |
|---|---|
| `statement.pdf` | `Unsupported file type` |
| row dated `2026-02-30` | `invalid date` |
| `Day,Memo,Cost` header | `Invalid header` |
| amount `$5.00` | `invalid amount` |

## Interface (technical layer: AI-drafted, human-verified)

Reuse `StatementImportProcessor.parseStatement(fileName, text)` unchanged; it already returns
`Transaction` objects (category `"Other"`) or throws `ImportError`.

- `src/categorizer.js`
  - `CATEGORIES` → the 7 names above, in order.
  - `categorize(description) → string`. Pure; no DOM, storage or network.
- `src/statementImportProcessor.js` (add a method, keep `parseStatement` as is)
  - `uploadStatement(fileName, text, userId) → Transaction[]` (IStatementImport). Calls
    `parseStatement`, then `categorize`, then `expenseTracker.saveImportedTransactions`. Throws
    `ImportError` and saves nothing if parsing fails. Never touches the database directly.
- `src/expenseTracker.js` (IExpenseTracking)
  - `saveImportedTransactions(userId, transactions) → Transaction[]` (saved with `id`, `source: "imported"`).
  - `markAsRecorded(userId, transactionId, excluded) → Transaction`. Throws if the transaction
    is not this user's or is not imported.

### Endpoints

| Method | Path | Request | Response | IDs |
|---|---|---|---|---|
| PUT | `/api/budget/income` | `{ amount }` | `{ monthlyIncome }` or 400 `{ error }` | REQ-1, REQ-4 |
| GET | `/api/budget/daily-recommendation` | none | `{ incomeSet, dailyRecommendation, remainingSpendableIncome, daysRemaining }` | REQ-17 to REQ-20 |
| POST | `/api/statement` | `{ fileName, text }` | `{ transactions: [...] }` or 400 `{ error }` | REQ-6 to REQ-11 |
| GET | `/api/transactions` | none | `{ transactions: [...] }` | REQ-11 |
| PUT | `/api/transactions/:id/exclusion` | `{ excluded }` | the updated transaction, or 404 | REQ-16 |

When `incomeSet` is `false`, the other recommendation fields are `null` (REQ-1).

### Data shapes

```js
// A transaction as the API returns it (amounts are raw numbers; the browser formats them)
{ id: 7, date: "2026-12-05", description: "SHELL OIL 123", amount: -30.00,
  category: "Transportation", source: "imported", excluded: false }
```

### Input

- The browser reads the chosen file as text (`FileReader.readAsText`) and POSTs JSON `{ fileName, text }`. No upload package.
- UI code lives in `public/js/app.js`. It calls the API and formats amounts with
  `DailyRecommendationView.formatAmount`; it never re-implements a rule.

---

# Slice 2: Spending totals by category

## Traceability

| Source | ID | Text |
|---|---|---|
| User story | #5 | As a user, I want to see my total monthly spending so I can understand how much I spend. |
| SRS | REQ-13 | The system shall display monthly spending under two groups: Fixed Expenses, listed individually by name, and Other Expenses, grouped by category. |
| SRS | REQ-14 | The system shall calculate total monthly spending by combining fixed expenses and eligible other recorded expenses as defined in REQ-17. |
| SRS | REQ-16 | Excluded transactions do not count. |
| SRS | REQ-17 | Only non-excluded debits dated within the current calendar month count; credits do not. |
| SRS | NFR-3 | Amounts show two decimals and a minus sign if negative. |

## Rules (decided by the team)

- **R1.** Fixed expenses are listed by name, not by category.
- **R2.** Other Expenses are grouped by category and shown as positive totals.
- **R3.** Only categories with spending this month are listed, in the `CATEGORIES` order (Other last).
- **R4.** Total spending = total fixed expenses + total other expenses.
- **R5.** Credits, excluded transactions, and other months never count (same rule as Slice 1, R3, R5 and R7).

## Acceptance criteria

| ID | Given | When | Then |
|----|-------|------|------|
| AC-T1 | rent of 1000 as a fixed expense | totals load | Rent shows 1000.00 under Fixed Expenses |
| AC-T2 | Groceries debits of -45.20 and -30.00 this month | totals load | Groceries shows 75.20 under Other Expenses |
| AC-T3 | a +200 credit and an excluded -50 debit | totals load | no total changes (REQ-16, REQ-17) |
| AC-T4 | 1000 in fixed and 75.20 in other expenses | totals load | total spending shows 1075.20 (NFR-3) |
| AC-T5 | several categories under Other Expenses | totals load | they are listed in this order: Housing, Groceries, Dining, Transportation, Entertainment, Utilities, Other |

Examples for `getSpendingTotals(today)` with `today` = 2026-12-20, rent 1000:

| Transactions | otherExpenses | totalSpending |
|---|---|---|
| none | `[]` | `1000` |
| -45.20 Groceries, -30.00 Groceries | `[{ Groceries, 75.2 }]` | `1075.2` |
| -10 Other, -20 Dining | `[{ Dining, 20 }, { Other, 10 }]` | `1030` |
| +200 credit, -50 excluded | `[]` | `1000` |
| -40 Dining dated 2026-11-30 | `[]` | `1000` |

## Interface (technical layer: AI-drafted, human-verified)

- `BudgetCalculator.getSpendingTotals(today) → { fixedExpenses, otherExpenses, totalSpending }`
  (IBudgetCalculation). Add it to `src/budgetCalculator.js`; reuse the existing filtering and
  totals instead of repeating them. Pure: it reads only the `Budget` it was given.
- `GET /api/budget/spending-totals` returns that object unchanged (REQ-13, REQ-14, REQ-16).

### Data shapes

```js
{
  fixedExpenses: [{ name: "Rent", amount: 1000 }],
  otherExpenses: [{ category: "Groceries", total: 75.2 }],
  totalSpending: 1075.2
}
```

This replaces `fixedExpenses: [{ category, total }]` from the design milestone's endpoint table
(SRS v2.0, REQ-13).

---

# Slice 3: Fixed expenses (budget setup)

## Traceability
| Source | ID | Text |
|---|---|---|
| User story | #2 | As a user, I want to enter fixed monthly expenses so the app can account for required payments. |
| SRS | REQ-2 | Add, edit, and delete fixed monthly expenses, each with a name and a non-negative amount. |
| SRS | REQ-5 | Recalculate spendable income when fixed expenses are added, edited, or deleted. |
| SRS | REQ-15, REQ-20 | Spending totals and the daily recommendation update after these changes. |

## Rules (decided by the team)
- **R1.** The name is required; leading and trailing spaces are trimmed; blank names are rejected.
- **R2.** The amount is a number of 0 or more with at most 2 decimals. Zero is allowed.
- **R3.** Duplicate names are allowed.
- **R4.** Adding a fixed expense never excludes an imported transaction automatically (Slice 1 R6).

## Acceptance criteria
| ID | Given | When | Then |
|----|-------|------|------|
| AC-F1 | income 2000 and no fixed expenses | the user adds Rent 1000 | Rent 1000.00 is listed under Fixed Expenses and remaining income drops by 1000 |
| AC-F2 | Rent 1000 | the user edits it to 1100 | totals and the recommendation reflect 1100 |
| AC-F3 | Rent 1000 | the user deletes it | it disappears and remaining income rises by 1000 |
| AC-F4 | a blank name, or amount -1 or "abc" | the user saves | an error is shown and nothing is saved |
| AC-F5 | amount 0 | the user saves | it is accepted and listed as 0.00 |

Boundary examples for `validateFixedExpense(name, amount)`:
| Input | Result |
|---|---|
| ("Rent", 0) | accepted |
| ("Rent", 0.01) | accepted |
| ("Rent", -0.01) | rejected |
| ("  ", 100) | rejected |
| ("Rent", 1.234) | rejected |

## Interface (technical layer: AI-drafted, human-verified)
- `BudgetSetupManager` (IBudgetSetup) is the only writer: `addFixedExpense(userId, name, amount)`,
  `updateFixedExpense(userId, id, name, amount)`, `deleteFixedExpense(userId, id)`.
  Throws on invalid input; 404 if the expense is not this user's.
- Endpoints: GET/POST `/api/budget/fixed-expenses`, PUT/DELETE `/api/budget/fixed-expenses/:id`.
- UI: a Fixed Expenses section with name and amount fields, Add, Edit and Delete; the recommendation
  and totals reload after every change.

---

# Slice 4: Manual expenses

## Traceability
| Source | ID | Text |
|---|---|---|
| User story | #8 | As a user, I want the budget to update when I add new expenses. |
| SRS | REQ-12 | Manually record an expense with a date, description, positive amount and a category from the defined list; manual expenses can be deleted. |
| SRS | REQ-15, REQ-20 | Spending totals and the daily recommendation update after recording or deleting one. |
| SRS | REQ-16 | Exclusion applies to imported transactions only. |

## Rules (decided by the team)
- **R1.** Required: a real date (YYYY-MM-DD), a non-blank description (trimmed), and an amount greater than 0 with at most 2 decimals.
- **R2.** The category is chosen from CATEGORIES in src/categorizer.js; the form preselects Other. Unknown categories are rejected.
- **R3.** A manual expense is stored as a debit (negative amount) with source "manual", so the existing REQ-17 rules count it.
- **R4.** Only current-month expenses count; other dates are saved but not counted.
- **R5.** Manual expenses are deleted, not excluded. Imported transactions keep Exclude and Restore.

## Acceptance criteria
| ID | Given | When | Then |
|----|-------|------|------|
| AC-M1 | income is set | the user records today's date, "Dinner", 30.00, Dining | it is listed as Manual, Dining shows 30.00 more in Spending Totals, and the recommendation drops |
| AC-M2 | a recorded manual expense | the user deletes it | it disappears and totals and the recommendation return to their earlier values |
| AC-M3 | amount 0, -5, "abc" or 1.234, a blank description, the date 2026-02-30, or the category "Food" | the user saves | an error names the invalid field and nothing is saved |
| AC-M4 | a manual expense dated last month | totals load | it is saved and listed but not counted |
| AC-M5 | a manual expense and an imported transaction | the list loads | the manual row has Delete and no Exclude; the imported row keeps Exclude |

Boundary examples for the amount:
| Input | Result |
|---|---|
| 0.01 | accepted |
| 0 | rejected |
| 1.23 | accepted |
| 1.234 | rejected |

## Interface (technical layer: AI-drafted, human-verified)
- ExpenseTracker (IExpenseTracking) is the only writer: `recordExpense(userId, {date, description, amount, category})` and `deleteManualExpense(userId, id)`, which returns 404 if the expense isn't this user's or isn't manual.
- Endpoints: POST `/api/expenses`, DELETE `/api/expenses/:id`, GET `/api/categories` (returns CATEGORIES, so the browser doesn't keep its own copy).
- UI: a Record Expense form (date defaults to today, category dropdown with Other preselected); manual rows appear in the transactions list marked Manual with a Delete button.

---

# Slice 5: Authentication

## Traceability
| Source | ID | Text |
|---|---|---|
| SRS | REQ-22 | Register with a non-empty, case-insensitively unique username and a password of at least 8 characters. |
| SRS | REQ-23 | Log in with valid credentials; the same error for an unknown username or a wrong password. |
| SRS | REQ-24 | Log out, ending the session so protected pages and API requests need login again. |
| SRS | NFR-4 | Passwords are stored only as salted hashes. |
| SRS | NFR-5 | No access without login; users cannot see or change other users' data. |

## Rules (decided by the team)
- **R1.** Usernames are trimmed and stored in lowercase, so " Galib " and "galib" are the same account.
- **R2.** Passwords need at least 8 characters. They are hashed with crypto.scrypt and a random 16-byte salt; plaintext is never stored.
- **R3.** Registering logs the user in automatically. A new user starts with no income, expenses or transactions.
- **R4.** Wrong password and unknown username both show "Invalid username or password".
- **R5.** Every /api route except /api/auth/* returns 401 without a session. The user id comes only from the session, never from the request.
- **R6.** Sessions use express-session with the default in-memory store; restarting the server logs everyone out, but their data stays saved (REQ-21).
- **R7.** The old demo user (id 1, no password) cannot log in.

## Acceptance criteria
| ID | Given | When | Then |
|----|-------|------|------|
| AC-A1 | no account "galib" | the user registers " Galib " with an 8-character password | the account is created, the user is logged in, and an empty budget prompts for income |
| AC-A2 | the account "galib" exists | someone registers "GALIB", a blank username, or a 7-character password | an error is shown and no account is created |
| AC-A3 | the account "galib" exists | someone logs in with a wrong password, or as an unknown user | both show "Invalid username or password" |
| AC-A4 | a logged-in user | they log out | budget API calls return 401 and the login screen shows |
| AC-A5 | users A and B, each with data | B is logged in | B sees only B's data, and excluding or deleting A's transaction by id returns 404 |
| AC-A6 | two users with the same password | the database is inspected | neither stores the plaintext, and the two hashes differ |

Boundary examples for the password:
| Input length | Result |
|---|---|
| 7 | rejected |
| 8 | accepted |

## Interface (technical layer: AI-drafted, human-verified)
- New component AccountManager (src/accountManager.js): `register(username, password)`, `login(username, password)`. It is the only writer of the users table. (This is an addition to the design.)
- Endpoints: POST `/api/auth/register`, POST `/api/auth/login`, POST `/api/auth/logout`, GET `/api/auth/me`.
- UI: a login/register screen when logged out; the budget page with the username and a Log out button when logged in.

---

## Parked questions (answered by later slices)

- How are fixed expenses added, edited and deleted? → Budget setup slice (REQ-2).
- How is an expense entered or deleted by hand? → Manual expense slice (REQ-12).
- Who is the user? → Authentication slice (REQ-22 to REQ-24). Until then, every request uses demo user 1.

## Out of scope for Slices 1 and 2

Manual recategorization, automatic duplicate detection, refunds reducing spending, previous-month
views, PDF statements, HTTPS on localhost (NFR-2 is a disclosed gap), and visual polish.
