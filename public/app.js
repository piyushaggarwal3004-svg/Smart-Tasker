const state = {
  currentUser: null,
  authMode: 'signin',
  cart: [],
  products: [],
  activeCategory: 'All',
  searchQuery: '',
  activeTab: 'home',
  selectedProduct: null
};

const DEMO_CREDENTIALS = {
  aarav: { username: 'aarav', password: 'Customer@123', role: 'customer' },
  priya: { username: 'priya', password: 'Customer@123', role: 'customer' },
  vikram_admin: { username: 'vikram_admin', password: 'AdminMaster@2026!', role: 'admin' },
  karan_auditor: { username: 'karan_auditor', password: 'AuditSecure#999', role: 'auditor' }
};

function formatINR(val) {
  return '₹' + Number(val).toLocaleString('en-IN');
}

document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  setupNavigation();
  setupSearchAndFilters();
  setupCartModal();

  renderUserHeader();
  await loadProducts();
  await loadSecurityHeaders();
  await loadAuditLogs();

  const hasVisited = sessionStorage.getItem('hasVisitedBefore');
  if (!hasVisited) {
    sessionStorage.setItem('hasVisitedBefore', 'true');
    openAuthModal();
  }
});

function initTheme() {
  const saved = localStorage.getItem('cybershield_theme') || 'dark';
  if (saved === 'light') {
    document.body.classList.add('light-theme');
  }
  updateThemeIcon();
}

function toggleTheme() {
  document.body.classList.toggle('light-theme');
  const isLight = document.body.classList.contains('light-theme');
  localStorage.setItem('cybershield_theme', isLight ? 'light' : 'dark');
  updateThemeIcon();
}

