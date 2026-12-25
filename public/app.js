const CATEGORY_LABELS = {
  kopi: '☕ Kopi & WFC',
  makan: '🍜 Makan',
  nongkrong: '🍦 Nongkrong',
  wisata: '🌿 Wisata',
  lainnya: '📍 Lainnya',
};

const AREA_LABELS = {
  utara: 'Jogja Utara',
  kota: 'Jogja Kota',
  selatan: 'Jogja Selatan',
  barat: 'Kulon Progo',
  timur: 'Gunungkidul',
};

const state = {
  spots: [],
  filtered: [],
  q: '',
  status: 'all',
  category: 'all',
  area: 'all',
  sort: 'default',
  view: 'list',
  map: null,
  markersLayer: null,
};

const els = {
  grid: document.getElementById('spots-grid'),
  mapContainer: document.getElementById('map-container'),
  mapEl: document.getElementById('map'),
  mapEmpty: document.getElementById('map-empty'),
  emptyState: document.getElementById('empty-state'),
  resultsMeta: document.getElementById('results-meta'),
  searchInput: document.getElementById('search-input'),
  areaSelect: document.getElementById('area-select'),
  sortSelect: document.getElementById('sort-select'),
  statTotal: document.getElementById('stat-total'),
  statVisited: document.getElementById('stat-visited'),
  statWishlist: document.getElementById('stat-wishlist'),
  viewListBtn: document.getElementById('view-list-btn'),
  viewMapBtn: document.getElementById('view-map-btn'),
  btnMapToList: document.getElementById('btn-map-to-list'),
  btnRandom: document.getElementById('btn-random'),
  btnReroll: document.getElementById('btn-reroll'),
  btnShareWa: document.getElementById('btn-share-wa'),
  btnCopyLink: document.getElementById('btn-copy-link'),
  btnReset: document.getElementById('btn-reset-filters'),
  randomModal: document.getElementById('random-modal'),
  randomModalBody: document.getElementById('random-modal-body'),
  randomMapsLink: document.getElementById('random-maps-link'),
  toast: document.getElementById('toast'),
};

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.remove('show'), 2400);
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isClosedTag(tag = '') {
  return String(tag).trim().toLowerCase() === 'tutup sementara';
}

function parseRating(ratingStr) {
  if (!ratingStr) return { score: -1, reviews: -1 };
  const text = String(ratingStr).trim();
  const scoreMatch = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!scoreMatch) return { score: -1, reviews: -1 };

  const score = parseFloat(scoreMatch[1].replace(',', '.'));
  const reviewsMatch = text.match(/\(([\d.,\s]+)\)/);
  const reviews = reviewsMatch
    ? parseInt(reviewsMatch[1].replace(/[.,\s]/g, ''), 10) || 0
    : 0;

  return {
    score: Number.isFinite(score) ? score : -1,
    reviews,
  };
}

function hasValidCoords(spot) {
  return (
    typeof spot.lat === 'number' &&
    typeof spot.lng === 'number' &&
    Number.isFinite(spot.lat) &&
    Number.isFinite(spot.lng)
  );
}

function readUrlFilters() {
  const params = new URLSearchParams(window.location.search);
  state.q = params.get('q') || '';
  state.status = params.get('status') || 'all';
  state.category = params.get('cat') || 'all';
  state.area = params.get('area') || 'all';
  const sortParam = params.get('sort') || 'default';
  state.sort = ['default', 'rating', 'name'].includes(sortParam) ? sortParam : 'default';

  els.searchInput.value = state.q;
  els.areaSelect.value = state.area;
  els.sortSelect.value = state.sort;

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.status === state.status);
  });
  document.querySelectorAll('.pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cat === state.category);
  });
}

function syncUrlFilters() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.status !== 'all') params.set('status', state.status);
  if (state.category !== 'all') params.set('cat', state.category);
  if (state.area !== 'all') params.set('area', state.area);
  if (state.sort !== 'default') params.set('sort', state.sort);

  const query = params.toString();
  const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

