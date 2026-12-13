const STORAGE_KEYS = Object.freeze({
  CART: 'techshop_cart',
  FAVORITES: 'techshop_favorites',
  THEME: 'techshop_theme',
  DRAFT: 'checkoutDraft'
});

const CATALOG_DEFAULTS = Object.freeze({
  search: '',
  category: 'all',
  maxPrice: '',
  sort: 'default',
  page: 1,
  limit: 8
});

let allProducts = [];
let catalogState = { ...CATALOG_DEFAULTS };
let cart = loadFromLocalStorage(STORAGE_KEYS.CART, []);
let favorites = loadFromLocalStorage(STORAGE_KEYS.FAVORITES, []);
let lastGeneratedDtoJson = '';

const orderService = new OrderProcessingService();

const productsGrid = document.getElementById('productsGrid');
const paginationContainer = document.getElementById('paginationContainer');
const resultsInfo = document.getElementById('resultsInfo');
const searchInput = document.getElementById('searchInput');
const categorySelect = document.getElementById('categorySelect');
const maxPriceInput = document.getElementById('maxPriceInput');
const sortSelect = document.getElementById('sortSelect');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');

const themeToggleBtn = document.getElementById('themeToggleBtn');
const favoritesToggleBtn = document.getElementById('favoritesToggleBtn');
const favoritesSection = document.getElementById('favoritesSection');
const favoritesGrid = document.getElementById('favoritesGrid');
const favoritesCount = document.getElementById('favoritesCount');
const clearFavoritesBtn = document.getElementById('clearFavoritesBtn');

const openCartBtn = document.getElementById('openCartBtn');
const closeCartBtn = document.getElementById('closeCartBtn');
const cartModalOverlay = document.getElementById('cartModalOverlay');
const cartItemsContainer = document.getElementById('cartItemsContainer');
const cartTotalPrice = document.getElementById('cartTotalPrice');
const cartCount = document.getElementById('cartCount');
const checkoutForm = document.getElementById('checkoutForm');
const dtoPreviewOutput = document.getElementById('dtoPreviewOutput');
const copyDtoBtn = document.getElementById('copyDtoBtn');
const copyStatusText = document.getElementById('copyStatusText');

function loadFromLocalStorage(key, fallbackValue) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallbackValue;
  } catch {
    return fallbackValue;
  }
}

function saveCartToStorage() {
  localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(cart));
}

function saveFavoritesToStorage() {
  localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(favorites));
}

function applyTheme(themeName) {
  document.documentElement.setAttribute('data-theme', themeName);
  localStorage.setItem(STORAGE_KEYS.THEME, themeName);
  if (themeToggleBtn) {
    themeToggleBtn.textContent = themeName === 'dark' ? 'Світла тема' : 'Темна тема';
  }
}

function initTheme() {
  const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
  applyTheme(savedTheme);
}

function addToCartImmutable(currentCart, product) {
  const existing = currentCart.find((item) => item.id === product.id);
  if (existing) {
    return updateCartQuantityImmutable(currentCart, product.id, 1);
  }
  const cleanSnapshot = sanitizeProductForCart(product);
  return [...currentCart, cleanSnapshot];
}

function updateCartQuantityImmutable(currentCart, productId, delta) {
  return currentCart
    .map((item) => {
      if (item.id !== productId) {
        return item;
      }
      return {
        ...item,
        quantity: item.quantity + delta
      };
    })
    .filter((item) => item.quantity > 0);
}

function removeFromCartImmutable(currentCart, productId) {
  return currentCart.filter((item) => item.id !== productId);
}

function handleAddToCart(productId) {
  const product = allProducts.find((item) => item.id === productId);
  if (!product) {
    return;
  }
  cart = addToCartImmutable(cart, product);
  saveCartToStorage();
  updateCartSummary();
  renderCartItems();
}

function handleChangeCartQty(productId, delta) {
  cart = updateCartQuantityImmutable(cart, productId, delta);
  saveCartToStorage();
  updateCartSummary();
  renderCartItems();
}

function handleRemoveCartItem(productId) {
  cart = removeFromCartImmutable(cart, productId);
  saveCartToStorage();
  updateCartSummary();
  renderCartItems();
}

function updateCartSummary() {
  const totalQty = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalSum = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (cartCount) {
    cartCount.textContent = String(totalQty);
  }
  if (cartTotalPrice) {
    cartTotalPrice.textContent = `${totalSum.toFixed(2)} $`;
  }
}