function updateThemeIcon() {
  const btn = document.getElementById('themeToggleBtn');
  if (!btn) return;
  const isLight = document.body.classList.contains('light-theme');
  btn.textContent = isLight ? '🌙' : '☀️';
  btn.title = isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode';
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast-msg ${type}`;
  
  const icon = type === 'success' ? '✅' : type === 'danger' ? '🚨' : 'ℹ️';
  toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 350);
  }, 4000);
}

function setupNavigation() {
  const tabs = document.querySelectorAll('.nav-tab-btn');
  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      switchTab(targetTab);
    });
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;
  if (window.history && window.history.pushState) {
    const url = '#' + tabId;
    if (location.hash !== url) history.pushState({ tab: tabId }, '', url);
  }
  
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    if (btn.getAttribute('data-tab') === tabId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  document.querySelectorAll('.tab-content').forEach(section => {
    section.style.display = section.id === `tab-${tabId}` ? 'block' : 'none';
  });

  if (tabId === 'orders') {
    loadOrders();
  } else if (tabId === 'security') {
    loadSecurityHeaders();
    loadAuditLogs();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function filterAndSwitch(category) {
  state.activeCategory = category;
  document.querySelectorAll('#categoryFilter .cat-btn').forEach(btn => {
    if (btn.getAttribute('data-cat') === category) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  switchTab('store');
  filterProducts();
}

function switchSecTab(subTabId) {
  document.querySelectorAll('#tab-security .cat-btn').forEach(btn => {
    if (btn.getAttribute('data-sectab') === subTabId) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  document.querySelectorAll('.sec-subtab-content').forEach(content => {
    content.style.display = content.id === `sec-${subTabId}` ? 'block' : 'none';
  });
  if (subTabId === 'defense') loadSecurityHeaders();
  if (subTabId === 'siem') loadAuditLogs();
}

function renderUserHeader() {
  const section = document.getElementById('userHeaderSection');
  if (!section) return;

  if (state.currentUser) {
    section.innerHTML = `
      <div class="user-badge" onclick="openAuthModal()" title="Switch account">
        <div class="user-avatar-circle">${state.currentUser.username.charAt(0).toUpperCase()}</div>
        <span style="font-weight: 600;">${state.currentUser.username}</span>
        <span style="font-size: 0.68rem; color: #60a5fa; text-transform: uppercase;">[${state.currentUser.role}]</span>
        <button onclick="event.stopPropagation(); logoutUser();" class="btn btn-outline" style="padding: 0.15rem 0.5rem; font-size: 0.72rem; border-radius: 4px; margin-left: 0.35rem;">
          Sign Out
        </button>
      </div>
    `;
  } else {
    section.innerHTML = `
      <button class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;" onclick="openAuthModal()">
        <span>👤</span> Sign In
      </button>
    `;
  }
}

function openAuthModal() {
  document.getElementById('authModal').classList.add('open');
}

function closeAuthModal() {
  document.getElementById('authModal').classList.remove('open');
}

function switchAuthMode(mode) {
  state.authMode = mode;
  const isSignIn = mode === 'signin';
  
  document.getElementById('tabBtnSignIn').className = isSignIn ? 'active' : '';
  document.getElementById('tabBtnSignUp').className = !isSignIn ? 'active' : '';
  
  document.getElementById('authModalHeading').textContent = isSignIn ? 'Sign In to CYBERSHIELD' : 'Create Customer Account';
  document.getElementById('authSubmitBtn').textContent = isSignIn ? 'Sign In' : 'Register Account';
  
  document.getElementById('passwordPolicyHelp').style.display = isSignIn ? 'none' : 'block';
}

async function loginDemoAccount(key) {
  const creds = DEMO_CREDENTIALS[key];
  if (!creds) return;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: creds.username,
        password: creds.password
      })
    });

    const data = await res.json();
    if (res.ok) {
      state.currentUser = {
        token: data.token,
        username: data.user.username,
        role: data.user.role,
        id: data.user.id
      };
      renderUserHeader();
      closeAuthModal();
      showToast(`Logged in as ${data.user.username} (${data.user.role})`, 'success');
      if (state.activeTab === 'orders') loadOrders();
    } else {
      showToast(data.error || 'Login failed', 'danger');
    }
  } catch (e) {
    showToast('Failed to authenticate demo profile', 'danger');
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;

  if (!username || !password) return;

  const endpoint = state.authMode === 'signin' ? '/api/auth/login' : '/api/auth/register';

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (res.ok) {
      if (state.authMode === 'signin') {
        state.currentUser = {
          token: data.token,
          username: data.user.username,
          role: data.user.role,
          id: data.user.id
        };
        renderUserHeader();
        closeAuthModal();
        showToast(`Welcome back, ${data.user.username}!`, 'success');
        if (state.activeTab === 'orders') loadOrders();
      } else {
        showToast('Registration successful! Please sign in.', 'success');
        switchAuthMode('signin');
        document.getElementById('authUsername').value = username;
        document.getElementById('authPassword').value = '';
      }
    } else {
      showToast(data.error || 'Authentication error', 'danger');
    }
  } catch (err) {
    showToast('Authentication network error', 'danger');
  }
}

function logoutUser() {
  state.currentUser = null;
  renderUserHeader();
  showToast('Logged out successfully', 'info');
  if (state.activeTab === 'orders') {
    document.getElementById('ordersContainer').innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 3rem 1rem;">
        <p style="font-size: 1.15rem; font-weight: 600; color: var(--text-main); margin-bottom: 0.5rem;">Signed Out</p>
        <p style="font-size: 0.85rem; margin-bottom: 1.25rem;">Sign in to view confidential orders and receipts.</p>
        <button class="btn btn-primary" onclick="openAuthModal()">Sign In</button>
      </div>
    `;
  }
}

function setupSearchAndFilters() {
  const searchInput = document.getElementById('searchInput');
  let debounceTimeout = null;

  searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimeout);
    debounceTimeout = setTimeout(() => {
      state.searchQuery = e.target.value.trim().toLowerCase();
      if (state.activeTab !== 'store') {
        switchTab('store');
      }
      filterProducts();
    }, 250);
  });

  // Browser back/forward button support
  window.addEventListener('popstate', (e) => {
    const tab = (e.state && e.state.tab) || 'home';
    state.activeTab = tab;
    document.querySelectorAll('.nav-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.tab-content').forEach(section => {
      section.style.display = section.id === 'tab-' + tab ? 'block' : 'none';
    });
    if (tab === 'orders') loadOrders();
    else if (tab === 'security') { loadSecurityHeaders(); loadAuditLogs(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const catBtns = document.querySelectorAll('#categoryFilter .cat-btn');
  catBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      catBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeCategory = btn.getAttribute('data-cat');
      filterProducts();
    });
  });
}

async function loadProducts() {
  try {
    const res = await fetch('/api/products');
    const data = await res.json();
    if (res.ok) {
      state.products = data.products;
      filterProducts();
      renderHomeFeatured(data.products);
    }
  } catch (e) {
    console.error('Failed to load products', e);
  }
}

