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

  async function readJson(response) {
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
      const actionCell = document.createElement('td');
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

      row.append(dateCell, descriptionCell, amountCell, categoryCell, actionCell);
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

  Promise.all([
    loadSavedIncome(),
    loadRecommendation(),
    loadTransactions(),
    loadSpendingTotals(),
  ])
    .catch(error => {
      incomeStatus.textContent = error.message;
    });
})();
