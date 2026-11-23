const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const crypto = require('node:crypto');
const { hashPassword } = require('./security');

const dbPath = path.join(__dirname, 'ecommerce.db');
const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_secret TEXT,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      original_price REAL,
      stock INTEGER NOT NULL,
      description TEXT NOT NULL,
      specs_json TEXT,
      image_url TEXT NOT NULL,
      rating REAL NOT NULL DEFAULT 5.0,
      reviews_count INTEGER NOT NULL DEFAULT 12
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      items_json TEXT NOT NULL,
      total_amount REAL NOT NULL,
      encrypted_shipping_address TEXT NOT NULL,
      masked_card TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      digital_signature TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      sanitized_comment TEXT NOT NULL,
      rating INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(product_id) REFERENCES products(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      index_num INTEGER NOT NULL,
      timestamp TEXT NOT NULL,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      user_id INTEGER,
      ip TEXT NOT NULL,
      details TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      block_hash TEXT NOT NULL
    );
  `);

  try {
    db.exec('ALTER TABLE products ADD COLUMN specs_json TEXT;');
  } catch(e) {}

  seedData();
}

function seedData() {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount === 0) {
    const now = new Date().toISOString();
    const insertUser = db.prepare(`
      INSERT INTO users (username, password_hash, salt, role, mfa_enabled, mfa_secret, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const aarav = hashPassword('Customer@123');
    insertUser.run('aarav', aarav.hash, aarav.salt, 'customer', 0, null, now);

    const priya = hashPassword('Customer@123');
    insertUser.run('priya', priya.hash, priya.salt, 'customer', 0, null, now);

    const vikram = hashPassword('AdminMaster@2026!');
    insertUser.run('vikram_admin', vikram.hash, vikram.salt, 'admin', 1, 'JBSWY3DPEHPK3PXP', now);

    const karan = hashPassword('AuditSecure#999');
    insertUser.run('karan_auditor', karan.hash, karan.salt, 'auditor', 0, null, now);
  }

  db.exec('DELETE FROM products;');

  const insertProduct = db.prepare(`
    INSERT INTO products (title, category, price, original_price, stock, description, specs_json, image_url, rating, reviews_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const catalog = [
    {
      title: 'Apple iPhone 16 Pro Max (256 GB) - Desert Titanium',
      category: 'Mobiles & Tablets',
      price: 134900,
      original_price: 144900,
      stock: 45,
      description: 'Grade 5 Titanium finish, A18 Pro Bionic chip, 48MP Fusion camera system with 5x Telephoto, 4K 120 fps Dolby Vision recording, and hardware Secure Enclave.',
      specs: JSON.stringify({
        'Display': '6.9-inch Super Retina XDR OLED (120Hz ProMotion)',
        'Processor': 'Apple A18 Pro Bionic (3nm architecture)',
        'Storage': '256 GB NVMe',
        'Camera': '48MP Main + 48MP Ultra Wide + 12MP 5x Telephoto',
        'Battery': 'Up to 33 hours video playback, MagSafe Wireless Charging',
        'Security': 'Face ID Biometric Secure Enclave, Ceramic Shield'
      }),
      image_url: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 2420
    },
    {
      title: 'Samsung Galaxy S25 Ultra 5G (512 GB) - Titanium Gray',
      category: 'Mobiles & Tablets',
      price: 129999,
      original_price: 139999,
      stock: 38,
      description: 'Snapdragon 8 Elite, 200MP Quad Telephoto Camera, Built-in S-Pen, Galaxy AI live translation and Samsung Knox Vault hardware-isolated security.',
      specs: JSON.stringify({
        'Display': '6.8-inch Dynamic AMOLED 2X, QHD+ 120Hz',
        'Processor': 'Qualcomm Snapdragon 8 Elite for Galaxy',
        'Storage & RAM': '512 GB UFS 4.0, 12GB LPDDR5X RAM',
        'Camera': '200MP Wide + 50MP Periscope + 10MP Tele + 50MP Ultrawide',
        'Battery': '5000 mAh with 45W Fast Charging',
        'Security': 'Ultrasonic In-Display Fingerprint, Knox Vault'
      }),
      image_url: 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 1890
    },
    {
      title: 'OnePlus 13 5G (16GB RAM, 512GB) - Midnight Black',
      category: 'Mobiles & Tablets',
      price: 69999,
      original_price: 74999,
      stock: 52,
      description: 'Snapdragon 8 Elite, 2K 120Hz ProXDR Display, Hasselblad HyperTone camera system and 100W SuperVOOC lightning charging.',
      specs: JSON.stringify({
        'Display': '6.82-inch 2K 120Hz LTPO AMOLED, 4500 nits peak',
        'Processor': 'Snapdragon 8 Elite, Adreno 830 GPU',
        'Memory': '16GB LPDDR5X RAM, 512GB UFS 4.0',
        'Battery & Charging': '6000 mAh Glacier Battery, 100W wired + 50W wireless',
        'Camera': '50MP Sony LYT-808 OIS + 50MP Periscope + 50MP Ultra'
      }),
      image_url: 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?auto=format&fit=crop&w=800&q=80',
      rating: 4.7,
      reviews_count: 980
    },
    {
      title: 'Google Pixel 9 Pro XL 5G (256 GB) - Hazel',
      category: 'Mobiles & Tablets',
      price: 124999,
      original_price: 129999,
      stock: 25,
      description: 'Google Tensor G4 with Titan M2 security coprocessor, Super Actua display, triple pro camera system with Best Take and Gemini AI built-in.',
      specs: JSON.stringify({
        'Display': '6.8-inch Super Actua LTPO OLED (1-120Hz)',
        'Processor': 'Google Tensor G4, Titan M2 security',
        'Camera': '50MP Octa PD + 48MP Quad PD Ultrawide + 48MP Tele',
        'Battery': '5060 mAh with 37W Fast Charging'
      }),
      image_url: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 610
    },
    {
      title: 'Apple iPad Air 11" - M2 Chip (128GB Wi-Fi) - Space Grey',
      category: 'Mobiles & Tablets',
      price: 59900,
      original_price: 64900,
      stock: 30,
      description: 'Liquid Retina display with True Tone, Apple M2 chip, Landscape 12MP Ultra Wide camera with Center Stage and Apple Pencil Pro support.',
      specs: JSON.stringify({
        'Display': '11-inch Liquid Retina with P3 wide color',
        'Processor': 'Apple M2 (8-core CPU, 10-core GPU)',
        'Storage': '128 GB',
        'Camera': '12MP Wide back camera, 12MP Landscape front camera',
        'Authentication': 'Touch ID top button'
      }),
      image_url: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 980
    },
    {
      title: 'Apple MacBook Pro 16" - M3 Max Chip (36GB RAM, 1TB SSD)',
      category: 'Laptops & Computers',
      price: 249900,
      original_price: 269900,
      stock: 15,
      description: '16-core CPU, 40-core GPU, Liquid Retina XDR screen with 1600 nits peak brightness, 22-hour battery life and biometric Touch ID security.',
      specs: JSON.stringify({
        'Processor': 'Apple M3 Max (16-core CPU, 40-core GPU)',
        'Memory': '36GB Unified Memory',
        'Storage': '1TB High-Speed SSD',
        'Display': '16.2-inch Liquid Retina XDR (3456 x 2234)',
        'Ports': '3x Thunderbolt 4, HDMI, SDXC, MagSafe 3',
        'Battery': '100Wh lithium-polymer with 140W USB-C Adapter'
      }),
      image_url: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=800&q=80',
      rating: 5.0,
      reviews_count: 450
    },
    {
      title: 'Dell XPS 15 OLED Touch Laptop (Intel Core i9, 32GB, RTX 4070)',
      category: 'Laptops & Computers',
      price: 184990,
      original_price: 204990,
      stock: 20,
      description: '3.5K OLED InfinityEdge touch display, CNC cut aluminum unibody, carbon fiber palmrest, TPM 2.0 cryptoprocessor and Windows Hello IR login.',
      specs: JSON.stringify({
        'Processor': '13th Gen Intel Core i9-13900H (14 Cores, 20 Threads)',
        'Graphics': 'NVIDIA GeForce RTX 4070 8GB GDDR6',
        'Display': '15.6-inch 3.5K (3456 x 2160) OLED Touch 400 nits',
        'RAM & Storage': '32GB DDR5 4800MHz, 1TB PCIe NVMe SSD',
        'Chassis': 'Machined aluminum platinum silver with carbon fiber'
      }),
      image_url: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&w=800&q=80',
      rating: 4.7,
      reviews_count: 310
    },
    {
      title: 'Apple MacBook Air 13" - M3 Chip (16GB RAM, 512GB SSD) Midnight',
      category: 'Laptops & Computers',
      price: 124900,
      original_price: 134900,
      stock: 35,
      description: 'Strikingly thin design with fast Apple M3 silicon, up to 18 hours of battery life, Liquid Retina display, and MagSafe 3 charging port.',
      specs: JSON.stringify({
        'Processor': 'Apple M3 (8-core CPU, 10-core GPU)',
        'RAM & Storage': '16GB Unified Memory, 512GB SSD',
        'Display': '13.6-inch Liquid Retina with 500 nits',
        'Weight': 'Only 1.24 kg'
      }),
      image_url: 'https://images.unsplash.com/photo-1611186871348-b1ce696e52c9?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 820
    },
    {
      title: 'ASUS ROG Zephyrus G16 OLED Gaming Laptop (RTX 4080)',
      category: 'Laptops & Computers',
      price: 199990,
      original_price: 224990,
      stock: 16,
      description: 'Intel Core Ultra 9, NVIDIA GeForce RTX 4080 12GB, 2.5K 240Hz ROG Nebula OLED display, CNC aluminum body.',
      specs: JSON.stringify({
        'CPU': 'Intel Core Ultra 9 Processor 185H',
        'GPU': 'NVIDIA GeForce RTX 4080 12GB GDDR6',
        'Display': '16-inch 2.5K (2560 x 1600) OLED 240Hz 0.2ms',
        'Memory': '32GB LPDDR5X, 1TB PCIe 4.0 NVMe M.2 SSD'
      }),
      image_url: 'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 290
    },
    {
      title: 'Lenovo Legion Pro 7i Gaming Laptop (Core i9, 32GB, RTX 4080)',
      category: 'Laptops & Computers',
      price: 219990,
      original_price: 239990,
      stock: 12,
      description: '14th Gen Intel Core i9-14900HX, 16-inch WQXGA 240Hz PureSight Gaming display, Coldfront 5.0 vapor chamber cooling technology.',
      specs: JSON.stringify({
        'Processor': 'Intel Core i9-14900HX (24 cores, up to 5.8 GHz)',
        'GPU': 'NVIDIA GeForce RTX 4080 12GB (175W TGP)',
        'Display': '16" 2.5K 240Hz 500 nits 100% DCI-P3',
        'Storage': '1TB NVMe PCIe Gen 4 SSD'
      }),
      image_url: 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 180
    },
    {
      title: 'Sony WH-1000XM5 Wireless Active Noise Cancelling Headphones',
      category: 'Headphones & Audio',
      price: 29990,
      original_price: 34990,
      stock: 65,
      description: 'Dual noise sensor technology, Auto NC Optimizer, 30 hours battery, LDAC Hi-Res Wireless Audio support and multipoint Bluetooth pairing.',
      specs: JSON.stringify({
        'Driver Unit': '30mm Carbon fiber dome driver',
        'Noise Cancelling': 'HD Noise Cancelling Processor QN1 + V1',
        'Battery Life': 'Up to 30 hours with ANC on, 3-min quick charge for 3 hours',
        'Microphones': '8 beamforming mics with AI noise reduction',
        'Bluetooth': 'Version 5.2 with LDAC, AAC, SBC codec support'
      }),
      image_url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 3410
    },
    {
      title: 'Apple AirPods Pro (2nd Gen) with MagSafe Case USB-C',
      category: 'Headphones & Audio',
      price: 24900,
      original_price: 26900,
      stock: 75,
      description: 'Apple H2 chip, 2x more Active Noise Cancellation, Adaptive Audio, Conversation Awareness, Personalized Spatial Audio with dynamic head tracking.',
      specs: JSON.stringify({
        'Audio Tech': 'Custom high-excursion Apple driver and amplifier',
        'Chip': 'Apple H2 headphone chip, U1 chip in MagSafe Case',
        'Battery': 'Up to 6 hours listening on single charge, 30h with case',
        'Sweat & Water': 'IP54 dust, sweat, and water resistant'
      }),
      image_url: 'https://images.unsplash.com/photo-1600294037681-c80b4cb5b434?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 5120
    },
    {
      title: 'boAt Nirvana Ion ANC True Wireless Earbuds (120H Playtime)',
      category: 'Headphones & Audio',
      price: 2499,
      original_price: 7990,
      stock: 120,
      description: 'Crystal Bionic Sound powered by HiFi DSP, 32dB Active Noise Cancellation, 4 Mics ENx Quad Tech and dual EQ modes.',
      specs: JSON.stringify({
        'Playtime': 'Up to 120 hours total playtime (24h on earbuds alone)',
        'ANC': 'Up to 32dB active noise cancellation',
        'Drivers': '10mm dual drivers with HiFi DSP sound',
        'Latency': '60ms BEAST mode for low latency gaming'
      }),
      image_url: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80',
      rating: 4.6,
      reviews_count: 8900
    },
    {
      title: 'Bose QuietComfort Ultra Wireless Noise Cancelling Headphones',
      category: 'Headphones & Audio',
      price: 34900,
      original_price: 39900,
      stock: 30,
      description: 'Breakthrough spatialized audio for immersive listening, world-class active noise cancellation with CustomTune technology, luxurious materials.',
      specs: JSON.stringify({
        'Audio': 'Bose Immersive Spatial Audio',
        'Noise Cancellation': 'Quiet, Aware, and Immersion modes',
        'Battery': 'Up to 24 hours (18 hours with Immersive Audio)',
        'Microphones': 'Advanced microphone array for clear calls'
      }),
      image_url: 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 940
    },
    {
      title: 'Marshall Stanmore III Bluetooth Home Speaker - Black',
      category: 'Headphones & Audio',
      price: 31999,
      original_price: 35999,
      stock: 22,
      description: 'Re-engineered for a wider stereo soundstage, dynamic loudness balance, iconic vintage Marshall brass knobs, Bluetooth 5.2 and RCA input.',
      specs: JSON.stringify({
        'Power': '50 Watt Class D amplifier for woofer, 2x 15 Watt for tweeters',
        'Connectivity': 'Bluetooth 5.2, 3.5mm AUX, RCA input',
        'Cabinet': 'Bass-reflex vintage textured vinyl and brass details'
      }),
      image_url: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 730
    },
    {
      title: 'Apple Watch Ultra 2 GPS + Cellular 49mm Titanium Case',
      category: 'Smartwatches & Fitness',
      price: 89900,
      original_price: 94900,
      stock: 25,
      description: 'Rugged lightweight titanium, dual-frequency precision GPS, up to 72 hours battery and 100m water resistance for outdoor exploration.',
      specs: JSON.stringify({
        'Case': '49mm aerospace-grade titanium with sapphire crystal',
        'Display': 'Always-On Retina display, 3000 nits peak',
        'Chip': 'S9 SiP with 64-bit dual-core processor, Double tap gesture',
        'Water Resistance': '100m water resistant, EN13319 certified for diving'
      }),
      image_url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 670
    },
    {
      title: 'Samsung Galaxy Watch 7 (44mm Bluetooth) - Green',
      category: 'Smartwatches & Fitness',
      price: 29999,
      original_price: 32999,
      stock: 40,
      description: 'BioActive Sensor, Sleep Apnea tracking, Dual-Frequency GPS, 3nm processor with Wear OS powered by Samsung.',
      specs: JSON.stringify({
        'Case': '44mm Armor Aluminum with Sapphire Crystal',
        'Processor': 'Exynos W1000 (3nm, 5-Core)',
        'Sensors': 'BioActive Sensor (Optical Heart + Electrical Heart + Bioimpedance)',
        'OS': 'Wear OS 5 with One UI 6 Watch'
      }),
      image_url: 'https://images.unsplash.com/photo-1508685096489-7aacd43bd3b1?auto=format&fit=crop&w=800&q=80',
      rating: 4.7,
      reviews_count: 1140
    },
    {
      title: 'OnePlus Watch 2 (Dual-Engine Architecture) - Radiant Steel',
      category: 'Smartwatches & Fitness',
      price: 22999,
      original_price: 24999,
      stock: 35,
      description: 'Dual-engine Snapdragon W5 + BES2700 chipset providing up to 100 hours of battery life in Smart Mode, Wear OS 4, and sapphire crystal glass.',
      specs: JSON.stringify({
        'Battery': 'Up to 100 hours Smart Mode, 12 days Power Saver',
        'Chipset': 'Snapdragon W5 Gen 1 + BES2700 efficiency chip',
        'Case': 'Stainless steel chassis with sapphire crystal face',
        'GPS': 'Dual-frequency L1 + L5 precision positioning'
      }),
      image_url: 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=800&q=80',
      rating: 4.6,
      reviews_count: 510
    },
    {
      title: 'Noise ColorFit Pro 5 Max AMOLED Bluetooth Calling Smartwatch',
      category: 'Smartwatches & Fitness',
      price: 3999,
      original_price: 9999,
      stock: 80,
      description: '1.96-inch AMOLED display with post-training workout analysis, rapid health monitoring sensor, and TruSync Bluetooth calling.',
      specs: JSON.stringify({
        'Display': '1.96" AMOLED with Always-On Display',
        'Health Suite': '24x7 Heart Rate, SpO2, Sleep and Stress tracker',
        'Battery': 'Up to 7 days battery life'
      }),
      image_url: 'https://images.unsplash.com/photo-1510017803434-a899398421b3?auto=format&fit=crop&w=800&q=80',
      rating: 4.5,
      reviews_count: 2200
    },
    {
      title: 'Sony PlayStation 5 Pro Console (2TB High-Speed SSD)',
      category: 'Gaming & Accessories',
      price: 68990,
      original_price: 72990,
      stock: 18,
      description: 'PlayStation Spectral Super Resolution (PSSR), advanced 60fps 4K ray tracing, custom 2TB NVMe SSD storage.',
      specs: JSON.stringify({
        'GPU': 'Enhanced GPU with 67% more Compute Units',
        'Ray Tracing': 'Advanced 2-3x speed ray tracing hardware',
        'Storage': '2TB Ultra-High Speed NVMe SSD (5.5GB/s raw)',
        'Video Output': 'Support for 4K 120Hz TVs, 8K TVs, VRR'
      }),
      image_url: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 820
    },
    {
      title: 'Xbox Series X 1TB Gaming Console (Carbon Black)',
      category: 'Gaming & Accessories',
      price: 52990,
      original_price: 55990,
      stock: 20,
      description: '12 teraflops of raw graphic processing power, DirectX ray tracing, custom 1TB SSD, and 4K gaming at up to 120 frames per second.',
      specs: JSON.stringify({
        'Processor': 'Custom 8-core AMD Zen 2 CPU @ 3.8 GHz',
        'Graphics': '12 TFLOPS, 52 CUs @ 1.825 GHz Custom RDNA 2',
        'Storage': '1TB Custom NVMe SSD with Xbox Velocity Architecture'
      }),
      image_url: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 670
    },
    {
      title: 'Keychron Q1 Pro Wireless Custom Mechanical Keyboard',
      category: 'Gaming & Accessories',
      price: 18990,
      original_price: 21990,
      stock: 35,
      description: 'Full CNC aluminum body, QMK/VIA key remapping, hot-swappable mechanical switches, RGB, Bluetooth 5.1.',
      specs: JSON.stringify({
        'Body': 'Full CNC machined 6063 aluminum',
        'Connectivity': 'Bluetooth 5.1 & Type-C wired',
        'Switches': 'Keychron K Pro Red / Brown pre-lubed',
        'Mounting': 'Double-Gasket design with acoustic foam'
      }),
      image_url: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 510
    },
    {
      title: 'Logitech MX Master 3S Wireless Bluetooth Mouse',
      category: 'Gaming & Accessories',
      price: 9495,
      original_price: 10995,
      stock: 55,
      description: 'Quiet Click technology, 8K DPI Darkfield any-surface sensor, MagSpeed electromagnetic scroll wheel.',
      specs: JSON.stringify({
        'Sensor': 'Darkfield high precision 8000 DPI (tracks on glass)',
        'Buttons': '7 buttons with gesture button and thumb wheel',
        'Battery': 'Rechargeable Li-Po (500 mAh) up to 70 days on full charge',
        'Connection': 'Bluetooth Low Energy & Logi Bolt USB Receiver'
      }),
      image_url: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 1450
    },
    {
      title: 'YubiKey 5C NFC Dual Hardware Security Token',
      category: 'Security & Privacy',
      price: 5499,
      original_price: 6499,
      stock: 70,
      description: 'FIDO2 / WebAuthn and U2F two-factor hardware authentication, protects against phishing and session hijacking.',
      specs: JSON.stringify({
        'Interface': 'USB-C and NFC contactless',
        'Cryptographic Standards': 'FIDO2, FIDO U2F, Smart Card (PIV), OTP, OpenPGP',
        'Form Factor': 'IP68 water resistant, crush resistant fiberglass reinforced'
      }),
      image_url: 'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 640
    },
    {
      title: 'IronKey D300S Hardware Encrypted USB 3.0 128GB',
      category: 'Security & Privacy',
      price: 15999,
      original_price: 18999,
      stock: 25,
      description: 'FIPS 140-2 Level 3 certified military-grade 256-bit XTS-AES hardware encryption with tamper-evident epoxy seal and brute-force self-destruct.',
      specs: JSON.stringify({
        'Encryption': '256-bit AES XTS hardware-based encryption',
        'Certification': 'FIPS 140-2 Level 3 military validated',
        'Casing': 'Zinc waterproof casing up to 4 feet depth'
      }),
      image_url: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 310
    },
    {
      title: 'Mission Darkness TitanRF Faraday Defense Backpack',
      category: 'Security & Privacy',
      price: 19999,
      original_price: 24999,
      stock: 18,
      description: 'Dual-layer TitanRF Faraday fabric blocks WiFi (2.4 & 5GHz), Bluetooth, GPS, RFID, and 5G cellular signals from remote tracking and extraction.',
      specs: JSON.stringify({
        'Shielding': 'Blocks WiFi, Bluetooth, Cell (5G), GPS, RFID, Radio signals',
        'Attenuation': '60-80dB average attenuation',
        'Material': 'Water-resistant 1000D ballistic nylon exterior'
      }),
      image_url: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=800&q=80',
      rating: 4.7,
      reviews_count: 140
    },
    {
      title: 'OnlyKey Color Hardware Password Manager & 2FA Token',
      category: 'Security & Privacy',
      price: 6499,
      original_price: 7999,
      stock: 35,
      description: 'Physical PIN-protected hardware password manager and two-factor authentication key with encrypted on-board memory and self-destruct mechanism.',
      specs: JSON.stringify({
        'PIN Protection': 'Direct hardware keypad input resists keyloggers',
        'Storage': 'Stores up to 24 encrypted accounts & passwords',
        'Supported 2FA': 'FIDO2, U2F, Yubico OTP, TOTP'
      }),
      image_url: 'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 195
    },
    {
      title: 'Ledger Nano X Hardware Security & Cold Storage Wallet',
      category: 'Security & Privacy',
      price: 15999,
      original_price: 18999,
      stock: 40,
      description: 'CC EAL5+ certified secure element chip with encrypted Bluetooth connection for offline key isolation and hardware authentication.',
      specs: JSON.stringify({
        'Security Chip': 'ST33J2M0 CC EAL5+ certified chip',
        'Connectivity': 'Bluetooth Low Energy & USB Type-C',
        'Screen': '128 x 64 pixels OLED display'
      }),
      image_url: 'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 480
    },
    {
      title: 'SteelSeries Arctis Nova Pro Wireless High-Res Gaming Headset',
      category: 'Gaming & Accessories',
      price: 33999,
      original_price: 39999,
      stock: 22,
      description: 'Infinity Power System hot-swap dual batteries, Active Noise Cancellation, and 360-degree Spatial Audio with GameDAC Gen 2.',
      specs: JSON.stringify({
        'Drivers': '40mm Neodymium Drivers',
        'Frequency Response': '10-40,000 Hz Hi-Res certified',
        'Battery Life': 'Unlimited via 2 hot-swappable batteries'
      }),
      image_url: 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 260
    },
    {
      title: 'Garmin Fenix 7X Pro Solar Multisport GPS Rugged Smartwatch',
      category: 'Smartwatches & Fitness',
      price: 89990,
      original_price: 99990,
      stock: 14,
      description: 'Power Sapphire solar charging lens, built-in LED flashlight, multi-band GNSS satIQ technology, and 37-day battery life.',
      specs: JSON.stringify({
        'Lens Material': 'Power Sapphire solar charging glass',
        'Bezel': 'DLC Titanium with fiber-reinforced polymer',
        'Battery Life': 'Up to 37 days in smartwatch mode with solar'
      }),
      image_url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
      rating: 4.9,
      reviews_count: 310
    },
    {
      title: 'Sony WF-1000XM5 True Wireless Noise Cancelling Earbuds',
      category: 'Headphones & Audio',
      price: 21990,
      original_price: 24990,
      stock: 38,
      description: 'Dual feedback microphones, Integrated Processor V2 with QN2e HD Noise Cancelling processor and Dynamic Driver X.',
      specs: JSON.stringify({
        'Audio Processor': 'Dual Integrated Processor V2 + HD QN2e',
        'Codec': 'LDAC, AAC, SBC, LC3 Hi-Res Wireless',
        'Battery': '8 hours + 16 hours case with quick charge'
      }),
      image_url: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=800&q=80',
      rating: 4.7,
      reviews_count: 520
    },
    {
      title: 'OnePlus Pad 2 (12GB RAM, 256GB Storage) 3K 144Hz Display',
      category: 'Mobiles & Tablets',
      price: 42999,
      original_price: 47999,
      stock: 29,
      description: 'Snapdragon 8 Gen 3 flagship platform, 12.1-inch 3K 144Hz 7:5 ReadFit display with 6 stereo speakers and 67W SUPERVOOC charging.',
      specs: JSON.stringify({
        'Display': '12.1-inch 3K 3000x2120 144Hz 7:5 ReadFit',
        'Processor': 'Qualcomm Snapdragon 8 Gen 3 (4nm)',
        'Battery': '9510 mAh with 67W SUPERVOOC flash charge'
      }),
      image_url: 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 230
    },
    {
      title: 'ASUS Zenbook 14 OLED (Intel Core Ultra 7, 16GB, 1TB SSD)',
      category: 'Laptops & Computers',
      price: 99990,
      original_price: 114990,
      stock: 20,
      description: 'Intel Core Ultra 7 155H with Intel AI Boost NPU, 14-inch 3K 120Hz Lumina OLED display, 75Wh battery in ultra-slim 1.2kg chassis.',
      specs: JSON.stringify({
        'Display': '14-inch 3K (2880 x 1800) 120Hz 16:10 OLED 400 nits',
        'Processor': 'Intel Core Ultra 7 155H with AI Boost NPU',
        'Weight': '1.2 kg all-metal chassis'
      }),
      image_url: 'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?auto=format&fit=crop&w=800&q=80',
      rating: 4.8,
      reviews_count: 175
    }
  ];

  for (const p of catalog) {
    insertProduct.run(
      p.title,
      p.category,
      p.price,
      p.original_price,
      p.stock,
      p.description,
      p.specs,
      p.image_url,
      p.rating,
      p.reviews_count
    );
  }

  const logCount = db.prepare('SELECT COUNT(*) as count FROM security_audit_logs').get().count;
  if (logCount === 0) {
    addSecurityAuditLog('GENESIS_BLOCK', 'INFO', null, '127.0.0.1', 'Security audit hash-chain initialized.');
  }
}

function addSecurityAuditLog(eventType, severity, userId, ip, details) {
  const lastBlock = db.prepare('SELECT * FROM security_audit_logs ORDER BY id DESC LIMIT 1').get();
  const prevHash = lastBlock ? lastBlock.block_hash : '0000000000000000000000000000000000000000000000000000000000000000';
  const nextIndex = lastBlock ? lastBlock.index_num + 1 : 0;
  const timestamp = new Date().toISOString();

  const payloadToHash = `${prevHash}|${nextIndex}|${timestamp}|${eventType}|${severity}|${userId || 'anon'}|${ip}|${details}`;
  const blockHash = crypto.createHash('sha256').update(payloadToHash).digest('hex');

  const stmt = db.prepare(`
    INSERT INTO security_audit_logs (index_num, timestamp, event_type, severity, user_id, ip, details, prev_hash, block_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(nextIndex, timestamp, eventType, severity, userId || null, ip, details, prevHash, blockHash);
  return { index: nextIndex, blockHash, prevHash, timestamp, eventType, severity, details };
}

function verifyAuditChainIntegrity() {
  const logs = db.prepare('SELECT * FROM security_audit_logs ORDER BY index_num ASC').all();
  let expectedPrevHash = '0000000000000000000000000000000000000000000000000000000000000000';

  for (let i = 0; i < logs.length; i++) {
    const entry = logs[i];
    if (entry.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        tamperedIndex: entry.index_num,
        error: `Broken link in hash chain at log index ${entry.index_num}. Expected ${expectedPrevHash.slice(0, 16)}..., got ${entry.prev_hash.slice(0, 16)}...`
      };
    }

    const payload = `${entry.prev_hash}|${entry.index_num}|${entry.timestamp}|${entry.event_type}|${entry.severity}|${entry.user_id || 'anon'}|${entry.ip}|${entry.details}`;
    const recalculatedHash = crypto.createHash('sha256').update(payload).digest('hex');

    if (recalculatedHash !== entry.block_hash) {
      return {
        valid: false,
        tamperedIndex: entry.index_num,
        error: `Tampered log content detected at log index ${entry.index_num}. Hash mismatch.`
      };
    }

    expectedPrevHash = entry.block_hash;
  }

  return {
    valid: true,
    totalBlocksChecked: logs.length,
    latestBlockHash: expectedPrevHash
  };
}

function simulateLogTampering() {
  const row = db.prepare('SELECT * FROM security_audit_logs WHERE index_num > 0 ORDER BY id DESC LIMIT 1').get();
  if (!row) return { success: false, reason: 'No alterable logs found' };

  db.prepare(`
    UPDATE security_audit_logs
    SET details = details || ' [TAMPERED_BY_ATTACKER_INTRUSION]'
    WHERE id = ?
  `).run(row.id);

  return { success: true, tamperedIndex: row.index_num };
}

function deleteOrderById(orderId, userId, userRole) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return { success: false, status: 404, error: 'Order not found' };

  if (order.user_id !== userId && userRole !== 'admin') {
    return { success: false, status: 403, error: 'Unauthorized to delete this order' };
  }

  db.prepare('DELETE FROM orders WHERE id = ?').run(orderId);
  return { success: true };
}

module.exports = {
  db,
  initDatabase,
  addSecurityAuditLog,
  verifyAuditChainIntegrity,
  simulateLogTampering,
  deleteOrderById
};