function filterProducts() {
  let filtered = state.products;

  if (state.activeCategory !== 'All') {
    filtered = filtered.filter(p => p.category === state.activeCategory);
  }

  if (state.searchQuery) {
    filtered = filtered.filter(p => 
      p.title.toLowerCase().includes(state.searchQuery) ||
      p.description.toLowerCase().includes(state.searchQuery) ||
      p.category.toLowerCase().includes(state.searchQuery)
    );
  }

  renderProducts(filtered);
}

function renderHomeFeatured(products) {
  const container = document.getElementById('homeFeaturedGrid');
  if (!container) return;
  container.innerHTML = '';

  const featured = products.slice(0, 4);
  featured.forEach(p => {
    const card = document.createElement('div');
    card.className = 'product-card';

    const discountBadge = p.original_price && p.original_price > p.price
      ? `<span class="badge-discount">${Math.round(((p.original_price - p.price) / p.original_price) * 100)}% OFF</span>`
      : '';

    const originalPriceHtml = p.original_price
      ? `<span class="strike-inr">${formatINR(p.original_price)}</span>`
      : '';

    card.innerHTML = `
      <div class="card-img-wrap" onclick="openProductModal(${p.id})">
        <img class="card-img" src="${p.image_url}" alt="${p.title}" loading="lazy">
        ${discountBadge}
        <span class="badge-cat-label">${p.category}</span>
      </div>
      <div class="card-body">
        <div class="rating-line">
          <span>★</span> <span>${p.rating.toFixed(1)}</span>
          <span class="rating-count">(${p.reviews_count || 120})</span>
        </div>
        <h4 class="product-name" onclick="openProductModal(${p.id})">${p.title}</h4>
        <p class="product-snippet">${p.description}</p>
        <div class="price-row">
          <span class="current-inr">${formatINR(p.price)}</span>
          ${originalPriceHtml}
        </div>
        <div class="delivery-tag">🚚 Free Delivery in 24 Hours</div>
        <div class="card-actions">
          <button class="btn btn-outline" style="flex:1; padding: 0.5rem 0.5rem; font-size: 0.8rem;" onclick="openProductModal(${p.id})">
            Details
          </button>
          <button class="btn btn-primary" style="flex:1.2; padding: 0.5rem 0.5rem; font-size: 0.8rem;" onclick="addToCart(${p.id}); showToast('Added to cart', 'success');">
            Add to Cart
          </button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function renderProducts(products) {
  const grid = document.getElementById('productGrid');
  grid.innerHTML = '';

  if (products.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 4rem 1rem;">
        <div style="font-size: 3rem; margin-bottom: 0.75rem;">🔍</div>
        <p style="font-size: 1.25rem; font-weight: 700; color: var(--text-main); margin-bottom: 0.35rem;">No products match your search</p>
        <p style="font-size: 0.88rem;">Try checking different categories or keywords.</p>
      </div>
    `;
    return;
  }

  products.forEach(p => {
    const card = document.createElement('div');
    card.className = 'product-card';

    const discountBadge = p.original_price && p.original_price > p.price
      ? `<span class="badge-discount">${Math.round(((p.original_price - p.price) / p.original_price) * 100)}% OFF</span>`
      : '';

    const originalPriceHtml = p.original_price
      ? `<span class="strike-inr">${formatINR(p.original_price)}</span>`
      : '';

    card.innerHTML = `
      <div class="card-img-wrap" onclick="openProductModal(${p.id})">
        <img class="card-img" src="${p.image_url}" alt="${p.title}" loading="lazy">
        ${discountBadge}
        <span class="badge-cat-label">${p.category}</span>
      </div>
      <div class="card-body">
        <div class="rating-line">
          <span>★</span> <span>${p.rating.toFixed(1)}</span>
          <span class="rating-count">(${p.reviews_count || 42})</span>
        </div>
        <h4 class="product-name" onclick="openProductModal(${p.id})">${p.title}</h4>
        <p class="product-snippet">${p.description}</p>
        <div class="price-row">
          <span class="current-inr">${formatINR(p.price)}</span>
          ${originalPriceHtml}
        </div>
        <div class="delivery-tag">🚚 Free Delivery in 24 Hours</div>
        <div class="card-actions">
          <button class="btn btn-outline" style="flex:1; padding: 0.45rem 0.5rem; font-size: 0.8rem;" onclick="openProductModal(${p.id})">
            Details
          </button>
          <button class="btn btn-primary" style="flex:1.2; padding: 0.45rem 0.5rem; font-size: 0.8rem;" onclick="addToCart(${p.id}); showToast('Added to cart', 'success');">
            Add to Cart
          </button>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });
}

async function openProductModal(productId) {
  try {
    const res = await fetch(`/api/products/${productId}`);
    const data = await res.json();
    if (!res.ok) return;

    const p = data.product;
    state.selectedProduct = p;

    document.getElementById('modalBreadcrumb').textContent = `Home > ${p.category} > ${p.title}`;
    document.getElementById('modalProductTitle').textContent = p.title;
    document.getElementById('modalProductCategory').textContent = p.category;
    document.getElementById('modalProductDesc').textContent = p.description;
    document.getElementById('modalProductPrice').textContent = formatINR(p.price);
    document.getElementById('modalProductImg').src = p.image_url;

    if (p.original_price && p.original_price > p.price) {
      document.getElementById('modalProductOriginalPrice').textContent = formatINR(p.original_price);
      document.getElementById('modalProductOriginalPrice').style.display = 'inline';
      const pct = Math.round(((p.original_price - p.price) / p.original_price) * 100);
      document.getElementById('modalProductDiscountBadge').textContent = `${pct}% OFF`;
      document.getElementById('modalProductDiscountBadge').style.display = 'inline-block';
    } else {
      document.getElementById('modalProductOriginalPrice').style.display = 'none';
      document.getElementById('modalProductDiscountBadge').style.display = 'none';
    }

    document.getElementById('modalProductRating').textContent = `★ ${p.rating.toFixed(1)}`;
    document.getElementById('modalProductReviewsCount').textContent = `${(p.reviews_count || 1200).toLocaleString('en-IN')} ratings & verified reviews`;

    document.getElementById('modalAddToCartBtn').onclick = () => {
      addToCart(p.id);
      showToast(`Added ${p.title} to cart`, 'success');
    };

    document.getElementById('modalBuyNowBtn').onclick = () => {
      addToCart(p.id);
      closeProductModal();
      openCartModal();
    };

    const specsTable = document.getElementById('modalSpecsTable');
    specsTable.innerHTML = '';
    let specs = {};
    try {
      specs = p.specs_json ? JSON.parse(p.specs_json) : {};
    } catch (e) {}

    const defaultSpecs = {
      'Brand': p.title.split(' ')[0],
      'Category': p.category,
      'Warranty': '1 Year Manufacturer Brand Warranty',
      'Delivery': 'Free Delivery in 24 Hours across India',
      'Security Enclave': 'Hardware Authentication Supported'
    };

    const finalSpecs = Object.keys(specs).length > 0 ? specs : defaultSpecs;
    for (const [key, val] of Object.entries(finalSpecs)) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${key}</td><td>${val}</td>`;
      specsTable.appendChild(tr);
    }

    renderRelatedProducts(data.related || []);
    renderReviews(data.reviews || []);

    const scrollContainer = document.querySelector('.product-page-scrollable');
    if (scrollContainer) scrollContainer.scrollTop = 0;

    document.getElementById('productDetailModal').classList.add('open');
  } catch (e) {
    console.error(e);
  }
}

function renderRelatedProducts(relatedList) {
  const container = document.getElementById('modalRelatedGrid');
  if (!container) return;
  container.innerHTML = '';

  if (!relatedList || relatedList.length === 0) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 1rem 0;">No related items found.</div>`;
    return;
  }

  relatedList.forEach(item => {
    const div = document.createElement('div');
    div.className = 'related-card';
    div.onclick = () => openProductModal(item.id);

    div.innerHTML = `
      <img src="${item.image_url}" class="related-card-img" alt="${item.title}">
      <div style="padding: 0.75rem;">
        <div style="font-size: 0.75rem; color: #f59e0b; margin-bottom: 0.25rem;">★ ${item.rating.toFixed(1)} <span style="color: var(--text-muted);">(${item.reviews_count || 42})</span></div>
        <div style="font-weight: 700; font-size: 0.84rem; color: var(--text-main); margin-bottom: 0.35rem; line-height: 1.35; height: 36px; overflow: hidden; text-overflow: ellipsis;">
          ${item.title}
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.5rem;">
          <span style="font-weight: 800; font-size: 0.95rem; color: var(--text-main);">${formatINR(item.price)}</span>
          <button class="btn btn-primary" style="padding: 0.3rem 0.65rem; font-size: 0.75rem;" onclick="event.stopPropagation(); addToCart(${item.id}); showToast('Added to cart', 'success');">
            + Add
          </button>
        </div>
      </div>
    `;
    container.appendChild(div);
  });
}