function renderCartItems() {
  if (!cartItemsContainer) {
    return;
  }

  if (cart.length === 0) {
    cartItemsContainer.innerHTML = '<p class="muted-text">Кошик порожній. Додайте товари з каталогу.</p>';
    return;
  }

  cartItemsContainer.innerHTML = cart
    .map(
      (item) => `
      <div class="cart-item-row">
        <div class="cart-item-info">
          <div class="cart-item-title">${escapeHtml(item.title)}</div>
          <div class="muted-text">${Number(item.price).toFixed(2)} $ × ${item.quantity}</div>
        </div>
        <div class="cart-qty-controls">
          <button type="button" class="btn btn-outline btn-sm" data-cart-action="dec" data-id="${item.id}">-</button>
          <span>${item.quantity}</span>
          <button type="button" class="btn btn-outline btn-sm" data-cart-action="inc" data-id="${item.id}">+</button>
          <button type="button" class="btn btn-danger btn-sm" data-cart-action="remove" data-id="${item.id}">&times;</button>
        </div>
      </div>
    `
    )
    .join('');
}

function toggleFavorite(productId) {
  const exists = favorites.includes(productId);
  favorites = exists
    ? favorites.filter((id) => id !== productId)
    : [...favorites, productId];

  saveFavoritesToStorage();
  renderFavorites();
  renderCatalog();
}

function renderFavorites() {
  if (favoritesCount) {
    favoritesCount.textContent = String(favorites.length);
  }
  if (!favoritesGrid) {
    return;
  }

  const favProducts = allProducts.filter((item) => favorites.includes(item.id));
  if (favProducts.length === 0) {
    favoritesGrid.innerHTML = '<p class="muted-text">Список обраного порожній.</p>';
    return;
  }

  favoritesGrid.innerHTML = favProducts.map((product) => createProductCardHtml(product)).join('');
}

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  catalogState = {
    ...CATALOG_DEFAULTS,
    search: params.get('search') ?? CATALOG_DEFAULTS.search,
    category: params.get('category') ?? CATALOG_DEFAULTS.category,
    maxPrice: params.get('maxPrice') ?? CATALOG_DEFAULTS.maxPrice,
    sort: params.get('sort') ?? CATALOG_DEFAULTS.sort,
    page: Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1)
  };
  syncInputsWithState();
}

function writeStateToUrl(replace = false) {
  const params = new URLSearchParams();
  if (catalogState.search) params.set('search', catalogState.search);
  if (catalogState.category !== 'all') params.set('category', catalogState.category);
  if (catalogState.maxPrice) params.set('maxPrice', catalogState.maxPrice);
  if (catalogState.sort !== 'default') params.set('sort', catalogState.sort);
  if (catalogState.page > 1) params.set('page', String(catalogState.page));

  const queryString = params.toString();
  const nextUrl = queryString ? `${window.location.pathname}?${queryString}` : window.location.pathname;

  if (replace) {
    window.history.replaceState(catalogState, '', nextUrl);
  } else {
    window.history.pushState(catalogState, '', nextUrl);
  }
}

function syncInputsWithState() {
  if (searchInput) searchInput.value = catalogState.search;
  if (categorySelect) categorySelect.value = catalogState.category;
  if (maxPriceInput) maxPriceInput.value = catalogState.maxPrice;
  if (sortSelect) sortSelect.value = catalogState.sort;
}

function getFilteredProducts() {
  const searchQuery = catalogState.search.trim().toLowerCase();
  const maxPriceVal = Number.parseFloat(catalogState.maxPrice);

  let list = allProducts.filter((product) => {
    const matchesSearch = !searchQuery || product.title.toLowerCase().includes(searchQuery);
    const matchesCategory = catalogState.category === 'all' || product.category === catalogState.category;
    const matchesPrice = Number.isNaN(maxPriceVal) || maxPriceVal <= 0 || product.price <= maxPriceVal;
    return matchesSearch && matchesCategory && matchesPrice;
  });

  if (catalogState.sort === 'price-asc') {
    list = [...list].sort((a, b) => a.price - b.price);
  } else if (catalogState.sort === 'price-desc') {
    list = [...list].sort((a, b) => b.price - a.price);
  } else if (catalogState.sort === 'rating-desc') {
    list = [...list].sort((a, b) => (b.rating?.rate ?? 0) - (a.rating?.rate ?? 0));
  }

  return list;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = String(text ?? '');
  return div.innerHTML;
}

