const { createDataStore } = require('../src/dataStore');
const BudgetSetupManager = require('../src/budgetSetupManager');
const { createApp } = require('../src/server');
const { installTestSession } = require('./httpSessionHelper');

describe('saved monthly income UI regression', () => {
  let store;
  let server;
  let baseUrl;
  let restoreFetch;

  beforeEach(async () => {
    store = createDataStore(':memory:');
    const app = createApp({ dataStore: store });
    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    restoreFetch = await installTestSession(baseUrl, 'savedincome');
  });

  afterEach(async () => {
    restoreFetch();
    await new Promise(resolve => server.close(resolve));
    store.close();
  });

  test('GET income leaves income unset when no amount has been saved', async () => {
    // Arrange
    // No income row is created before this request.

    // Act
    const response = await fetch(`${baseUrl}/api/budget/income`);
    const body = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(body).toEqual({
      incomeSet: false,
      monthlyIncome: null,
    });
  });

  test('GET income returns a saved positive amount for page reload', async () => {
    // Arrange
    const setup = new BudgetSetupManager(store);
    setup.setMonthlyIncome(restoreFetch.userId, 1400.50);

    // Act
    const response = await fetch(`${baseUrl}/api/budget/income`);
    const body = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(body).toEqual({
      incomeSet: true,
      monthlyIncome: 1400.5,
    });
  });

  test('GET income preserves explicitly saved zero', async () => {
    // Arrange
    const setup = new BudgetSetupManager(store);
    setup.setMonthlyIncome(restoreFetch.userId, 0);

    // Act
    const response = await fetch(`${baseUrl}/api/budget/income`);
    const body = await response.json();

    // Assert
    expect(response.status).toBe(200);
    expect(body.incomeSet).toBe(true);
    expect(body.monthlyIncome).toBe(0);
  });

  test('PUT then restart-style GET reload returns the saved income', async () => {
    // Arrange
    // The PUT below represents an existing saved value surviving a restart.

    // Act
    const putResponse = await fetch(`${baseUrl}/api/budget/income`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 2750.25 }),
    });
    const putBody = await putResponse.json();
    const getResponse = await fetch(`${baseUrl}/api/budget/income`);
    const getBody = await getResponse.json();

    // Assert
    expect(putResponse.status).toBe(200);
    expect(putBody.monthlyIncome).toBe(2750.25);
    expect(getResponse.status).toBe(200);
    expect(getBody).toEqual({
      incomeSet: true,
      monthlyIncome: 2750.25,
    });
  });
});