function closeProductModal() {
  document.getElementById('productDetailModal').classList.remove('open');
}

function renderReviews(reviews) {
  const container = document.getElementById('modalReviewsList');
  container.innerHTML = '';

  if (!reviews || reviews.length === 0) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 0.85rem; padding: 0.5rem 0;">No reviews written yet. Be the first to review!</div>`;
    return;
  }

  reviews.forEach(r => {
    const div = document.createElement('div');
    div.style.background = 'var(--subtle-box)';
    div.style.padding = '0.65rem 0.85rem';
    div.style.borderRadius = '6px';
    div.style.border = '1px solid var(--border-color)';
    div.innerHTML = `
      <div style="display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 0.25rem;">
        <strong style="color: var(--text-main);">${r.username}</strong>
        <span style="color: #f59e0b;">★ ${r.rating}</span>
      </div>
      <div style="font-size: 0.82rem; color: var(--text-main); line-height: 1.4;">${r.comment}</div>
    `;
    container.appendChild(div);
  });
}

document.getElementById('submitReviewBtn').addEventListener('click', async () => {
  if (!state.currentUser) {
    openAuthModal();
    showToast('Please sign in to write a review', 'danger');
    return;
  }

  const commentInput = document.getElementById('reviewCommentInput');
  const ratingInput = document.getElementById('reviewRatingInput');
  const comment = commentInput.value.trim();
  const rating = parseInt(ratingInput.value, 10);

  if (!comment) {
    showToast('Please enter review comment', 'danger');
    return;
  }

  try {
    const res = await fetch(`/api/products/${state.selectedProduct.id}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.currentUser.token}`
      },
      body: JSON.stringify({ comment, rating })
    });

    const data = await res.json();
    if (res.ok) {
      if (data.sanitized) {
        showToast('Script tags sanitized successfully', 'danger');
      } else {
        showToast('Review posted successfully', 'success');
      }
      commentInput.value = '';
      openProductModal(state.selectedProduct.id);
    } else {
      showToast(data.error || 'Failed to post review', 'danger');
    }
  } catch (err) {
    showToast('Failed to post review', 'danger');
  }
});

