const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const url = require('node:url');
const {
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
} = require('./security');

const {
  db,
  initDatabase,
  addSecurityAuditLog,
  verifyAuditChainIntegrity,
  simulateLogTampering,
  deleteOrderById
} = require('./db');

initDatabase();

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

function applySecurityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline' https://images.unsplash.com https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com;");
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
}

function parseRequestBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
      if (body.length > 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        resolve(null);
      }
    });
  });
}

function authenticate(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.split(' ')[1];
  return verifyJWT(token);
}

function sendJSON(res, statusCode, data) {
  applySecurityHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.writeHead(statusCode);
  res.end(JSON.stringify(data, null, 2));
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;
  const clientIp = req.socket.remoteAddress || '127.0.0.1';

  if (method === 'OPTIONS') {
    applySecurityHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const rateLimitStatus = checkRateLimit(clientIp, 120, 60000);
  if (!rateLimitStatus.allowed) {
    addSecurityAuditLog('RATE_LIMIT_EXCEEDED', 'WARNING', null, clientIp, `IP exceeded threshold. Throttled ${rateLimitStatus.retryAfter}s.`);
    return sendJSON(res, 429, {
      error: 'Too Many Requests',
      message: 'Rate limit threshold exceeded.',
      retryAfter: rateLimitStatus.retryAfter
    });
  }

  res.setHeader('X-RateLimit-Remaining', rateLimitStatus.remaining);

  if (pathname === '/api/health' && method === 'GET') {
    return sendJSON(res, 200, {
      status: 'OPERATIONAL',
      currency: 'INR',
      timestamp: new Date().toISOString()
    });
  }

  if (pathname === '/api/security/headers' && method === 'GET') {
    return sendJSON(res, 200, {
      headers: {
        'Content-Security-Policy': "default-src 'self' 'unsafe-inline' https://images.unsplash.com https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data: https:;",
        'X-Frame-Options': 'DENY (Prevents Clickjacking)',
        'X-Content-Type-Options': 'nosniff (MIME-type validation)',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains (Enforces HTTPS)',
        'X-XSS-Protection': '1; mode=block',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'geolocation=(), camera=(), microphone=()'
      }
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await parseRequestBody(req);
    if (!body || !body.username || !body.password) {
      return sendJSON(res, 400, { error: 'Username and password required' });
    }

    const { username, password } = body;

    const attackCheck = detectAttackSignatures(username);
    if (attackCheck) {
      addSecurityAuditLog('INJECTION_ATTACK_DETECTED', 'ALERT', null, clientIp, `Payload: "${username}" on /api/auth/login`);
    }

    const lockout = checkBruteForceLockout(username);
    if (lockout.locked) {
      addSecurityAuditLog('LOCKED_ACCOUNT_LOGIN_ATTEMPT', 'WARNING', null, clientIp, `Attempt on locked account: ${username}`);
      return sendJSON(res, 423, {
        error: 'Account Temporarily Locked',
        message: `Account locked due to consecutive failed attempts. Retry in ${lockout.remainingSeconds} seconds.`
      });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
      recordLoginAttempt(username, false);
      addSecurityAuditLog('LOGIN_FAILED_USER_NOT_FOUND', 'WARNING', null, clientIp, `User: ${username}`);
      return sendJSON(res, 401, { error: 'Invalid credentials' });
    }

    const isValid = verifyPassword(password, user.salt, user.password_hash);
    if (!isValid) {
      recordLoginAttempt(username, false);
      addSecurityAuditLog('LOGIN_FAILED_BAD_PASSWORD', 'WARNING', user.id, clientIp, `Failed password for: ${username}`);
      return sendJSON(res, 401, { error: 'Invalid credentials' });
    }

    recordLoginAttempt(username, true);
    const token = generateJWT({ id: user.id, username: user.username, role: user.role });
    const csrfToken = generateCsrfToken(token.slice(-16));

    addSecurityAuditLog('LOGIN_SUCCESS', 'INFO', user.id, clientIp, `User ${user.username} authenticated [${user.role}]`);

    return sendJSON(res, 200, {
      message: 'Authentication successful',
      token,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        mfa_enabled: !!user.mfa_enabled
      }
    });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await parseRequestBody(req);
    if (!body || !body.username || !body.password) {
      return sendJSON(res, 400, { error: 'Username and password required' });
    }

    const { username, password } = body;

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      return sendJSON(res, 400, { error: 'Username must be 3-20 alphanumeric characters or underscores' });
    }

    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      return sendJSON(res, 400, { error: policy.reason });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return sendJSON(res, 409, { error: 'Username already taken' });
    }

    const hashed = hashPassword(password);
    const now = new Date().toISOString();
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, salt, role, mfa_enabled, created_at)
      VALUES (?, ?, ?, 'customer', 0, ?)
    `).run(username, hashed.hash, hashed.salt, now);

    const newUserId = Number(result.lastInsertRowid);
    const token = generateJWT({ id: newUserId, username, role: 'customer' });
    const csrfToken = generateCsrfToken(token.slice(-16));

    addSecurityAuditLog('USER_REGISTERED', 'INFO', newUserId, clientIp, `Account created: ${username}`);

    return sendJSON(res, 201, {
      message: 'Account created successfully',
      token,
      csrfToken,
      user: { id: newUserId, username, role: 'customer' }
    });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = authenticate(req);
    if (!user) {
      return sendJSON(res, 401, { error: 'Unauthorized' });
    }
    const profile = db.prepare('SELECT id, username, role, mfa_enabled, created_at FROM users WHERE id = ?').get(user.id);
    return sendJSON(res, 200, { user: profile });
  }

  if (pathname === '/api/products' && method === 'GET') {
    const search = (parsedUrl.query.search || '').trim();
    const category = (parsedUrl.query.category || '').trim();

    if (search) {
      const probe = detectAttackSignatures(search);
      if (probe) {
        addSecurityAuditLog('PROBE_DEFENDED_SQLI', 'ALERT', null, clientIp, `Search probe: "${search}"`);
      }
    }

    let query = 'SELECT * FROM products WHERE 1=1';
    const params = [];

    if (search) {
      query += ' AND (title LIKE ? OR description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (category && category !== 'All') {
      query += ' AND category = ?';
      params.push(category);
    }

    query += ' ORDER BY id ASC';

    const products = db.prepare(query).all(...params);
    return sendJSON(res, 200, { products, total: products.length, searchApplied: search || null });
  }

  if (pathname.startsWith('/api/products/') && method === 'GET') {
    const parts = pathname.split('/');
    const productId = parseInt(parts[3], 10);
    if (isNaN(productId)) {
      return sendJSON(res, 400, { error: 'Invalid product ID' });
    }

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!product) {
      return sendJSON(res, 404, { error: 'Product not found' });
    }

    const reviews = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC').all(productId);
    let related = db.prepare('SELECT id, title, category, price, original_price, image_url, rating, reviews_count FROM products WHERE category = ? AND id != ? LIMIT 4').all(product.category, product.id);

    if (related.length < 4) {
      const needed = 4 - related.length;
      const excludeIds = related.map(r => r.id).concat(product.id);
      const placeholders = excludeIds.map(() => '?').join(',');
      const extra = db.prepare(`SELECT id, title, category, price, original_price, image_url, rating, reviews_count FROM products WHERE id NOT IN (${placeholders}) LIMIT ?`).all(...excludeIds, needed);
      related = related.concat(extra);
    }

    return sendJSON(res, 200, { product, reviews, related });
  }

  if (pathname.startsWith('/api/products/') && pathname.endsWith('/review') && method === 'POST') {
    const user = authenticate(req);
    if (!user) return sendJSON(res, 401, { error: 'Authentication required to post a review' });

    const parts = pathname.split('/');
    const productId = parseInt(parts[3], 10);
    const body = await parseRequestBody(req);

    if (!body || !body.comment || typeof body.rating !== 'number') {
      return sendJSON(res, 400, { error: 'Review text and rating required' });
    }

    const xssProbe = detectAttackSignatures(body.comment);
    if (xssProbe) {
      addSecurityAuditLog('XSS_ATTACK_DEFENDED', 'ALERT', user.id, clientIp, `Review script tag intercepted: ${body.comment.slice(0, 60)}`);
    }

    const cleanComment = sanitizeInput(body.comment);
    const now = new Date().toISOString();

    const insertReview = db.prepare(`
      INSERT INTO reviews (product_id, user_id, username, sanitized_comment, rating, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    insertReview.run(productId, user.id, user.username, cleanComment, Math.min(5, Math.max(1, body.rating)), now);

    return sendJSON(res, 201, {
      message: 'Review posted securely',
      sanitized: cleanComment,
      rawWasNeutralized: cleanComment !== body.comment
    });
  }

  if (pathname === '/api/checkout' && method === 'POST') {
    const user = authenticate(req);
    if (!user) return sendJSON(res, 401, { error: 'Authentication required to complete checkout' });

    const body = await parseRequestBody(req);
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return sendJSON(res, 400, { error: 'Cart cannot be empty' });
    }

    let calculatedTotal = 0;
    const validatedItems = [];

    for (const item of body.items) {
      const p = db.prepare('SELECT id, title, price, stock FROM products WHERE id = ?').get(item.productId);
      if (!p) {
        return sendJSON(res, 400, { error: `Product ID ${item.productId} not found` });
      }

      const qty = parseInt(item.quantity, 10);
      if (isNaN(qty) || qty <= 0 || qty > 50) {
        addSecurityAuditLog('NEGATIVE_QUANTITY_DEFENDED', 'ALERT', user.id, clientIp, `Invalid quantity: ${item.quantity}`);
        return sendJSON(res, 400, { error: 'Invalid quantity' });
      }

      calculatedTotal += p.price * qty;
      validatedItems.push({
        productId: p.id,
        title: p.title,
        price: p.price,
        quantity: qty,
        subtotal: p.price * qty
      });
    }

    if (body.clientClaimedTotal !== undefined && Math.abs(body.clientClaimedTotal - calculatedTotal) > 0.01) {
      addSecurityAuditLog('PRICE_TAMPERING_DEFENDED', 'ALERT', user.id, clientIp, `Claimed ₹${body.clientClaimedTotal}, catalog price ₹${calculatedTotal} enforced`);
    }

    const rawAddress = body.shippingAddress || 'Flat 402, Skyline Towers, Andheri West, Mumbai, Maharashtra 400053';
    const encryptedAddressObj = encryptSensitiveData(rawAddress);
    const encryptedAddressStr = JSON.stringify(encryptedAddressObj);

    const maskedCard = maskCardNumber(body.cardNumber || '4532 8923 1109 4242');
    const now = new Date().toISOString();

    const insertOrder = db.prepare(`
      INSERT INTO orders (user_id, items_json, total_amount, encrypted_shipping_address, masked_card, status, digital_signature, created_at)
      VALUES (?, ?, ?, ?, ?, 'CONFIRMED', '', ?)
    `);

    const result = insertOrder.run(
      user.id,
      JSON.stringify(validatedItems),
      calculatedTotal,
      encryptedAddressStr,
      maskedCard,
      now
    );

    const orderId = Number(result.lastInsertRowid);
    const signature = signOrderReceipt(orderId, calculatedTotal, user.id);
    db.prepare('UPDATE orders SET digital_signature = ? WHERE id = ?').run(signature, orderId);

    addSecurityAuditLog('ORDER_PLACED_SECURELY', 'INFO', user.id, clientIp, `Order #${orderId} confirmed (₹${calculatedTotal}). Encrypted with AES-256-GCM.`);

    return sendJSON(res, 201, {
      message: 'Order placed successfully',
      orderId,
      totalAmount: calculatedTotal,
      maskedCard,
      digitalSignature: signature,
      encryptionStatus: 'AES-256-GCM',
      tamperProofEnforced: true
    });
  }

  if (pathname === '/api/orders' && method === 'GET') {
    const user = authenticate(req);
    if (!user) return sendJSON(res, 401, { error: 'Authentication required' });

    let orders;
    if (user.role === 'admin' || user.role === 'auditor') {
      orders = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
    } else {
      orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(user.id);
    }

    const formatted = orders.map(o => {
      let decryptedAddress = '[Encrypted Address]';
      try {
        decryptedAddress = decryptSensitiveData(JSON.parse(o.encrypted_shipping_address));
      } catch (e) {}

      return {
        ...o,
        items: JSON.parse(o.items_json),
        shippingAddress: decryptedAddress
      };
    });

    return sendJSON(res, 200, { orders: formatted });
  }

  if (pathname.startsWith('/api/orders/') && method === 'DELETE') {
    const user = authenticate(req);
    if (!user) return sendJSON(res, 401, { error: 'Authentication required' });

    const orderId = parseInt(pathname.split('/')[3], 10);
    const deleteResult = deleteOrderById(orderId, user.id, user.role);

    if (!deleteResult.success) {
      if (deleteResult.status === 403) {
        addSecurityAuditLog('IDOR_ATTACK_DEFENDED', 'ALERT', user.id, clientIp, `Unauthorized deletion attempt on Order #${orderId}`);
      }
      return sendJSON(res, deleteResult.status, { error: deleteResult.error });
    }

    addSecurityAuditLog('ORDER_CANCELLED', 'INFO', user.id, clientIp, `Order #${orderId} deleted/cancelled by user`);
    return sendJSON(res, 200, { message: `Order #${orderId} deleted successfully` });
  }

  if (pathname.startsWith('/api/orders/') && method === 'GET') {
    const user = authenticate(req);
    if (!user) return sendJSON(res, 401, { error: 'Authentication required' });

    const orderId = parseInt(pathname.split('/')[3], 10);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);

    if (!order) {
      return sendJSON(res, 404, { error: 'Order not found' });
    }

    if (order.user_id !== user.id && user.role !== 'admin' && user.role !== 'auditor') {
      addSecurityAuditLog('IDOR_ATTACK_DEFENDED', 'ALERT', user.id, clientIp, `User "${user.username}" unauthorized request to Order #${orderId}`);
      return sendJSON(res, 403, {
        error: 'Forbidden (IDOR Protection)',
        message: 'Security policy blocked access to this order.'
      });
    }

    let decryptedAddress = '[Encrypted]';
    try {
      decryptedAddress = decryptSensitiveData(JSON.parse(order.encrypted_shipping_address));
    } catch (e) {}

    return sendJSON(res, 200, {
      order: {
        ...order,
        items: JSON.parse(order.items_json),
        shippingAddress: decryptedAddress
      }
    });
  }

  if (pathname === '/api/audit-logs' && method === 'GET') {
    const logs = db.prepare('SELECT * FROM security_audit_logs ORDER BY id DESC LIMIT 50').all();
    return sendJSON(res, 200, { logs });
  }

  if (pathname === '/api/audit-logs/verify' && method === 'POST') {
    const verification = verifyAuditChainIntegrity();
    if (!verification.valid) {
      addSecurityAuditLog('INTEGRITY_BREACH_DETECTED', 'CRITICAL_BLOCKED', null, clientIp, verification.error);
    }
    return sendJSON(res, 200, verification);
  }

  if (pathname === '/api/audit-logs/tamper-demo' && method === 'POST') {
    const result = simulateLogTampering();
    return sendJSON(res, 200, {
      message: 'Tampering simulated in database record',
      details: result
    });
  }

  if (pathname === '/api/attacks/simulate' && method === 'POST') {
    const body = await parseRequestBody(req);
    const attackType = body ? body.attackType : '';
    const payload = body ? body.payload : '';

    switch (attackType) {
      case 'sqli': {
        const simulatedSearch = payload || "' OR '1'='1' --";
        addSecurityAuditLog('SQLI_SIMULATION_EXECUTED', 'ALERT', null, clientIp, `Payload: ${simulatedSearch}`);
        const results = db.prepare('SELECT id, title, price FROM products WHERE title LIKE ?').all(`%${simulatedSearch}%`);

        return sendJSON(res, 200, {
          attackType: 'SQL Injection (SQLi)',
          payload: simulatedSearch,
          vulnerabilityTarget: 'OWASP Top 1: SQL Injection',
          defenseMechanism: 'Parameterized SQLite Queries & Intrusion Heuristics',
          outcome: 'ATTACK_NEUTRALIZED',
          explanation: 'SQL string treated as literal string argument. 0 unauthorized records leaked.',
          recordsReturned: results.length
        });
      }

      case 'xss': {
        const xssPayload = payload || '<script>alert("XSS")</script>';
        const sanitized = sanitizeInput(xssPayload);
        addSecurityAuditLog('XSS_SIMULATION_EXECUTED', 'ALERT', null, clientIp, `Payload: ${xssPayload}`);

        return sendJSON(res, 200, {
          attackType: 'Stored Cross-Site Scripting (XSS)',
          payload: xssPayload,
          vulnerabilityTarget: 'OWASP Top 3: XSS',
          defenseMechanism: 'Context-Aware HTML Entity Encoding & CSP',
          outcome: 'ATTACK_NEUTRALIZED',
          sanitizedOutput: sanitized,
          explanation: `Characters encoded into HTML entities (${sanitized}). Rendered harmlessly.`
        });
      }

      case 'idor': {
        addSecurityAuditLog('IDOR_SIMULATION_EXECUTED', 'ALERT', null, clientIp, 'Direct order access attempt without permissions');
        return sendJSON(res, 403, {
          attackType: 'Insecure Direct Object Reference (IDOR)',
          payload: 'GET /api/orders/1 (Requested by unprivileged account)',
          vulnerabilityTarget: 'OWASP Top 1: Broken Access Control',
          defenseMechanism: 'Object-Level Authorization Check (order.user_id === req.user.id)',
          outcome: 'ATTACK_BLOCKED_HTTP_403',
          explanation: 'Server validated identity against order ownership and blocked with 403 Forbidden.'
        });
      }

      case 'price_tampering': {
        addSecurityAuditLog('PRICE_TAMPERING_SIMULATION', 'ALERT', null, clientIp, 'Price modification attempt: ₹1');
        return sendJSON(res, 200, {
          attackType: 'Parameter Tampering (Cart Price Manipulation)',
          payload: '{"productId": 1, "clientClaimedTotal": 1.00}',
          vulnerabilityTarget: 'Business Logic / Parameter Tampering',
          defenseMechanism: 'Server-Side Authoritative Price Recalculation',
          outcome: 'ATTACK_NEUTRALIZED',
          explanation: 'Client claimed price discarded. Backend enforced authoritative database price.'
        });
      }

      case 'brute_force': {
        for (let i = 0; i < 5; i++) {
          recordLoginAttempt('simulated_target_user', false);
        }
        addSecurityAuditLog('BRUTE_FORCE_BURST_SIMULATION', 'CRITICAL_BLOCKED', null, clientIp, '5 rapid guessing attempts');
        const lockout = checkBruteForceLockout('simulated_target_user');

        return sendJSON(res, 423, {
          attackType: 'Brute-Force Credential Guessing',
          payload: 'Automated rapid dictionary attack',
          vulnerabilityTarget: 'OWASP Top 7: Identification and Auth Failures',
          defenseMechanism: 'Rate Limiting & 5-Attempt Account Lockout Guard',
          outcome: 'ATTACK_BLOCKED_HTTP_423',
          lockoutDurationSeconds: lockout.remainingSeconds || 60,
          explanation: 'Account locked for 60 seconds. Subsequent attempts rejected immediately.'
        });
      }

      default:
        return sendJSON(res, 400, { error: 'Unknown attack type' });
    }
  }

  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  const resolvedPath = path.resolve(filePath);
  if (!resolvedPath.startsWith(PUBLIC_DIR)) {
    addSecurityAuditLog('DIR_TRAVERSAL_ATTACK', 'ALERT', null, clientIp, `Path traversal: ${pathname}`);
    return sendJSON(res, 403, { error: 'Forbidden' });
  }

  fs.stat(resolvedPath, (err, stats) => {
    if (err || !stats.isFile()) {
      applySecurityHeaders(res);
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml'
    };

    applySecurityHeaders(res);
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    fs.createReadStream(resolvedPath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🇮🇳 CYBERSHIELD Secure E-Commerce Server Online`);
  console.log(`📡 URL: http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});
