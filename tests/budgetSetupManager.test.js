const BudgetSetupManager = require('../src/budgetSetupManager');

// REQ-1: monthly income must be a non-negative number.
describe('BudgetSetupManager.validateMonthlyIncome (REQ-1)', () => {
  // Table-driven boundary test. Valid partition: [name, input, expected]
  test.each([
    ['TC-01 income at the minimum boundary (0) is accepted', 0, 0],
    ['income just above the minimum (0.01) is accepted', 0.01, 0.01],
    ['a typical income (1400) is accepted', 1400, 1400],
    ['income with cents (1400.5) is accepted', 1400.5, 1400.5],
    ['negative zero is treated as 0', -0, 0],
  ])('%s', (_name, input, expected) => {
    // Arrange (input and expected come from the table)
    // Act
    const result = BudgetSetupManager.validateMonthlyIncome(input);
    // Assert
    expect(result).toBe(expected);
  });

  // Negative tests, invalid partition "negative number": [name, input]
  test.each([
    ['TC-02 income just below the minimum (-0.01) is rejected', -0.01],
    ['income of -1 is rejected', -1],
    ['income of -1400 is rejected', -1400],
  ])('%s', (_name, input) => {
    // Arrange (input comes from the table)
    // Act
    const run = () => BudgetSetupManager.validateMonthlyIncome(input);
    // Assert
    expect(run).toThrow(RangeError);
  });

  // Negative tests, invalid partition "not a number": [name, input]
  test.each([
    ['TC-03 income entered as text ("1400") is rejected', '1400'],
    ['NaN is rejected', NaN],
    ['Infinity is rejected', Infinity],
    ['null is rejected', null],
    ['undefined is rejected', undefined],
    ['an object is rejected', {}],
  ])('%s', (_name, input) => {
    // Arrange (input comes from the table)
    // Act
    const run = () => BudgetSetupManager.validateMonthlyIncome(input);
    // Assert
    expect(run).toThrow(TypeError);
  });
});