function setupCartModal() {
  document.getElementById('cartBtn').addEventListener('click', openCartModal);
  document.getElementById('checkoutSubmitBtn').addEventListener('click', submitCheckout);
}

function addToCart(productId) {
  const product = state.products.find(p => p.id === productId);
  if (!product) return;

  const existing = state.cart.find(item => item.product.id === productId);
  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({ product, quantity: 1 });
  }

  updateCartBadge();
}

function updateCartBadge() {
  const totalQty = state.cart.reduce((acc, item) => acc + item.quantity, 0);
  document.getElementById('cartCount').textContent = totalQty;
}

function openCartModal() {
  renderCartList();
  document.getElementById('cartModal').classList.add('open');
}

function closeCartModal() {
  document.getElementById('cartModal').classList.remove('open');
}

function renderCartList() {
  const list = document.getElementById('cartItemsList');
  list.innerHTML = '';

  if (state.cart.length === 0) {
    list.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 2rem 0;">Your shopping cart is empty.</div>`;
    document.getElementById('cartModalTotal').textContent = '₹0';
    return;
  }

  let total = 0;
  state.cart.forEach((item, idx) => {
    const subtotal = item.product.price * item.quantity;
    total += subtotal;

    const div = document.createElement('div');
    div.className = 'cart-item-row';
    div.innerHTML = `
      <img src="${item.product.image_url}" class="cart-item-thumb" alt="${item.product.title}">
      <div style="flex: 1;">
        <div style="font-weight: 700; font-size: 0.9rem; color: var(--text-main);">${item.product.title}</div>
        <div style="font-size: 0.8rem; color: var(--text-muted);">${formatINR(item.product.price)} each</div>
      </div>
      <div class="cart-qty-ctrl">
        <button class="cart-qty-btn" onclick="changeQuantity(${idx}, -1)">−</button>
        <span style="font-weight: 700; font-size: 0.85rem; min-width: 18px; text-align: center;">${item.quantity}</span>
        <button class="cart-qty-btn" onclick="changeQuantity(${idx}, 1)">+</button>
      </div>
      <div style="font-weight: 700; font-size: 0.95rem; min-width: 80px; text-align: right; color: var(--text-main);">
        ${formatINR(subtotal)}
      </div>
      <button class="cart-item-del-btn" onclick="removeFromCart(${idx})" title="Remove item">
        🗑️
      </button>
    `;
    list.appendChild(div);
  });

  document.getElementById('cartModalTotal').textContent = formatINR(total);
}

