const { Transaction } = require('./models');
const { categorize } = require('./categorizer');

// Thrown when a statement file cannot be imported (REQ-7).
class ImportError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportError';
  }
}

const EXPECTED_HEADER = ['Date', 'Description', 'Amount'];

// Splits one CSV line. Supports "quoted, fields" and "" as an escaped quote.
function splitCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (inQuotes) throw new Error('unterminated quote');
  fields.push(current);
  return fields;
}

// True only for real calendar dates written YYYY-MM-DD.
function isRealDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

class StatementImportProcessor {
  constructor(expenseTracker = null) {
    this.expenseTracker = expenseTracker;
  }

  // Parses a bank statement. Returns Transaction objects, or throws ImportError
  // and imports nothing if the file is unsupported or any row is invalid.
  static parseStatement(fileName, text) {
    if (typeof fileName !== 'string' || !fileName.toLowerCase().endsWith('.csv')) {
      throw new ImportError('Unsupported file type: please upload a .csv file');
    }
    if (typeof text !== 'string' || text.trim() === '') {
      throw new ImportError('The file is empty or unreadable');
    }

    const cleaned = text.replace(/^\uFEFF/, ''); // strip a byte-order mark
    const rows = cleaned
      .split(/\r?\n/)
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(r => r.line.trim() !== '');

    let header;
    try {
      header = splitCsvLine(rows[0].line).map(h => h.trim());
    } catch (e) {
      throw new ImportError('Row 1: header could not be read');
    }
    if (header.length !== 3 || header.some((h, i) => h !== EXPECTED_HEADER[i])) {
      throw new ImportError('Invalid header: expected Date,Description,Amount');
    }

    const dataRows = rows.slice(1);
    if (dataRows.length === 0) {
      throw new ImportError('The file contains no transactions');
    }

    return dataRows.map(({ line, number }) => {
      let fields;
      try {
        fields = splitCsvLine(line);
      } catch (e) {
        throw new ImportError(`Row ${number}: ${e.message}`);
      }
      if (fields.length !== 3) {
        throw new ImportError(`Row ${number}: expected 3 columns but found ${fields.length}`);
      }
      const date = fields[0].trim();
      const description = fields[1].trim();
      const amountText = fields[2].trim();

      if (!isRealDate(date)) {
        throw new ImportError(`Row ${number}: invalid date "${date}" (use YYYY-MM-DD)`);
      }
      if (!/^-?\d+(\.\d{1,2})?$/.test(amountText)) {
        throw new ImportError(`Row ${number}: invalid amount "${amountText}"`);
      }
      return new Transaction({ date, description, amount: Number(amountText) });
    });
  }

  uploadStatement(fileName, text, userId) {
    if (!this.expenseTracker) {
      throw new Error('StatementImportProcessor requires an ExpenseTracker');
    }
    const parsed = StatementImportProcessor.parseStatement(fileName, text);
    const categorized = parsed.map(transaction => new Transaction({
      date: transaction.getDate(),
      description: transaction.getDescription(),
      amount: transaction.getAmount(),
      category: categorize(transaction.getDescription()),
    }));
    return this.expenseTracker.saveImportedTransactions(userId, categorized);
  }
}

module.exports = { StatementImportProcessor, ImportError, isRealDate };
