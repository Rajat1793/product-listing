const API_BASE  = 'https://api.freeapi.app/api/v1/public/randomproducts';
const PAGE_SIZE = 12;

const state = {
  allProducts: [],
  filtered:    [],
  currentPage: 1,
  category:    'all',
  sort:        'default',
  search:      '',
  cart:        [],
};

const grid            = document.getElementById('productGrid');
const pagination      = document.getElementById('pagination');
const categoryFilters = document.getElementById('categoryFilters');
const sortSelect      = document.getElementById('sortSelect');
const searchInput     = document.getElementById('searchInput');
const resultsText     = document.getElementById('resultsText');
const emptyState      = document.getElementById('emptyState');
const errorState      = document.getElementById('errorState');
const errorMsg        = document.getElementById('errorMsg');
const retryBtn        = document.getElementById('retryBtn');
const clearFiltersBtn = document.getElementById('clearFiltersBtn');
const modalOverlay    = document.getElementById('modalOverlay');
const modalBody       = document.getElementById('modalBody');
const modalClose      = document.getElementById('modalClose');
const toast           = document.getElementById('toast');
const toastMsg        = document.getElementById('toastMsg');
const badgeNum        = document.getElementById('badgeNum');

/* ── Helpers ── */
const escapeHTML = str =>
  String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function sanitizeURL(url) {
  try {
    const { protocol, href } = new URL(url);
    return (protocol === 'https:' || protocol === 'http:') ? href : '';
  } catch { return ''; }
}

const formatPrice = p => `$${p.toFixed(2)}`;
const origPrice   = (p, d) => (p / (1 - d / 100)).toFixed(2);

function renderStars(r) {
  const full = Math.floor(r), half = r - full >= 0.4, empty = 5 - full - (half ? 1 : 0);
  return '<i class="fa-solid fa-star"></i>'.repeat(full) +
    (half ? '<i class="fa-solid fa-star-half-stroke"></i>' : '') +
    '<i class="fa-regular fa-star"></i>'.repeat(empty);
}

function stockLabel(stock) {
  if (stock === 0)  return { text: 'Out of Stock', cls: 'out' };
  if (stock <= 10)  return { text: `Only ${stock} left!`, cls: 'low' };
  return { text: `${stock} in stock`, cls: '' };
}

function setView(show) {
  grid.style.display   = show === 'grid'  ? 'grid' : 'none';
  emptyState.classList.toggle('hidden', show !== 'empty');
  errorState.classList.toggle('hidden', show !== 'error');
}

/* ── Toast ── */
let toastTimer;
function showToast(msg) {
  toastMsg.textContent = msg;
  toast.classList.remove('hidden');
  toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.classList.add('hidden'), 400);
  }, 2500);
}

/* ── Cart ── */
function addToCart(product) {
  const item = state.cart.find(p => p.id === product.id);
  item ? item.qty++ : state.cart.push({ ...product, qty: 1 });
  const total = state.cart.reduce((s, p) => s + p.qty, 0);
  badgeNum.textContent = total > 99 ? '99+' : total;
  showToast(`"${product.title}" added to cart!`);
}

/* ── Fetch all products ── */
async function fetchAllProducts() {
  renderSkeletons();
  errorState.classList.add('hidden');
  emptyState.classList.add('hidden');

  try {
    const first = await fetch(`${API_BASE}?page=1&limit=10`);
    if (!first.ok) throw new Error(`API error ${first.status}`);
    const { data } = await first.json();

    const otherPages = await Promise.all(
      Array.from({ length: data.totalPages - 1 }, (_, i) =>
        fetch(`${API_BASE}?page=${i + 2}&limit=10`).then(r => r.json()).catch(() => null)
      )
    );

    state.allProducts = [
      ...data.data,
      ...otherPages.flatMap(r => r?.data?.data ?? []),
    ];

    buildCategoryFilters();
    applyFilters();
  } catch (err) {
    setView('error');
    errorMsg.textContent = err.message || 'Failed to load products. Please check your connection.';
  }
}

/* ── Category filters ── */
function buildCategoryFilters() {
  const cats = [...new Set(state.allProducts.map(p => p.category))].sort();
  categoryFilters.querySelectorAll('.filter-btn:not([data-category="all"])').forEach(b => b.remove());
  cats.forEach(cat => {
    const btn = Object.assign(document.createElement('button'), {
      className: 'filter-btn',
      textContent: cat,
    });
    btn.dataset.category = cat;
    categoryFilters.appendChild(btn);
  });
}