function changeQuantity(index, delta) {
  if (!state.cart[index]) return;
  state.cart[index].quantity += delta;
  if (state.cart[index].quantity <= 0) {
    state.cart.splice(index, 1);
  }
  updateCartBadge();
  renderCartList();
}

function removeFromCart(index) {
  if (!state.cart[index]) return;
  const title = state.cart[index].product.title;
  state.cart.splice(index, 1);
  updateCartBadge();
  renderCartList();
  showToast(`Removed ${title} from cart`, 'info');
}

function clearEntireCart() {
  if (state.cart.length === 0) return;
  state.cart = [];
  updateCartBadge();
  renderCartList();
  showToast('Cart cleared', 'info');
}

async function submitCheckout() {
  if (state.cart.length === 0) {
    showToast('Your cart is empty', 'danger');
    return;
  }

  if (!state.currentUser) {
    openAuthModal();
    showToast('Please sign in or create an account to place your order', 'danger');
    return;
  }

  const shippingAddress = document.getElementById('checkoutAddress').value.trim();
  const cardNumber = document.getElementById('checkoutCard').value.trim();
  const tamperActive = document.getElementById('tamperPriceCheckbox').checked;

  const items = state.cart.map(i => ({
    productId: i.product.id,
    quantity: i.quantity
  }));

  const payload = {
    items,
    shippingAddress: shippingAddress || 'Flat 402, Skyline Towers, Andheri West, Mumbai, Maharashtra 400053',
    cardNumber: cardNumber || '4532 8923 1109 4242',
    clientClaimedTotal: tamperActive ? 1.00 : undefined
  };

  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.currentUser.token}`
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (res.ok) {
      if (tamperActive) {
        showToast(`Server detected price tamper! Authoritative catalog price (${formatINR(data.totalAmount)}) charged!`, 'danger');
      } else {
        showToast(`Order #${data.orderId} placed successfully!`, 'success');
      }
      state.cart = [];
      updateCartBadge();
      closeCartModal();
      switchTab('orders');
    } else {
      showToast(data.error || 'Checkout failed', 'danger');
    }
  } catch (e) {
    showToast('Failed to submit checkout', 'danger');
  }
}

async function loadSecurityHeaders() {
  const container = document.getElementById('headersContainer');
  if (!container) return;
  try {
    const res = await fetch('/api/security/headers');
    const data = await res.json();

    if (res.ok) {
      container.innerHTML = '';
      for (const [header, val] of Object.entries(data.headers)) {
        const item = document.createElement('div');
        item.style.padding = '0.6rem 0.75rem';
        item.style.background = 'var(--subtle-box)';
        item.style.borderRadius = '6px';
        item.style.border = '1px solid var(--border-color)';
        item.innerHTML = `
          <div style="color: #60a5fa; font-weight: bold; margin-bottom: 0.15rem;">${header}:</div>
          <div style="color: var(--text-muted); word-break: break-all;">${val}</div>
        `;
        container.appendChild(item);
      }
    }
  } catch (err) {
    container.innerHTML = `<div style="color: #fb7185;">Failed to load security headers.</div>`;
  }
}

document.getElementById('refreshHeadersBtn').addEventListener('click', loadSecurityHeaders);

