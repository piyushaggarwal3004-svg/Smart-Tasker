const crypto = require('node:crypto');

const JWT_SECRET = crypto.randomBytes(32).toString('hex');
const ENCRYPTION_KEY = crypto.scryptSync('CyberVaultSuperSecureEncryptionPassphrase2026', 'salt_vector_99', 32);
const CSRF_SECRET = crypto.randomBytes(32).toString('hex');

const loginAttemptTracker = new Map();
const generalRateLimiter = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return {
    salt,
    hash: derivedKey.toString('hex')
  };
}

function verifyPassword(password, salt, storedHash) {
  try {
    const derivedKey = crypto.scryptSync(password, salt, 64);
    const keyBuffer = Buffer.from(derivedKey.toString('hex'), 'hex');
    const storedBuffer = Buffer.from(storedHash, 'hex');
    if (keyBuffer.length !== storedBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, storedBuffer);
  } catch (err) {
    return false;
  }
}

function validatePasswordPolicy(password) {
  if (typeof password !== 'string') return { valid: false, reason: 'Invalid password type' };
  if (password.length < 8) return { valid: false, reason: 'Password must be at least 8 characters long' };
  if (!/[A-Z]/.test(password)) return { valid: false, reason: 'Must contain at least one uppercase letter' };
  if (!/[a-z]/.test(password)) return { valid: false, reason: 'Must contain at least one lowercase letter' };
  if (!/[0-9]/.test(password)) return { valid: false, reason: 'Must contain at least one number' };
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    return { valid: false, reason: 'Must contain at least one special character' };
  }
  return { valid: true };
}

function checkBruteForceLockout(identifier) {
  const record = loginAttemptTracker.get(identifier);
  if (!record) return { locked: false };

  const now = Date.now();
  if (record.lockedUntil && now < record.lockedUntil) {
    const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
    return { locked: true, remainingSeconds };
  }

  if (record.lockedUntil && now >= record.lockedUntil) {
    loginAttemptTracker.delete(identifier);
    return { locked: false };
  }

  return { locked: false };
}

function recordLoginAttempt(identifier, success) {
  const now = Date.now();
  if (success) {
    loginAttemptTracker.delete(identifier);
    return;
  }

  let record = loginAttemptTracker.get(identifier);
  if (!record) {
    record = { count: 1, firstAttempt: now, lockedUntil: null };
  } else {
    record.count += 1;
    if (record.count >= 5) {
      record.lockedUntil = now + (60 * 1000);
    }
  }
  loginAttemptTracker.set(identifier, record);
}

function checkRateLimit(ip, limit = 120, windowMs = 60000) {
  const now = Date.now();
  let record = generalRateLimiter.get(ip);
  if (!record || (now - record.startTime > windowMs)) {
    record = { count: 1, startTime: now };
    generalRateLimiter.set(ip, record);
    return { allowed: true, remaining: limit - 1 };
  }

  record.count += 1;
  if (record.count > limit) {
    return { allowed: false, remaining: 0, retryAfter: Math.ceil((record.startTime + windowMs - now) / 1000) };
  }

  return { allowed: true, remaining: limit - record.count };
}

function base64UrlEncode(str) {
  return Buffer.from(str)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

function generateJWT(payload, expiresInSeconds = 3600) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const iat = Math.floor(Date.now() / 1000);
  const jti = crypto.randomBytes(16).toString('hex');

  const fullPayload = { ...payload, exp, iat, jti };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));

  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

function verifyJWT(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  const expectedSignature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuffer = Buffer.from(signatureB64);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp < now) {
      return null;
    }
    return payload;
  } catch (e) {
    return null;
  }
}

function encryptSensitiveData(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    authTag: tag.toString('hex'),
    ciphertext: encrypted
  };
}

function decryptSensitiveData(encryptedObj) {
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      ENCRYPTION_KEY,
      Buffer.from(encryptedObj.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(encryptedObj.authTag, 'hex'));
    let decrypted = decipher.update(encryptedObj.ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    return '[Encrypted Data]';
  }
}

function sanitizeInput(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

function detectAttackSignatures(inputStr) {
  if (typeof inputStr !== 'string') return null;

  const sqliPatterns = [
    /(\%27)|(\')|(\-\-)|(\%23)|(#)/i,
    /\b(OR|AND)\b\s+[\w\s'=<>]+[=<>]/i,
    /\bUNION\b\s+\bSELECT\b/i,
    /\bDROP\b\s+\bTABLE\b/i,
    /\bINSERT\b\s+\bINTO\b/i,
    /\bEXEC(\s|\+)+(s|x)p\w+/i,
    /\bSLEEP\s*\(\s*\d+\s*\)/i
  ];

  for (const pattern of sqliPatterns) {
    if (pattern.test(inputStr)) {
      return { type: 'SQL_INJECTION_PROBE', pattern: pattern.toString(), sample: inputStr.slice(0, 80) };
    }
  }

  const xssPatterns = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /javascript:/gi,
    /onerror\s*=/gi,
    /onload\s*=/gi,
    /<img[^>]+src[\\s]*=[\\s]*["']?[^>]+>/gi,
    /<iframe\b[^>]*>/gi,
    /document\.cookie/gi
  ];

  for (const pattern of xssPatterns) {
    if (pattern.test(inputStr)) {
      return { type: 'XSS_ATTACK_VECTOR', pattern: pattern.toString(), sample: inputStr.slice(0, 80) };
    }
  }

  return null;
}

function generateCsrfToken(sessionId) {
  return crypto.createHmac('sha256', CSRF_SECRET).update(sessionId).digest('hex');
}

function verifyCsrfToken(sessionId, token) {
  if (!sessionId || !token) return false;
  const expected = crypto.createHmac('sha256', CSRF_SECRET).update(sessionId).digest('hex');
  const tokBuf = Buffer.from(token);
  const expBuf = Buffer.from(expected);
  if (tokBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(tokBuf, expBuf);
}

function signOrderReceipt(orderId, total, userId) {
  return crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`ORDER:${orderId}:AMOUNT:${total}:USER:${userId}`)
    .digest('hex');
}

function maskCardNumber(cardNumber) {
  const cleaned = (cardNumber || '').toString().replace(/\D/g, '');
  if (cleaned.length < 4) return '•••• •••• •••• ••••';
  const last4 = cleaned.slice(-4);
  return `•••• •••• •••• ${last4}`;
}

module.exports = {
  hashPassword,
  verifyPassword,
  validatePasswordPolicy,
  checkBruteForceLockout,
  recordLoginAttempt,
  checkRateLimit,
  generateJWT,
  verifyJWT,
  encryptSensitiveData,
  decryptSensitiveData,
  sanitizeInput,
  detectAttackSignatures,
  generateCsrfToken,
  verifyCsrfToken,
  signOrderReceipt,
  maskCardNumber
};
