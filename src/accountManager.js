const crypto = require('crypto');

const SCRYPT_PARAMS = '16384:8:1';

class AccountManager {
  constructor(dataStore) {
    this.dataStore = dataStore;
  }

  normalizeUsername(username) {
    if (typeof username !== 'string') {
      throw new TypeError('Username is required');
    }
    const normalized = username.trim().toLowerCase();
    if (!normalized) {
      throw new TypeError('Username is required');
    }
    return normalized;
  }

  validatePassword(password) {
    if (typeof password !== 'string') {
      throw new TypeError('Password is required');
    }
    if (password.length < 8) {
      throw new RangeError('Password must be at least 8 characters');
    }
  }

  hashPassword(password) {
    const [cost, blockSize, parallelization] = SCRYPT_PARAMS.split(':').map(Number);
    const salt = crypto.randomBytes(16);
    const derived = crypto.scryptSync(password, salt, 64, {
      cost,
      blockSize,
      parallelization,
    });
    return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
  }

  verifyPassword(password, passwordHash) {
    if (typeof passwordHash !== 'string') return false;
    const parts = passwordHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    if (!salt.length || !expected.length) return false;
    const [cost, blockSize, parallelization] = SCRYPT_PARAMS.split(':').map(Number);
    const actual = crypto.scryptSync(password, salt, expected.length, {
      cost,
      blockSize,
      parallelization,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  register(username, password) {
    const normalized = this.normalizeUsername(username);
    this.validatePassword(password);
    if (this.dataStore.findUserByUsername(normalized)) {
      throw new Error('Username already exists');
    }
    const passwordHash = this.hashPassword(password);
    return this.dataStore.createUser(normalized, passwordHash);
  }

  login(username, password) {
    const normalized = typeof username === 'string'
      ? username.trim().toLowerCase()
      : '';
    if (typeof password !== 'string') {
      throw new Error('Invalid username or password');
    }
    const user = this.dataStore.findUserByUsername(normalized);
    if (!user || !this.verifyPassword(password, user.passwordHash)) {
      throw new Error('Invalid username or password');
    }
    return { id: user.id, username: user.username };
  }
}

module.exports = AccountManager;