async function executeSimulatedAttack(attackType, payload) {
  const feed = document.getElementById('telemetryFeed');
  const time = new Date().toLocaleTimeString();

  feed.innerHTML += `
    <div style="color: #fb7185; margin-top: 0.5rem;">
      [${time}] FIRING ATTACK: <strong>${attackType.toUpperCase()}</strong>
      <br>&gt; Payload: ${payload}
    </div>
  `;
  feed.scrollTop = feed.scrollHeight;

  const authHeader = state.currentUser ? `Bearer ${state.currentUser.token}` : '';

  try {
    const res = await fetch('/api/attacks/simulate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify({ attackType, payload })
    });

    const data = await res.json();
    const statusColor = res.ok ? '#34d399' : '#fb7185';

    feed.innerHTML += `
      <div style="margin-top: 0.35rem;">
        <span style="color:${statusColor}; font-weight:bold;">HTTP ${res.status} ${data.outcome || 'DEFENDED'}</span>
        <br><span style="color: #60a5fa;">&gt; Defense:</span> ${data.defenseMechanism}
        <br><span style="color: var(--text-main);">&gt; Target:</span> ${data.vulnerabilityTarget}
        <br><span style="color: var(--text-muted);">&gt; Verdict:</span> ${data.explanation}
      </div>
      <hr style="border-color: var(--border-color); margin: 0.5rem 0;">
    `;
    feed.scrollTop = feed.scrollHeight;

    showToast(`Simulation: ${data.outcome}`, 'info');
  } catch (err) {
    feed.innerHTML += `<div style="color: red;">[ERROR] Failed to communicate with attack endpoint.</div>`;
  }
}

function clearTelemetry() {
  document.getElementById('telemetryFeed').innerHTML = `
    <div style="color: #34d399;">[SYSTEM READY] Telemetry console cleared. Select an attack on the left...</div>
  `;
}

async function loadAuditLogs() {
  try {
    const res = await fetch('/api/audit-logs');
    const data = await res.json();
    if (res.ok) {
      renderAuditLogs(data.logs);
    }
  } catch (err) {
    console.error('Failed to load audit logs', err);
  }
}

function renderAuditLogs(logs) {
  const tbody = document.getElementById('logsTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (!logs || logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">No audit logs found.</td></tr>`;
    return;
  }

  logs.forEach(log => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-color)';
    tr.innerHTML = `
      <td style="padding: 0.6rem 1rem;">#${log.index_num}</td>
      <td style="padding: 0.6rem 1rem; color: var(--text-muted);">${log.timestamp.slice(11, 19)}</td>
      <td style="padding: 0.6rem 1rem; font-weight: bold; color: var(--text-main);">${log.event_type}</td>
      <td style="padding: 0.6rem 1rem;"><span style="color: #60a5fa;">${log.severity}</span></td>
      <td style="padding: 0.6rem 1rem; color: var(--text-muted);">${log.ip}</td>
      <td style="padding: 0.6rem 1rem; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-main);">${log.details}</td>
      <td style="padding: 0.6rem 1rem; color: #10b981;">${log.block_hash.slice(0, 14)}...</td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById('verifyAuditChainBtn').addEventListener('click', async () => {
  const banner = document.getElementById('auditVerificationBanner');
  try {
    const res = await fetch('/api/audit-logs/verify', { method: 'POST' });
    const data = await res.json();

    banner.style.display = 'block';
    if (data.valid) {
      banner.style.background = 'rgba(16, 185, 129, 0.15)';
      banner.style.border = '1px solid #10b981';
      banner.style.color = '#34d399';
      banner.innerHTML = `
        <strong>✅ CRYPTOGRAPHIC INTEGRITY VERIFIED (0 BREACHES)</strong>
        <p style="margin-top: 0.25rem;">Audited ${data.totalBlocksChecked} consecutive SHA-256 blocks from Genesis. All hashes intact. Zero tampering.</p>
      `;
      showToast('Audit integrity verified', 'success');
    } else {
      banner.style.background = 'rgba(239, 68, 68, 0.2)';
      banner.style.border = '1px solid #ef4444';
      banner.style.color = '#f87171';
      banner.innerHTML = `
        <strong>🚨 TAMPERING DETECTED AT BLOCK #${data.tamperedIndex}</strong>
        <p style="margin-top: 0.25rem;">${data.error}</p>
      `;
      showToast('Database record tampering detected!', 'danger');
    }
  } catch (err) {
    showToast('Failed to run verification', 'danger');
  }
});

document.getElementById('simulateTamperBtn').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/audit-logs/tamper-demo', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast('Simulated database record alteration', 'danger');
      loadAuditLogs();
      document.getElementById('verifyAuditChainBtn').click();
    }
  } catch (e) {
    showToast('Failed to trigger tamper demo', 'danger');
  }
});

async function loadOrders() {
  const container = document.getElementById('ordersContainer');
  if (!container) return;

  if (!state.currentUser) {
    container.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 3rem 1rem;">
        <p style="font-size: 1.15rem; font-weight: 600; color: var(--text-main); margin-bottom: 0.5rem;">Please Sign In</p>
        <p style="font-size: 0.85rem; margin-bottom: 1.25rem;">Sign in to view your orders and receipts.</p>
        <button class="btn btn-primary" onclick="openAuthModal()">Sign In Now</button>
      </div>
    `;
  } else {
    container.innerHTML = `<div style="color: var(--text-muted);">Loading orders...</div>`;

    try {
      const res = await fetch('/api/orders', {
        headers: { 'Authorization': `Bearer ${state.currentUser.token}` }
      });

      const data = await res.json();
      if (res.ok) {
        renderOrders(data.orders);
      } else {
        container.innerHTML = `<div style="color: #fb7185;">${data.error || 'Failed to load orders'}</div>`;
      }
    } catch (e) {
      container.innerHTML = `<div style="color: #fb7185;">Network error loading orders.</div>`;
    }
  }
}

