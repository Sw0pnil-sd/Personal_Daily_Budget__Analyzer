const { StatementImportProcessor, ImportError } = require('../src/statementImportProcessor');

const HEADER = 'Date,Description,Amount';
const parse = (fileName, text) => StatementImportProcessor.parseStatement(fileName, text);

describe('StatementImportProcessor.parseStatement: valid files (REQ-8)', () => {
  test('extracts date, description and signed amount', () => {
    // Arrange
    const csv = `${HEADER}\n2026-10-05,Grocery Store,-45.20\n2026-10-06,Paycheck,1200`;
    // Act
    const result = parse('statement.csv', csv);
    // Assert
    expect(result).toHaveLength(2);
    expect(result[0].getDate()).toBe('2026-10-05');
    expect(result[0].getDescription()).toBe('Grocery Store');
    expect(result[0].getAmount()).toBe(-45.2);
    expect(result[1].getAmount()).toBe(1200);
    expect(result[0].isExcluded()).toBe(false);
  });

  test('handles Windows line endings, a BOM and blank lines', () => {
    // Arrange
    const csv = `\uFEFF${HEADER}\r\n2026-10-05,Gas,-30\r\n\r\n2026-10-06,Coffee,-4.50\r\n`;
    // Act
    const result = parse('statement.csv', csv);
    // Assert
    expect(result).toHaveLength(2);
  });

  test('supports quoted descriptions containing commas and quotes', () => {
    // Arrange
    const csv = `${HEADER}\n2026-10-05,"Smith, J ""Cafe""",-9.99`;
    // Act
    const result = parse('statement.csv', csv);
    // Assert
    expect(result[0].getDescription()).toBe('Smith, J "Cafe"');
  });
});

describe('StatementImportProcessor.parseStatement: rejected files (REQ-7)', () => {
  test('TC-04 REQ-7: an unsupported file type (statement.pdf) is rejected', () => {
    // Arrange
    const csv = `${HEADER}\n2026-10-05,A,-1`;
    // Act
    const run = () => parse('statement.pdf', csv);
    // Assert
    expect(run).toThrow(ImportError);
    expect(run).toThrow('Unsupported file type');
  });

  test('TC-05 REQ-7: an impossible date (2026-02-30) rejects the whole file and imports nothing', () => {
    // Arrange: a good row followed by a row with an impossible date
    const csv = `${HEADER}\n2026-10-05,Good,-5\n2026-02-30,Bad,-1`;
    // Act
    let imported;
    let error;
    try { imported = parse('statement.csv', csv); } catch (e) { error = e; }
    // Assert
    expect(imported).toBeUndefined();
    expect(error).toBeInstanceOf(ImportError);
    expect(error.message).toContain('invalid date');
  });

  // Table-driven negative tests: [label, fileName, content, expected message fragment]
  test.each([
    ['no file name', null, `${HEADER}\n2026-10-05,A,-1`, 'Unsupported file type'],
    ['empty content', 'a.csv', '', 'empty or unreadable'],
    ['whitespace only', 'a.csv', '   \n  ', 'empty or unreadable'],
    ['non-string content', 'a.csv', null, 'empty or unreadable'],
    ['wrong header', 'a.csv', 'Day,Memo,Cost\n2026-10-05,A,-1', 'Invalid header'],
    ['header only', 'a.csv', HEADER, 'no transactions'],
    ['too few columns', 'a.csv', `${HEADER}\n2026-10-05,-1`, 'expected 3 columns'],
    ['too many columns', 'a.csv', `${HEADER}\n2026-10-05,A,B,-1`, 'expected 3 columns'],
    ['wrong date format', 'a.csv', `${HEADER}\n10/05/2026,A,-1`, 'invalid date'],
    ['non-numeric amount', 'a.csv', `${HEADER}\n2026-10-05,A,abc`, 'invalid amount'],
    ['amount with $ sign', 'a.csv', `${HEADER}\n2026-10-05,A,$5.00`, 'invalid amount'],
    ['three decimal places', 'a.csv', `${HEADER}\n2026-10-05,A,-1.234`, 'invalid amount'],
    ['unterminated quote', 'a.csv', `${HEADER}\n2026-10-05,"A,-1`, 'unterminated quote'],
  ])('%s is rejected', (_label, fileName, content, fragment) => {
    // Arrange (inputs come from the table)
    // Act
    const run = () => parse(fileName, content);
    // Assert
    expect(run).toThrow(ImportError);
    expect(run).toThrow(fragment);
  });

  test('the error message names the failing row number', () => {
    // Arrange
    const csv = `${HEADER}\n2026-10-05,Good,-5\n2026-10-06,Bad,oops`;
    // Act
    const run = () => parse('statement.csv', csv);
    // Assert
    expect(run).toThrow('Row 3');
  });
});
