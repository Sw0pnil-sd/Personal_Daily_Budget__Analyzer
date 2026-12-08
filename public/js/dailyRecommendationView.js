// «boundary» class. Works in the browser (window.DailyRecommendationView) and in Jest (module.exports).
(function (root) {
  class DailyRecommendationView {
    #element;

    constructor(element = null) {
      this.#element = element;
    }

    // NFR-3: two decimal places, minus sign for negatives.
    // Static so every Budget Interface page can share it without making a view object.
    static formatAmount(amount) {
      if (typeof amount !== 'number' || !Number.isFinite(amount)) {
        throw new TypeError('amount must be a finite number');
      }
      const rounded = (Math.sign(amount) * Math.round(Math.abs(amount) * 100)) / 100;
      return (rounded + 0).toFixed(2); // "+ 0" turns -0 into 0, so we never show "-0.00"
    }

    // REQ-19: show the recommendation in this view's page element.
    displayRecommendation(amount) {
      const text = DailyRecommendationView.formatAmount(amount);
      if (this.#element) this.#element.textContent = text;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DailyRecommendationView;
  } else {
    root.DailyRecommendationView = DailyRecommendationView;
  }
})(typeof window !== 'undefined' ? window : globalThis);