function createProductCardHtml(product) {
  const isFav = favorites.includes(product.id);
  const rate = product.rating?.rate ?? '—';

  return `
    <article class="product-card">
      <div>
        <div class="product-img-wrap">
          <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.title)}" loading="lazy">
        </div>
        <div class="product-category">${escapeHtml(product.category)}</div>
        <h3 class="product-title" title="${escapeHtml(product.title)}">${escapeHtml(product.title)}</h3>
      </div>
      <div>
        <div class="product-meta">
          <span class="product-price">${Number(product.price).toFixed(2)} $</span>
          <span class="muted-text">★ ${rate}</span>
        </div>
        <div class="product-actions">
          <button type="button" class="btn btn-primary" data-add-cart="${product.id}">У кошик</button>
          <button type="button" class="btn btn-outline" data-toggle-fav="${product.id}" aria-label="Улюблене">
            ${isFav ? '♥' : '♡'}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderCatalog() {
  const filtered = getFilteredProducts();
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / CATALOG_DEFAULTS.limit));

  if (catalogState.page > totalPages) {
    catalogState.page = totalPages;
  }

  const startIndex = (catalogState.page - 1) * CATALOG_DEFAULTS.limit;
  const pageItems = filtered.slice(startIndex, startIndex + CATALOG_DEFAULTS.limit);

  if (resultsInfo) {
    resultsInfo.textContent = `Знайдено товарів: ${totalItems}`;
  }

  if (productsGrid) {
    productsGrid.innerHTML =
      pageItems.length > 0
        ? pageItems.map((product) => createProductCardHtml(product)).join('')
        : '<p class="muted-text">За заданими параметрами товарів не знайдено.</p>';
  }

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  if (!paginationContainer) {
    return;
  }
  if (totalPages <= 1) {
    paginationContainer.innerHTML = '';
    return;
  }

  let buttonsHtml = '';
  for (let p = 1; p <= totalPages; p += 1) {
    const activeClass = p === catalogState.page ? 'active' : '';
    buttonsHtml += `<button type="button" class="btn btn-outline page-btn ${activeClass}" data-page="${p}">${p}</button>`;
  }
  paginationContainer.innerHTML = buttonsHtml;
}

function populateCategories(products) {
  if (!categorySelect) {
    return;
  }
  const categories = [...new Set(products.map((item) => item.category))];
  const optionsHtml = categories
    .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
    .join('');
  categorySelect.innerHTML = `<option value="all">Усі категорії</option>${optionsHtml}`;
  categorySelect.value = catalogState.category;
}

async function fetchCatalogProducts() {
  try {
    const response = await fetch('https://fakestoreapi.com/products');
    if (!response.ok) {
      throw new Error(`HTTP помилка: ${response.status}`);
    }
    allProducts = await response.json();
    populateCategories(allProducts);
    renderFavorites();
    renderCatalog();
  } catch (error) {
    if (resultsInfo) {
      resultsInfo.textContent = 'Не вдалося завантажити каталог';
    }
    if (productsGrid) {
      productsGrid.innerHTML = `<p class="muted-text">Помилка завантаження товарів: ${escapeHtml(error.message)}</p>`;
    }
  }
}

function saveCheckoutDraft() {
  if (!checkoutForm) {
    return;
  }
  const draft = Object.fromEntries(new FormData(checkoutForm).entries());
  sessionStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(draft));
}

function restoreCheckoutDraft() {
  if (!checkoutForm) {
    return;
  }
  try {
    const rawDraft = sessionStorage.getItem(STORAGE_KEYS.DRAFT);
    if (!rawDraft) {
      return;
    }
    const draft = JSON.parse(rawDraft);
    Object.entries(draft).forEach(([fieldName, value]) => {
      const field = checkoutForm.elements.namedItem(fieldName);
      if (field && typeof value === 'string') {
        field.value = value;
      }
    });
  } catch {
    sessionStorage.removeItem(STORAGE_KEYS.DRAFT);
  }
}

function openCartModal() {
  renderCartItems();
  updateCartSummary();
  restoreCheckoutDraft();
  if (cartModalOverlay) {
    cartModalOverlay.classList.remove('hidden');
  }
}

function closeCartModal() {
  if (cartModalOverlay) {
    cartModalOverlay.classList.add('hidden');
  }
}

function initEventListeners() {
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }

  if (favoritesToggleBtn && favoritesSection) {
    favoritesToggleBtn.addEventListener('click', () => {
      favoritesSection.classList.toggle('hidden');
    });
  }

  if (clearFavoritesBtn) {
    clearFavoritesBtn.addEventListener('click', () => {
      favorites = [];
      saveFavoritesToStorage();
      renderFavorites();
      renderCatalog();
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      catalogState = { ...catalogState, search: e.target.value, page: 1 };
      writeStateToUrl(true);
      renderCatalog();
    });
  }

  if (categorySelect) {
    categorySelect.addEventListener('change', (e) => {
      catalogState = { ...catalogState, category: e.target.value, page: 1 };
      writeStateToUrl();
      renderCatalog();
    });
  }

  if (maxPriceInput) {
    maxPriceInput.addEventListener('input', (e) => {
      catalogState = { ...catalogState, maxPrice: e.target.value, page: 1 };
      writeStateToUrl(true);
      renderCatalog();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      catalogState = { ...catalogState, sort: e.target.value, page: 1 };
      writeStateToUrl();
      renderCatalog();
    });
  }

  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', () => {
      catalogState = { ...CATALOG_DEFAULTS };
      syncInputsWithState();
      writeStateToUrl();
      renderCatalog();
    });
  }

  if (paginationContainer) {
    paginationContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-page]');
      if (!btn) return;
      catalogState = { ...catalogState, page: Number(btn.dataset.page) };
      writeStateToUrl();
      renderCatalog();
    });
  }

  document.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-add-cart]');
    if (addBtn) {
      handleAddToCart(Number(addBtn.dataset.addCart));
      return;
    }

    const favBtn = e.target.closest('[data-toggle-fav]');
    if (favBtn) {
      toggleFavorite(Number(favBtn.dataset.toggleFav));
    }
  });

  if (cartItemsContainer) {
    cartItemsContainer.addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-cart-action]');
      if (!actionBtn) return;

      const id = Number(actionBtn.dataset.id);
      const action = actionBtn.dataset.cartAction;

      if (action === 'inc') handleChangeCartQty(id, 1);
      if (action === 'dec') handleChangeCartQty(id, -1);
      if (action === 'remove') handleRemoveCartItem(id);
    });
  }

  if (openCartBtn) openCartBtn.addEventListener('click', openCartModal);
  if (closeCartBtn) closeCartBtn.addEventListener('click', closeCartModal);

  if (cartModalOverlay) {
    cartModalOverlay.addEventListener('click', (e) => {
      if (e.target === cartModalOverlay) {
        closeCartModal();
      }
    });
  }

  if (checkoutForm) {
    checkoutForm.addEventListener('input', saveCheckoutDraft);

    checkoutForm.addEventListener('submit', (event) => {
      event.preventDefault();

      const formData = Object.fromEntries(new FormData(checkoutForm).entries());

      try {
        const orderDTO = orderService.buildOrderDTO(formData, cart);
        const requestConfig = orderService.prepareRequestPayload(orderDTO);
        const formattedJson = JSON.stringify(orderDTO, null, 2);
        lastGeneratedDtoJson = formattedJson;

        window.lastOrderDTO = orderDTO;

        console.log('ЛР №18 — Заморожений DTO:', orderDTO);
        console.log('ЛР №18 — Payload для fetch():', requestConfig);

        if (dtoPreviewOutput) {
          dtoPreviewOutput.textContent = formattedJson;
        }

        const mockServerResponse = {
          success: true,
          status: 201,
          data: {
            order_id: `ORD-${Date.now()}`,
            created_at: new Date().toISOString()
          }
        };

        const result = orderService.parseServerResponse(mockServerResponse);

        if (result.success) {
          alert(result.confirmationMessage);
          cart = [];
          saveCartToStorage();
          updateCartSummary();
          renderCartItems();
          sessionStorage.removeItem(STORAGE_KEYS.DRAFT);
          checkoutForm.reset();
        } else {
          alert(result.error);
        }
      } catch (error) {
        console.error('Помилка підготовки замовлення:', error.message);
        alert(error.message);
      }
    });
  }

  if (copyDtoBtn) {
    copyDtoBtn.addEventListener('click', async () => {
      if (!lastGeneratedDtoJson) {
        if (copyStatusText) copyStatusText.textContent = 'Спочатку сформуйте DTO.';
        return;
      }

      try {
        await navigator.clipboard.writeText(lastGeneratedDtoJson);
        if (copyStatusText) copyStatusText.textContent = 'JSON скопійовано в буфер обміну!';
      } catch {
        if (copyStatusText) copyStatusText.textContent = 'Не вдалося скопіювати автоматично.';
      }
    });
  }

  window.addEventListener('popstate', () => {
    readStateFromUrl();
    renderCatalog();
  });
}

initTheme();
readStateFromUrl();
updateCartSummary();
initEventListeners();
fetchCatalogProducts();