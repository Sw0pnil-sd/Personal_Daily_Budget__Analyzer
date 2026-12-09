(function () {
  const incomeForm = document.getElementById('income-form');
  const incomeInput = document.getElementById('income');
  const incomeStatus = document.getElementById('income-status');
  const incomePrompt = document.getElementById('income-prompt');
  const recommendationSummary = document.getElementById('recommendation-summary');
  const recommendationElement = document.getElementById('recommendation');
  const remainingElement = document.getElementById('remaining');
  const daysElement = document.getElementById('days');
  const statementFile = document.getElementById('statement-file');
  const importButton = document.getElementById('import-button');
  const importStatus = document.getElementById('import-status');
  const transactionsBody = document.getElementById('transactions-body');
  const fixedExpensesList = document.getElementById('fixed-expenses');
  const otherExpensesList = document.getElementById('other-expenses');
  const totalSpendingElement = document.getElementById('total-spending');
  const fixedExpenseForm = document.getElementById('fixed-expense-form');
  const fixedExpenseName = document.getElementById('fixed-expense-name');
  const fixedExpenseAmount = document.getElementById('fixed-expense-amount');
  const fixedExpenseSubmit = document.getElementById('fixed-expense-submit');
  const fixedExpenseCancel = document.getElementById('fixed-expense-cancel');
  const fixedExpenseStatus = document.getElementById('fixed-expense-status');
  const fixedExpensesBody = document.getElementById('fixed-expenses-body');
  const manualExpenseForm = document.getElementById('manual-expense-form');
  const manualExpenseDate = document.getElementById('manual-expense-date');
  const manualExpenseDescription = document.getElementById('manual-expense-description');
  const manualExpenseAmount = document.getElementById('manual-expense-amount');
  const manualExpenseCategory = document.getElementById('manual-expense-category');
  const manualExpenseStatus = document.getElementById('manual-expense-status');
  const authScreen = document.getElementById('auth-screen');
  const budgetView = document.getElementById('budget-view');
  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const loginUsername = document.getElementById('login-username');
  const loginPassword = document.getElementById('login-password');
  const registerUsername = document.getElementById('register-username');
  const registerPassword = document.getElementById('register-password');
  const authStatus = document.getElementById('auth-status');
  const authUsername = document.getElementById('auth-username');
  const logoutButton = document.getElementById('logout-button');
  let editingFixedExpenseId = null;

  async function readJson(response) {
    if (response.status === 204) return {};
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Request failed');
    return body;
  }

  async function loadSavedIncome() {
    const data = await readJson(await fetch('/api/budget/income'));
    incomeInput.value = data.incomeSet
      ? String(data.monthlyIncome)
      : '';
  }

  async function loadRecommendation() {
    const data = await readJson(await fetch('/api/budget/daily-recommendation'));
    if (!data.incomeSet) {
      incomePrompt.hidden = false;
      recommendationSummary.hidden = true;
      return;
    }

    incomePrompt.hidden = true;
    recommendationSummary.hidden = false;
    recommendationElement.textContent =
      DailyRecommendationView.formatAmount(data.dailyRecommendation);
    remainingElement.textContent =
      DailyRecommendationView.formatAmount(data.remainingSpendableIncome);
    daysElement.textContent = String(data.daysRemaining);
  }

  async function loadTransactions() {
    const data = await readJson(await fetch('/api/transactions'));
    transactionsBody.replaceChildren();

    for (const transaction of data.transactions) {
      const row = document.createElement('tr');

      const dateCell = document.createElement('td');
      dateCell.textContent = transaction.date;
      const descriptionCell = document.createElement('td');
      descriptionCell.textContent = transaction.description;
      const amountCell = document.createElement('td');
      amountCell.textContent = DailyRecommendationView.formatAmount(transaction.amount);
      const categoryCell = document.createElement('td');
      categoryCell.textContent = transaction.category;
      const sourceCell = document.createElement('td');
      sourceCell.textContent =
        transaction.source === 'manual' ? 'Manual' : 'Imported';
      const actionCell = document.createElement('td');
      if (transaction.source === 'manual') {
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.textContent = 'Delete';
        deleteButton.addEventListener('click', async () => {
          try {
            await readJson(await fetch(
              `/api/expenses/${transaction.id}`,
              { method: 'DELETE' }
            ));
            await loadTransactions();
            await loadRecommendation();
            await loadSpendingTotals();
          } catch (error) {
            importStatus.textContent = error.message;
          }
        });
        actionCell.appendChild(deleteButton);
      } else {
        const actionButton = document.createElement('button');
        actionButton.type = 'button';
        actionButton.textContent = transaction.excluded ? 'Restore' : 'Exclude';
        actionButton.addEventListener('click', async () => {
          try {
            await readJson(await fetch(
              `/api/transactions/${transaction.id}/exclusion`,
              {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ excluded: !transaction.excluded }),
              }
            ));
            await loadTransactions();
            await loadRecommendation();
            await loadSpendingTotals();
          } catch (error) {
            importStatus.textContent = error.message;
          }
        });
        actionCell.appendChild(actionButton);
      }

      row.append(
        dateCell,
        descriptionCell,
        amountCell,
        categoryCell,
        sourceCell,
        actionCell
      );
      transactionsBody.appendChild(row);
    }
  }

  async function loadSpendingTotals() {
    const data = await readJson(await fetch('/api/budget/spending-totals'));
    fixedExpensesList.replaceChildren();
    for (const expense of data.fixedExpenses) {
      const item = document.createElement('li');
      item.textContent =
        `${expense.name}: ${DailyRecommendationView.formatAmount(expense.amount)}`;
      fixedExpensesList.appendChild(item);
    }

    otherExpensesList.replaceChildren();
    for (const expense of data.otherExpenses) {
      const item = document.createElement('li');
      item.textContent =
        `${expense.category}: ${DailyRecommendationView.formatAmount(expense.total)}`;
      otherExpensesList.appendChild(item);
    }

    totalSpendingElement.textContent =
      DailyRecommendationView.formatAmount(data.totalSpending);
  }

  function resetFixedExpenseForm() {
    editingFixedExpenseId = null;
    fixedExpenseForm.reset();
    fixedExpenseSubmit.textContent = 'Add';
    fixedExpenseCancel.hidden = true;
  }

  async function reloadFixedExpenseChanges() {
    await loadFixedExpenses();
    await loadRecommendation();
    await loadSpendingTotals();
  }

  async function loadFixedExpenses() {
    const data = await readJson(await fetch('/api/budget/fixed-expenses'));
    fixedExpensesBody.replaceChildren();

    for (const expense of data.fixedExpenses) {
      const row = document.createElement('tr');

      const nameCell = document.createElement('td');
      nameCell.textContent = expense.name;
      const amountCell = document.createElement('td');
      amountCell.textContent =
        DailyRecommendationView.formatAmount(expense.amount);
      const actionsCell = document.createElement('td');

      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.textContent = 'Edit';
      editButton.addEventListener('click', () => {
        editingFixedExpenseId = expense.id;
        fixedExpenseName.value = expense.name;
        fixedExpenseAmount.value = String(expense.amount);
        fixedExpenseSubmit.textContent = 'Save';
        fixedExpenseCancel.hidden = false;
        fixedExpenseStatus.textContent = '';
        fixedExpenseName.focus();
      });

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.textContent = 'Delete';
      deleteButton.addEventListener('click', async () => {
        fixedExpenseStatus.textContent = '';
        try {
          await readJson(await fetch(
            `/api/budget/fixed-expenses/${expense.id}`,
            { method: 'DELETE' }
          ));
          resetFixedExpenseForm();
          await reloadFixedExpenseChanges();
        } catch (error) {
          fixedExpenseStatus.textContent = error.message;
        }
      });

      actionsCell.append(editButton, deleteButton);
      row.append(nameCell, amountCell, actionsCell);
      fixedExpensesBody.appendChild(row);
    }
  }

  fixedExpenseCancel.addEventListener('click', () => {
    fixedExpenseStatus.textContent = '';
    resetFixedExpenseForm();
  });

  fixedExpenseForm.addEventListener('submit', async event => {
    event.preventDefault();
    fixedExpenseStatus.textContent = '';
    const amountText = fixedExpenseAmount.value.trim();
    const amount = amountText === '' ? Number.NaN : Number(amountText);

    try {
      if (editingFixedExpenseId === null) {
        await readJson(await fetch('/api/budget/fixed-expenses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: fixedExpenseName.value,
            amount,
          }),
        }));
      } else {
        await readJson(await fetch(
          `/api/budget/fixed-expenses/${editingFixedExpenseId}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: fixedExpenseName.value,
              amount,
            }),
          }
        ));
      }

      resetFixedExpenseForm();
      await reloadFixedExpenseChanges();
    } catch (error) {
      fixedExpenseStatus.textContent = error.message;
    }
  });

  async function loadCategories() {
    const data = await readJson(await fetch('/api/categories'));
    manualExpenseCategory.replaceChildren();
    for (const category of data.categories) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = category;
      manualExpenseCategory.appendChild(option);
    }
    manualExpenseCategory.value = 'Other';
  }

  function setDefaultExpenseDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    manualExpenseDate.value = `${year}-${month}-${day}`;
  }

  manualExpenseForm.addEventListener('submit', async event => {
    event.preventDefault();
    manualExpenseStatus.textContent = '';
    const amountText = manualExpenseAmount.value.trim();
    const amount = amountText === '' ? Number.NaN : Number(amountText);

    try {
      await readJson(await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: manualExpenseDate.value,
          description: manualExpenseDescription.value,
          amount,
          category: manualExpenseCategory.value,
        }),
      }));
      manualExpenseForm.reset();
      setDefaultExpenseDate();
      manualExpenseCategory.value = 'Other';
      await loadTransactions();
      await loadRecommendation();
      await loadSpendingTotals();
    } catch (error) {
      manualExpenseStatus.textContent = error.message;
    }
  });

  incomeForm.addEventListener('submit', async event => {
    event.preventDefault();
    incomeStatus.textContent = '';
    try {
      const amount = Number(incomeInput.value);
      await readJson(await fetch('/api/budget/income', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      }));
      incomeStatus.textContent = 'Income saved.';
      await loadRecommendation();
      await loadSpendingTotals();
    } catch (error) {
      incomeStatus.textContent = error.message;
    }
  });

  importButton.addEventListener('click', async () => {
    importStatus.textContent = '';
    const file = statementFile.files && statementFile.files[0];
    if (!file) {
      importStatus.textContent = 'Choose a CSV file.';
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await readJson(await fetch('/api/statement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, text: String(reader.result) }),
        }));
        importStatus.textContent = 'Statement imported.';
        await loadTransactions();
        await loadRecommendation();
        await loadSpendingTotals();
      } catch (error) {
        importStatus.textContent = error.message;
      }
    };
    reader.onerror = () => {
      importStatus.textContent = 'The file could not be read.';
    };
    reader.readAsText(file);
  });

  setDefaultExpenseDate();

  function clearFinancialData() {
    incomeInput.value = '';
    incomeStatus.textContent = '';
    incomePrompt.hidden = false;
    recommendationSummary.hidden = true;
    recommendationElement.textContent = '0.00';
    remainingElement.textContent = '0.00';
    daysElement.textContent = '0';
    transactionsBody.replaceChildren();
    fixedExpensesBody.replaceChildren();
    fixedExpensesList.replaceChildren();
    otherExpensesList.replaceChildren();
    totalSpendingElement.textContent =
      DailyRecommendationView.formatAmount(0);
  }

  async function loadAuthenticatedData() {
    await Promise.all([
      loadSavedIncome(),
      loadRecommendation(),
      loadTransactions(),
      loadSpendingTotals(),
      loadFixedExpenses(),
      loadCategories(),
    ]);
  }

  async function showAuthenticatedUser(user) {
    authStatus.textContent = '';
    authScreen.hidden = true;
    budgetView.hidden = false;
    authUsername.textContent = user.username;
    try {
      await loadAuthenticatedData();
    } catch (error) {
      incomeStatus.textContent = error.message;
    }
  }

  async function showLoggedOut() {
    authScreen.hidden = false;
    budgetView.hidden = true;
    authUsername.textContent = '';
    clearFinancialData();
  }

  async function authenticate(path, username, password) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      credentials: 'same-origin',
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Authentication failed');
    await showAuthenticatedUser(body);
  }

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    authStatus.textContent = '';
    try {
      await authenticate(
        '/api/auth/login',
        loginUsername.value,
        loginPassword.value
      );
      loginForm.reset();
    } catch (error) {
      authStatus.textContent = error.message;
    }
  });

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    authStatus.textContent = '';
    try {
      await authenticate(
        '/api/auth/register',
        registerUsername.value,
        registerPassword.value
      );
      registerForm.reset();
    } catch (error) {
      authStatus.textContent = error.message;
    }
  });

  logoutButton.addEventListener('click', async () => {
    authStatus.textContent = '';
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      await showLoggedOut();
    } catch (error) {
      authStatus.textContent = error.message;
      await showLoggedOut();
    }
  });

  (async () => {
    try {
      const response = await fetch('/api/auth/me', {
        credentials: 'same-origin',
      });
      if (!response.ok) {
        await showLoggedOut();
        return;
      }
      const user = await response.json();
      await showAuthenticatedUser(user);
    } catch (_error) {
      await showLoggedOut();
    }
  })();
})();
