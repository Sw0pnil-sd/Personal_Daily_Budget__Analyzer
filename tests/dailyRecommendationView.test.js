const DailyRecommendationView = require('../public/js/dailyRecommendationView');

describe('DailyRecommendationView.formatAmount (NFR-3)', () => {
  // Table-driven boundary test: [input, expected string]
  test.each([
    [17.6667, '17.67'],
    [-25.5, '-25.50'],
    [0, '0.00'],
    [1400, '1400.00'],
    [-1234.5, '-1234.50'],
    [0.1 + 0.2, '0.30'],
    [-0.001, '0.00'], // must not show "-0.00"
  ])('formats %p as %p', (input, expected) => {
    // Arrange (input and expected come from the table)
    // Act
    const result = DailyRecommendationView.formatAmount(input);
    // Assert
    expect(result).toBe(expected);
  });

  // Negative test: non-numbers are rejected
  test.each([['abc'], [NaN], [Infinity], [undefined]])(
    'rejects non-finite or non-number input %p',
    (bad) => {
      // Arrange (input comes from the table)
      // Act
      const run = () => DailyRecommendationView.formatAmount(bad);
      // Assert
      expect(run).toThrow(TypeError);
    }
  );

  test('TC-10 NFR-3: every sampled amount shows exactly two decimals; non-zero negatives show a minus sign', () => {
    // Arrange: 20 sample amounts in three groups
    const positives = [0, 0.1, 0.5, 1, 9.99, 17.6667, 212, 1400, 1234.5, 0.004, 1e6, 99999.999, 0.1 + 0.2];
    const negatives = [-0.01, -25.5, -1234.5, -300, -17.6667];      // must show a minus sign
    const tinyNegatives = [-0.001, -0.004];                          // round to 0.00, so no minus sign
    const all = [...positives, ...negatives, ...tinyNegatives];
    const twoDecimals = /^-?\d+\.\d{2}$/;
    const fmt = (n) => DailyRecommendationView.formatAmount(n);

    // Act
    const conforming = all.map(n => fmt(n)).filter(s => twoDecimals.test(s)).length;
    console.log(`NFR-3 TC-10: ${conforming}/${all.length} sampled amounts show exactly two decimals`);

    // Assert
    expect(conforming).toBe(all.length);
    expect(negatives.every(n => fmt(n).startsWith('-'))).toBe(true);
    expect([...positives, ...tinyNegatives].every(n => !fmt(n).startsWith('-'))).toBe(true);
  });
});

describe('DailyRecommendationView.displayRecommendation (REQ-19)', () => {
  test('writes the formatted amount into the view element', () => {
    // Arrange
    const element = { textContent: '' };
    const view = new DailyRecommendationView(element);
    // Act
    view.displayRecommendation(-25.5);
    // Assert
    expect(element.textContent).toBe('-25.50');
  });

  test('does nothing and does not throw when there is no element', () => {
    // Arrange
    const view = new DailyRecommendationView();
    // Act
    const run = () => view.displayRecommendation(10);
    // Assert
    expect(run).not.toThrow();
  });
});
