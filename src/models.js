// Entity classes from the UC-2 class diagram (REQ-1, REQ-2, REQ-9, REQ-12, REQ-16).
// Attributes are private (-) as in the diagram. Access is through getters.
// id/date/description on Transaction and id on FixedExpense are approved additions.

class FixedExpense {
  #id; #name; #amount;
  constructor(name, amount, id = null) {
    this.#id = id;
    this.#name = name;
    this.#amount = amount;
  }
  getId() { return this.#id; }
  getName() { return this.#name; }
  getAmount() { return this.#amount; }
}

// amount is SIGNED like the bank CSV: negative = debit (spending), positive = credit.
// date is a 'YYYY-MM-DD' string.
class Transaction {
  #id; #date; #description; #amount; #category; #excluded;
  constructor({ id = null, date, description = '', amount, category = 'Other', excluded = false }) {
    this.#id = id;
    this.#date = date;
    this.#description = description;
    this.#amount = amount;
    this.#category = category;
    this.#excluded = excluded;
  }
  getId() { return this.#id; }
  getDate() { return this.#date; }
  getDescription() { return this.#description; }
  getAmount() { return this.#amount; }
  getCategory() { return this.#category; }
  isExcluded() { return this.#excluded; }
}

class Budget {
  #monthlyIncome; #fixedExpenses; #transactions;
  constructor(monthlyIncome = 0, fixedExpenses = [], transactions = []) {
    this.#monthlyIncome = monthlyIncome;
    this.#fixedExpenses = [...fixedExpenses];
    this.#transactions = [...transactions];
  }
  getMonthlyIncome() { return this.#monthlyIncome; }
  getFixedExpenses() { return [...this.#fixedExpenses]; }
  getTransactions() { return [...this.#transactions]; }
}

module.exports = { Budget, FixedExpense, Transaction };