/* ── Filter + sort + render ── */
function applyFilters() {
  let list = [...state.allProducts];

  if (state.category !== 'all')
    list = list.filter(p => p.category === state.category);

  if (state.search.trim()) {
    const q = state.search.trim().toLowerCase();
    list = list.filter(p =>
      [p.title, p.brand, p.category, p.description].some(v => v.toLowerCase().includes(q))
    );
  }

  const sorts = {
    'price-asc':     (a, b) => a.price - b.price,
    'price-desc':    (a, b) => b.price - a.price,
    'rating-desc':   (a, b) => b.rating - a.rating,
    'discount-desc': (a, b) => b.discountPercentage - a.discountPercentage,
  };
  if (sorts[state.sort]) list.sort(sorts[state.sort]);

  state.filtered    = list;
  state.currentPage = 1;
  renderPage();
}

/* ── Render page ── */
function renderPage() {
  const total = state.filtered.length;
  const pages = Math.ceil(total / PAGE_SIZE) || 1;
  const start = (state.currentPage - 1) * PAGE_SIZE;
  const items = state.filtered.slice(start, start + PAGE_SIZE);

  if (total === 0) {
    setView('empty');
    pagination.innerHTML = '';
    resultsText.textContent = 'No results found.';
    return;
  }

  setView('grid');
  resultsText.textContent =
    `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total} products`;

  grid.innerHTML = items.map((p, i) => cardHTML(p, i)).join('');

  grid.querySelectorAll('.product-card').forEach(card => {
    card.addEventListener('click', e => {
      if (!e.target.closest('.btn-add-cart')) openModal(Number(card.dataset.id));
    });
  });

  grid.querySelectorAll('.btn-add-cart').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const p = state.allProducts.find(p => p.id === Number(btn.dataset.id));
      if (p) addToCart(p);
    });
  });

  renderPagination(pages);
}

/* ── Card HTML ── */
function cardHTML(p, index) {
  const orig  = origPrice(p.price, p.discountPercentage);
  const saved = (orig - p.price).toFixed(2);
  const { text: stockText, cls: stockCls } = stockLabel(p.stock);

  return `
    <article class="product-card" data-id="${p.id}" style="animation-delay:${(index % PAGE_SIZE) * 40}ms">
      <div class="card-img-wrap">
        <img src="${sanitizeURL(p.thumbnail)}" alt="${escapeHTML(p.title)}" loading="lazy"
          onerror="this.src='https://placehold.co/300x300/fff9f5/ff6b35?text=No+Image'" />
        ${p.discountPercentage >= 5 ? `<span class="card-badge-discount">-${Math.round(p.discountPercentage)}%</span>` : ''}
        ${p.stock === 0 ? `<span class="card-badge-outofstock">Out of Stock</span>` : ''}
      </div>
      <div class="card-body">
        <div class="card-meta">
          <span class="card-category">${escapeHTML(p.category)}</span>
          <span class="card-brand">${escapeHTML(p.brand)}</span>
        </div>
        <h2 class="card-title">${escapeHTML(p.title)}</h2>
        <div class="card-rating">
          <div class="stars">${renderStars(p.rating)}</div>
          <span class="rating-value">${p.rating.toFixed(1)}</span>
        </div>
        <div class="card-price-row">
          <span class="card-price">${formatPrice(p.price)}</span>
          <span class="card-original-price">$${orig}</span>
          <span class="card-save">Save $${saved}</span>
        </div>
        <span class="card-stock ${stockCls}">${stockText}</span>
      </div>
      <div class="card-footer">
        <button class="btn-add-cart" data-id="${p.id}" ${p.stock === 0 ? 'disabled' : ''}
          aria-label="Add ${escapeHTML(p.title)} to cart">
          <i class="fa-solid fa-cart-plus"></i>
          ${p.stock === 0 ? 'Out of Stock' : 'Add to Cart'}
        </button>
      </div>
    </article>`;
}

/* ── Skeleton ── */
function renderSkeletons(count = 8) {
  grid.style.display = 'grid';
  grid.innerHTML = Array.from({ length: count }, () => `
    <div class="skeleton-card">
      <div class="skeleton skeleton-img"></div>
      <div class="skeleton skeleton-line w-3-4"></div>
      <div class="skeleton skeleton-line w-1-2"></div>
      <div class="skeleton skeleton-line w-full"></div>
      <div class="skeleton skeleton-line w-1-3"></div>
    </div>
  `).join('');
  pagination.innerHTML = '';
  resultsText.textContent = '';
}