function renderOrders(orders) {
  const container = document.getElementById('ordersContainer');
  container.innerHTML = '';

  if (!orders || orders.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 3rem 1rem;">
        <div style="font-size: 2.5rem; margin-bottom: 0.5rem;">📦</div>
        <p style="font-size: 1.15rem; font-weight: 600; color: var(--text-main); margin-bottom: 0.25rem;">No orders placed yet</p>
        <p style="font-size: 0.85rem; margin-bottom: 1.25rem;">Browse products, add to cart, and place your first order!</p>
        <button class="btn btn-primary" onclick="switchTab('store')">Start Shopping</button>
      </div>
    `;
    return;
  }

  orders.forEach(order => {
    const div = document.createElement('div');
    div.style.background = 'var(--subtle-box)';
    div.style.border = '1px solid var(--border-color)';
    div.style.borderRadius = '8px';
    div.style.padding = '1.25rem';
    div.style.marginBottom = '1.25rem';

    const itemsSummary = order.items.map(i => `${i.title} (×${i.quantity})`).join(', ');

    div.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
        <div>
          <span style="font-weight: 800; font-size: 1.1rem; color: var(--text-main);">Order #${order.id}</span>
          <span style="color: #60a5fa; font-size: 0.78rem; margin-left: 0.5rem;">[User #${order.user_id}]</span>
          <span style="color: var(--text-muted); font-size: 0.75rem; margin-left: 0.5rem;">${order.created_at.slice(0, 10)}</span>
        </div>
        <div style="display:flex; align-items:center; gap: 1rem;">
          <div style="font-weight: 800; font-size: 1.25rem; color: var(--text-main);">${formatINR(order.total_amount)}</div>
          <button class="delete-btn" onclick="cancelOrder(${order.id})">Cancel / Delete</button>
        </div>
      </div>
      <div style="font-size: 0.85rem; color: var(--text-main); margin-bottom: 0.5rem;">
        <strong>Items:</strong> ${itemsSummary}
      </div>
      <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.4rem;">
        <strong>Delivery Address (AES-256-GCM):</strong> ${order.shippingAddress}
      </div>
      <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.75rem;">
        <strong>Payment Method:</strong> ${order.masked_card}
      </div>
      <div style="padding: 0.5rem 0.75rem; background: rgba(16, 185, 129, 0.08); border-radius: 6px; font-family: var(--font-mono); font-size: 0.7rem; color: #10b981; word-break: break-all;">
        Receipt HMAC-SHA256 Signature: ${order.digital_signature}
      </div>
    `;
    container.appendChild(div);
  });
}

async function cancelOrder(orderId) {
  if (!confirm(`Are you sure you want to cancel and delete Order #${orderId}?`)) return;

  try {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${state.currentUser.token}`
      }
    });

    const data = await res.json();
    if (res.ok) {
      showToast(data.message || 'Order deleted successfully', 'success');
      loadOrders();
    } else {
      showToast(data.error || 'Failed to delete order', 'danger');
    }
  } catch (err) {
    showToast('Failed to delete order', 'danger');
  }
}

document.getElementById('refreshOrdersBtn').addEventListener('click', loadOrders);