function applyFilters() {
  const q = state.q.trim().toLowerCase();

  const matches = state.spots.filter((spot) => {
    if (state.status !== 'all' && spot.status !== state.status) return false;
    if (state.category !== 'all' && spot.category !== state.category) return false;
    if (state.area !== 'all' && spot.area !== state.area) return false;

    if (q) {
      const haystack = [
        spot.name,
        spot.notes,
        spot.recommended_by,
        CATEGORY_LABELS[spot.category] || spot.category,
        AREA_LABELS[spot.area] || spot.area,
        ...(spot.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  if (state.sort === 'rating') {
    matches.sort((a, b) => {
      const ra = parseRating(a.rating);
      const rb = parseRating(b.rating);
      if (rb.score !== ra.score) return rb.score - ra.score;
      return rb.reviews - ra.reviews;
    });
  } else if (state.sort === 'name') {
    matches.sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'id', { sensitivity: 'base' })
    );
  }

  state.filtered = matches;

  syncUrlFilters();
  render();
}

function renderStats() {
  const total = state.spots.length;
  const visited = state.spots.filter((s) => s.status === 'visited').length;
  const wishlist = total - visited;
  els.statTotal.textContent = total;
  els.statVisited.textContent = visited;
  els.statWishlist.textContent = wishlist;
}

function formatSpotWaText(spot) {
  const statusText = spot.status === 'visited' ? 'Udah pernah' : 'Wishlist';
  const lines = [
    `📍 *${spot.name}* (${AREA_LABELS[spot.area] || spot.area} · ${statusText})`,
  ];
  if (spot.notes) lines.push(spot.notes);
  if (spot.maps_url) lines.push(spot.maps_url);
  return lines.join('\n');
}

function renderCards() {
  els.grid.innerHTML = state.filtered
    .map((spot) => {
      const isVisited = spot.status === 'visited';
      const statusLabel = isVisited ? '✓ Udah Pernah' : '★ Wishlist';
      const statusClass = isVisited ? 'status-visited' : 'status-wishlist';
      const catLabel = CATEGORY_LABELS[spot.category] || '📍 Lainnya';
      const areaLabel = AREA_LABELS[spot.area] || spot.area;
      const ratingBadge = spot.rating ? ` · ★ ${escapeHtml(spot.rating)}` : '';
      const price = spot.price_range ? ` · ${escapeHtml(spot.price_range)}` : '';
      const tagsHtml = (spot.tags || [])
        .map((t) => {
          const closed = isClosedTag(t);
          const cls = closed ? 'tag tag-closed' : 'tag';
          const label = closed ? `⚠ ${escapeHtml(t)}` : `#${escapeHtml(t)}`;
          return `<button class="${cls}" type="button" data-tag="${escapeHtml(t)}">${label}</button>`;
        })
        .join('');

      return `
        <article class="spot-card">
          <div class="card-top">
            <div>
              <div class="card-meta-line">${catLabel} · ${escapeHtml(areaLabel)}${ratingBadge}${price}</div>
              <h2 class="card-title">${escapeHtml(spot.name)}</h2>
            </div>
            <span class="status-badge ${statusClass}">${statusLabel}</span>
          </div>

          <p class="card-notes">${escapeHtml(spot.notes || 'Belum ada catatan.')}</p>

          ${tagsHtml ? `<div class="tags-row">${tagsHtml}</div>` : ''}

          <div class="card-footer">
            <span>${spot.recommended_by ? `Dari: ${escapeHtml(spot.recommended_by)}` : ''}</span>
            <div class="card-actions">
              <button class="card-action-btn" type="button" data-copy-id="${spot.id}">Salin</button>
              ${
                spot.maps_url
                  ? `<a class="card-action-btn card-action-maps" href="${escapeHtml(spot.maps_url)}" target="_blank" rel="noopener noreferrer">Maps ↗</a>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderMap() {
  const pinnedSpots = state.filtered.filter(hasValidCoords);

  if (pinnedSpots.length === 0) {
    els.mapEl.classList.add('hidden');
    els.mapEmpty.classList.remove('hidden');
    return;
  }

  els.mapEmpty.classList.add('hidden');
  els.mapEl.classList.remove('hidden');

  if (typeof window.L === 'undefined') {
    els.mapEl.innerHTML =
      '<div class="empty-state"><p class="empty-title">Peta butuh koneksi internet</p><p class="empty-desc">Pindah ke mode Daftar untuk melihat semua tempat.</p></div>';
    return;
  }

  if (!state.map) {
    state.map = window.L.map('map').setView([-7.7956, 110.3695], 12);
    window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(state.map);
    state.markersLayer = window.L.layerGroup().addTo(state.map);
  }

  state.markersLayer.clearLayers();
  const bounds = [];

  pinnedSpots.forEach((spot) => {
    const color = spot.status === 'visited' ? '#1F5B44' : '#C85A32';
    const marker = window.L.circleMarker([spot.lat, spot.lng], {
      radius: 9,
      fillColor: color,
      color: '#FFFFFF',
      weight: 2.5,
      opacity: 1,
      fillOpacity: 0.95,
    });

    marker.bindPopup(`
      <div style="font-family: 'Plus Jakarta Sans', sans-serif; min-width: 180px;">
        <strong>${escapeHtml(spot.name)}</strong><br/>
        <span style="font-size: 12px; color: #57534E;">${CATEGORY_LABELS[spot.category] || ''} · ${AREA_LABELS[spot.area] || ''}</span>
        <p style="margin: 6px 0 8px; font-size: 12.5px; line-height: 1.4;">${escapeHtml(spot.notes || '')}</p>
        ${spot.maps_url ? `<a href="${escapeHtml(spot.maps_url)}" target="_blank" rel="noopener noreferrer" style="color: #C85A32; font-weight: 600; font-size: 12.5px;">Buka di Google Maps ↗</a>` : ''}
      </div>
    `);
    marker.addTo(state.markersLayer);
    bounds.push([spot.lat, spot.lng]);
  });

  setTimeout(() => {
    state.map.invalidateSize();
    if (bounds.length > 0) {
      state.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, 60);
}

function render() {
  const count = state.filtered.length;
  els.resultsMeta.textContent =
    count === state.spots.length
      ? `Menampilkan semua ${count} tempat`
      : `Menampilkan ${count} dari ${state.spots.length} tempat`;

  const isEmpty = count === 0;
  els.emptyState.classList.toggle('hidden', !isEmpty);

  if (state.view === 'list') {
    els.grid.classList.toggle('hidden', isEmpty);
    els.mapContainer.classList.add('hidden');
    if (!isEmpty) renderCards();
  } else {
    els.grid.classList.add('hidden');
    els.mapContainer.classList.toggle('hidden', isEmpty);
    if (!isEmpty) renderMap();
  }
}

function setView(view) {
  state.view = view;
  els.viewListBtn.classList.toggle('active', view === 'list');
  els.viewMapBtn.classList.toggle('active', view === 'map');
  render();
}

function closeRandomModal() {
  if (els.randomModal.classList.contains('hidden')) return;
  els.randomModal.classList.add('hidden');
  els.btnRandom.focus();
}

function openRandomModal() {
  const pool = state.filtered.length > 0 ? state.filtered : state.spots;
  if (pool.length === 0) return;

  const pick = pool[Math.floor(Math.random() * pool.length)];
  const isVisited = pick.status === 'visited';
  const ratingText = pick.rating ? ` · ★ ${escapeHtml(pick.rating)}` : '';

  els.randomModalBody.innerHTML = `
    <div style="margin-bottom: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
      <span class="status-badge ${isVisited ? 'status-visited' : 'status-wishlist'}">
        ${isVisited ? '✓ Udah Pernah' : '★ Wishlist'}
      </span>
      <span style="font-size: 12.5px; color: var(--ink-muted); font-weight: 600;">
        ${CATEGORY_LABELS[pick.category] || ''} · ${AREA_LABELS[pick.area] || ''}${ratingText}
      </span>
    </div>
    <h2 id="random-modal-title" style="margin: 0 0 8px; font-size: 24px;">${escapeHtml(pick.name)}</h2>
    <p style="margin: 0 0 12px; color: var(--ink-soft); line-height: 1.55; font-size: 14.5px;">
      ${escapeHtml(pick.notes || 'Langsung gas aja!')}
    </p>
    <div class="tags-row">
      ${(pick.tags || [])
        .map((t) => {
          const closed = isClosedTag(t);
          const cls = closed ? 'tag tag-closed' : 'tag';
          const label = closed ? `⚠ ${escapeHtml(t)}` : `#${escapeHtml(t)}`;
          return `<span class="${cls}">${label}</span>`;
        })
        .join('')}
    </div>
  `;

  if (pick.maps_url) {
    els.randomMapsLink.href = pick.maps_url;
    els.randomMapsLink.classList.remove('hidden');
  } else {
    els.randomMapsLink.href = '#';
    els.randomMapsLink.classList.add('hidden');
  }
  els.randomModal.classList.remove('hidden');
}

function bindEvents() {
  els.searchInput.addEventListener('input', (e) => {
    state.q = e.target.value;
    applyFilters();
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.status = btn.dataset.status;
      applyFilters();
    });
  });

  document.querySelectorAll('.pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.category = btn.dataset.cat;
      applyFilters();
    });
  });

  els.areaSelect.addEventListener('change', (e) => {
    state.area = e.target.value;
    applyFilters();
  });

  els.sortSelect.addEventListener('change', (e) => {
    state.sort = e.target.value;
    applyFilters();
  });

  els.viewListBtn.addEventListener('click', () => setView('list'));
  els.viewMapBtn.addEventListener('click', () => setView('map'));
  els.btnMapToList.addEventListener('click', () => setView('list'));

  els.grid.addEventListener('click', (e) => {
    const tagBtn = e.target.closest('[data-tag]');
    if (tagBtn) {
      state.q = tagBtn.dataset.tag;
      els.searchInput.value = state.q;
      applyFilters();
      return;
    }

    const copyBtn = e.target.closest('[data-copy-id]');
    if (copyBtn) {
      const spot = state.spots.find((s) => String(s.id) === copyBtn.dataset.copyId);
      if (spot) {
        navigator.clipboard.writeText(formatSpotWaText(spot));
        showToast(`"${spot.name}" disalin — tinggal paste ke WA!`);
      }
    }
  });

  els.btnRandom.addEventListener('click', openRandomModal);
  els.btnReroll.addEventListener('click', openRandomModal);

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', closeRandomModal);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.randomModal.classList.contains('hidden')) {
      closeRandomModal();
    }
  });

  els.btnCopyLink.addEventListener('click', () => {
    navigator.clipboard.writeText(window.location.href);
    showToast('Link filter disalin ke clipboard!');
  });

  els.btnShareWa.addEventListener('click', () => {
    const list = state.filtered.slice(0, 10);
    if (list.length === 0) return;
    const header = `Rekomendasi tempat di Jogja (${list.length} tempat):\n\n`;
    const body = list.map((s, i) => `${i + 1}. ${formatSpotWaText(s)}`).join('\n\n');
    const footer = `\n\nLihat daftar lengkapnya: ${window.location.href}`;
    navigator.clipboard.writeText(header + body + footer);
    showToast(`${list.length} tempat disalin — siap paste ke WA!`);
  });

  els.btnReset.addEventListener('click', () => {
    state.q = '';
    state.status = 'all';
    state.category = 'all';
    state.area = 'all';
    state.sort = 'default';
    els.searchInput.value = '';
    els.areaSelect.value = 'all';
    els.sortSelect.value = 'default';
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.status === 'all'));
    document.querySelectorAll('.pill').forEach((b) => b.classList.toggle('active', b.dataset.cat === 'all'));
    applyFilters();
  });
}

async function init() {
  readUrlFilters();
  bindEvents();

  try {
    const res = await fetch('/api/spots');
    if (!res.ok) throw new Error('Gagal load data');
    const data = await res.json();
    state.spots = Array.isArray(data.spots) ? data.spots : [];
  } catch (err) {
    console.error(err);
    showToast('Gagal memuat data tempat.');
  }

  renderStats();
  applyFilters();
}

init();
