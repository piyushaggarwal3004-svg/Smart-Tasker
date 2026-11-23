# CYBERSHIELD — Secure E-Commerce & Threat Defense Lab
> **A Capstone-Grade Cyber Security Project & Interactive Defense Platform**

CYBERSHIELD is a full-stack, zero-dependency, hardened e-commerce web prototype engineered specifically for **cyber security academic projects, defense showcases, and penetration testing demonstrations**.

It combines a modern cyber-hardware storefront with a live **Security Operations Center (SOC)**, **Tamper-Evident SIEM Audit Log**, and an **Interactive Penetration Testing Laboratory (Pentest Lab)**.

---

## 🛡️ Key Cyber Security Features & OWASP Defenses

| Vulnerability Vector | OWASP Top 10 | Implemented Defense Mechanism |
| :--- | :--- | :--- |
| **SQL Injection (SQLi)** | A03: Injection | 100% Parameterized queries with SQLite prepared statements + regex intrusion heuristics. |
| **Cross-Site Scripting (XSS)** | A03: Injection | Context-aware HTML entity encoding for all user review comments + strict Content Security Policy (CSP). |
| **Broken Access Control & IDOR** | A01: Broken Access Control | Role-Based Access Control (RBAC) + strict user-ownership validation (`order.user_id === req.user.id`). |
| **Sensitive Data Exposure** | A02: Cryptographic Failures | **AES-256-GCM** authenticated encryption for PII/shipping addresses at rest; PCI-DSS card masking (`•••• 4242`). |
| **Broken Authentication** | A07: Auth Failures | Memory-hard **Scrypt** key derivation (CPU/RAM-hard) + unique 16-byte cryptographically secure salts + timing-safe equality checks. |
| **Brute-Force & Credential Stuffing** | A07: Auth Failures | Token-bucket rate limiting + 60-second temporary account lockdown after 5 consecutive failed attempts. |
| **Price / Parameter Tampering** | A04: Insecure Design | Server-side authoritative price recalculation from SQLite master inventory; client price overrides are defanged and logged. |
| **Tamper-Evident Audit Logging** | A09: Logging & Monitoring Failures | Blockchain-style **cryptographic SHA-256 hash chaining** where each log incorporates the previous block hash; includes automated integrity auditor. |
| **Receipt Tampering** | A08: Software & Data Integrity Failures | Digitally signed cryptographic receipts using **HMAC-SHA256**. |
| **Clickjacking & Protocol Exploits** | A05: Security Misconfiguration | Hardened HTTP Security Headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `HSTS`, `CSP`). |

---

## 📂 Project Architecture

```
secure-ecommerce/
├── db.js               # SQLite Database layer (node:sqlite) + Cryptographic Hash-Chain SIEM
├── security.js         # Scrypt hashing, AES-256-GCM, HMAC-SHA256 JWT, XSS/SQLi sanitizers
├── server.js           # Hardened HTTP REST server, security headers & routing
├── package.json        # Project metadata and zero-dependency configuration
├── start.bat           # 1-click Windows server launcher
└── public/             # High-tech Cyber Security Frontend
    ├── index.html      # Responsive Single Page Application UI
    ├── style.css       # Dark glassmorphism cyber-security design system
    └── app.js          # Reactive controller, telemetry stream, Pentest Lab triggers
```

---

## 🚀 How to Run the Project

### Prerequisites
- Node.js (v22 or higher, includes native `node:sqlite` and `node:crypto`)

### Starting the Server
Open a terminal in the project directory:
```bash
cd "C:\Users\Piyush Gupta\.gemini\antigravity\scratch\secure-ecommerce"
npm start
```
*(Or double-click `start.bat` on Windows)*

Open your browser and navigate to:
```
http://localhost:3000
```

---

## 👥 Pre-Configured Demo Accounts (RBAC)

The system automatically initializes and seeds four accounts covering each privilege tier:

| Username | Password | Role | Description |
| :--- | :--- | :--- | :--- |
| `alice` | `Customer@123` | **Customer** | Can browse catalog, place orders, post reviews, and view own receipts. |
| `bob` | `Customer@123` | **Customer** | Alternate customer account used to demonstrate IDOR object-isolation. |
| `admin` | `AdminMaster@2026!` | **Store Admin** | Elevated privileges; can access inventory and all customer order records. |
| `auditor` | `AuditSecure#999` | **Security Auditor** | Can inspect SIEM hash-chain logs, run cryptographic verification, and view threat telemetry. |

> 💡 *Use the 1-click account dropdown in the top navigation bar to seamlessly switch identities during presentations.*

---

## 🧪 Interactive Attack Simulator / Pentest Lab Demo Guide

The **Pentest Lab** tab is specifically created for project demonstrations and defense presentations:

1. **SQL Injection (SQLi)**:
   - Click *Launch SQLi Attack Probe* (`' UNION SELECT id, username...`).
   - Observe the defensive telemetry terminal confirm that SQLite parameterized queries treated the string as a literal search query with 0 leaked records.
2. **Stored Cross-Site Scripting (XSS)**:
   - Click *Launch Stored XSS Attack* (`<script>fetch(...)</script>`).
   - Observe the live output showing HTML entity defanging into `&lt;script&gt;`, neutralizing script execution.
3. **Insecure Direct Object Reference (IDOR)**:
   - Switch user to `bob` and attempt to access Alice's Order #1.
   - Observe the server block the request with `HTTP 403 Forbidden` and log an unauthorized access alert.
4. **Price Tampering**:
   - Add a $245 Faraday Bag to your cart, enable *Simulate Client Price Tampering Attack ($0.01)* in the checkout modal, and click authorize.
   - Notice the backend detects the discrepancy, discards the client claim, charges the legitimate $245 total, and flags the incident in SIEM.
5. **Brute Force Lockout**:
   - Click *Launch Brute Force Attack*.
   - Watch the account lockout engage with `HTTP 423 Locked` and a 60-second cooldown timer.
6. **Tamper-Evident SIEM Audit Log**:
   - Switch to the **SIEM Hash-Chain Audit** tab.
   - Click *Verify Hash-Chain Integrity* to verify zero tampering across all blocks.
   - Click *Simulate Database Record Tampering*, then re-run verification: observe the cryptographic alert pinpointing the exact corrupted block index!

---

## 📜 Academic Evaluation Talking Points

- **Why Scrypt instead of MD5/SHA-256 for passwords?** Scrypt is memory-hard and computationally expensive, drastically resisting GPU and ASIC brute-force rainbow table attacks.
- **Why AES-256-GCM?** Galois/Counter Mode provides both confidentiality and data authenticity (integrity) via a 128-bit authentication tag.
- **Why Zero External NPM Dependencies?** A minimal attack surface mitigates supply-chain vulnerabilities (e.g. typosquatting, dependency confusion, or compromised third-party packages).