/* ── Pagination Buttons ────────────────────────────── */
function renderPagination(totalPages) {
  if (totalPages <= 1) { pagination.innerHTML = ''; return; }

  const cur = state.currentPage;
  let html = '';

  html += `<button class="page-btn wide" ${cur === 1 ? 'disabled' : ''} data-page="${cur - 1}">
             <i class="fa-solid fa-chevron-left"></i> Prev
           </button>`;

  // Show a window of pages around current
  const delta = 2;
  const pages = new Set([1, totalPages]);
  for (let p = Math.max(2, cur - delta); p <= Math.min(totalPages - 1, cur + delta); p++) {
    pages.add(p);
  }
  const sorted = [...pages].sort((a, b) => a - b);

  let prev = 0;
  for (const p of sorted) {
    if (p - prev > 1) html += `<span class="page-btn" style="cursor:default;border:none;opacity:.5">…</span>`;
    html += `<button class="page-btn ${p === cur ? 'active' : ''}" data-page="${p}">${p}</button>`;
    prev = p;
  }

  html += `<button class="page-btn wide" ${cur === totalPages ? 'disabled' : ''} data-page="${cur + 1}">
             Next <i class="fa-solid fa-chevron-right"></i>
           </button>`;

  pagination.innerHTML = html;

  pagination.querySelectorAll('.page-btn[data-page]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = Number(btn.dataset.page);
      if (p !== state.currentPage) {
        state.currentPage = p;
        renderPage();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  });
}

/* ── Modal ─────────────────────────────────────────── */
function openModal(id) {
  const p = state.allProducts.find(pr => pr.id === id);
  if (!p) return;

  const orig  = origPrice(p.price, p.discountPercentage);
  const { text: stockText, cls: stockCls } = stockLabel(p.stock);
  const images = (p.images?.length ? p.images : [p.thumbnail]);
  const thumbsHTML = images.map((img, i) =>
    `<img class="modal-thumb ${i === 0 ? 'active' : ''}" src="${sanitizeURL(img)}"
      alt="Product image ${i + 1}" loading="lazy" data-src="${sanitizeURL(img)}"
      onerror="this.style.display='none'" />`
  ).join('');

  modalBody.innerHTML = `
    <div class="modal-gallery">
      <img class="main-img" id="modalMainImg" src="${sanitizeURL(images[0])}" alt="${escapeHTML(p.title)}"
        onerror="this.src='https://placehold.co/400x400/fff9f5/ff6b35?text=No+Image'" />
      <div class="modal-thumbs">${thumbsHTML}</div>
    </div>
    <div class="modal-info">
      <div class="modal-category-brand">
        <span class="card-category">${escapeHTML(p.category)}</span>
        <span class="card-brand">${escapeHTML(p.brand)}</span>
      </div>
      <h2 class="modal-title">${escapeHTML(p.title)}</h2>
      <p class="modal-description">${escapeHTML(p.description)}</p>
      <div class="modal-rating">
        <div class="stars">${renderStars(p.rating)}</div>
        <span class="rating-value">${p.rating.toFixed(1)} / 5</span>
      </div>
      <div class="modal-price-block">
        <span class="modal-price">${formatPrice(p.price)}</span>
        <span class="modal-original">$${orig}</span>
        <span class="modal-discount-badge">-${Math.round(p.discountPercentage)}%</span>
      </div>
      <p class="modal-stock card-stock ${stockCls}">
        <i class="fa-solid fa-box"></i> ${stockText}
      </p>
      <div class="modal-btn-row">
        <button class="modal-btn-cart" id="modalAddCart" ${p.stock === 0 ? 'disabled' : ''}>
          <i class="fa-solid fa-cart-plus"></i>
          ${p.stock === 0 ? 'Out of Stock' : 'Add to Cart'}
        </button>
      </div>
    </div>
  `;

  modalBody.querySelectorAll('.modal-thumb').forEach(thumb => {
    thumb.addEventListener('click', () => {
      document.getElementById('modalMainImg').src = thumb.dataset.src;
      modalBody.querySelectorAll('.modal-thumb').forEach(t => t.classList.remove('active'));
      thumb.classList.add('active');
    });
  });
  document.getElementById('modalAddCart')?.addEventListener('click', () => addToCart(p));
  modalOverlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  document.body.style.overflow = '';
}

/* ── Events ── */
categoryFilters.addEventListener('click', e => {
  const btn = e.target.closest('.filter-btn');
  if (!btn) return;
  categoryFilters.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.category = btn.dataset.category;
  applyFilters();
});

sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; applyFilters(); });

let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.search = searchInput.value; applyFilters(); }, 300);
});

modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

retryBtn.addEventListener('click', fetchAllProducts);
clearFiltersBtn.addEventListener('click', () => {
  state.search = ''; state.category = 'all'; state.sort = 'default';
  searchInput.value = ''; sortSelect.value = 'default';
  categoryFilters.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  categoryFilters.querySelector('[data-category="all"]').classList.add('active');
  applyFilters();
});

fetchAllProducts();
