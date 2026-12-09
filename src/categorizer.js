const CATEGORIES = [
  'Housing',
  'Groceries',
  'Dining',
  'Transportation',
  'Entertainment',
  'Utilities',
  'Other',
];

const CATEGORY_KEYWORDS = [
  ['Housing', ['rent payment', 'apartment', 'landlord', 'property management']],
  ['Groceries', ['walmart', 'kroger', 'aldi', 'grocery']],
  ['Dining', ['restaurant', 'cafe', 'coffee', 'pizza', 'mcdonald']],
  ['Transportation', ['shell', 'exxon', 'gas', 'uber', 'lyft']],
  ['Entertainment', ['netflix', 'spotify', 'cinema', 'steam']],
  ['Utilities', ['electric', 'water', 'internet', 'phone']],
];

function categorize(description) {
  const text = typeof description === 'string' ? description.toLowerCase() : '';
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some(keyword => text.includes(keyword))) return category;
  }
  return 'Other';
}

module.exports = { CATEGORIES, categorize };
