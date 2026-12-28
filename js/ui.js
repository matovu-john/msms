/* ==========================================================================
   MSMS — UI & DOM Rendering Module (js/ui.js)
   Synced with BEM classes (is-hidden, block__element--modifier).
   ========================================================================== */

function formatUGX(amount) {
  return Number(amount || 0).toLocaleString('en-US', {
    maximumFractionDigits: 0
  });
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ==========================================================================
// 1. VIEW SWITCHING & GLOBAL LOADING
// ==========================================================================
export function setLoading(isLoading, message = 'Connecting to MSMS...') {
  const banner = document.getElementById('loading-banner');
  const text = document.getElementById('loading-text');
  text.textContent = message;
  banner.classList.toggle('is-hidden', !isLoading);
}

export function showAuthView() {
  document.getElementById('vault-view').classList.add('is-hidden');
  document.getElementById('auth-view').classList.remove('is-hidden');
}

export function showVaultView(username) {
  document.getElementById('user-display-name').textContent = username || 'Owner';
  document.getElementById('auth-view').classList.add('is-hidden');
  document.getElementById('vault-view').classList.remove('is-hidden');
}

export function updateAuthMode(mode) {
  document.querySelectorAll('.auth-tabs__btn').forEach((tab) => {
    tab.classList.toggle('auth-tabs__btn--active', tab.dataset.mode === mode);
  });

  const submitBtn = document.getElementById('auth-submit-btn');
  submitBtn.textContent = mode === 'login' ? 'Log In to MSMS' : 'Create MSMS Account';
  clearAuthError();
}

export function showAuthError(message) {
  const el = document.getElementById('auth-error');
  el.textContent = message;
  el.classList.remove('is-hidden');
}

export function clearAuthError() {
  const el = document.getElementById('auth-error');
  el.textContent = '';
  el.classList.add('is-hidden');
}

// ==========================================================================
// 2. FILTER TABS & COUNTS
// ==========================================================================
export function renderTabCounts(items) {
  const activeCount = items.filter(
    (i) => !i.is_bought && i.saved_amount < i.unit_price * i.quantity
  ).length;

  const readyCount = items.filter(
    (i) => !i.is_bought && i.saved_amount >= i.unit_price * i.quantity
  ).length;

  document.getElementById('count-active').textContent = activeCount;
  document.getElementById('count-ready').textContent = readyCount;
}

export function setActiveFilterTab(activeTab) {
  document.querySelectorAll('.filter-tabs__btn').forEach((tab) => {
    tab.classList.toggle('filter-tabs__btn--active', tab.dataset.tab === activeTab);
  });
}

// ==========================================================================
// 3. STUFF CARDS & HISTORY RENDERING
// ==========================================================================
export function renderItems(items, filterTab, sortBy = 'amount-asc') {
  const itemsList = document.getElementById('items-list');
  const historyList = document.getElementById('history-list');
  const sortBar = document.getElementById('sort-bar');
  const emptyState = document.getElementById('empty-state');
  const emptyMessage = document.getElementById('empty-state-message');

  historyList.classList.add('is-hidden');
  itemsList.classList.remove('is-hidden');
  sortBar.classList.remove('is-hidden');

  const filtered = items
    .filter((item) => {
      if (item.is_bought) return false;
      const totalCost = Number(item.unit_price) * Number(item.quantity);
      const isComplete = Number(item.saved_amount) >= totalCost;
      return filterTab === 'ready' ? isComplete : !isComplete;
    })
    .sort((a, b) => {
      const costA = Number(a.unit_price) * Number(a.quantity);
      const costB = Number(b.unit_price) * Number(b.quantity);
      const dateA = new Date(a.created_at || 0).getTime();
      const dateB = new Date(b.created_at || 0).getTime();

      if (sortBy === 'amount-asc') return costA - costB;
      if (sortBy === 'amount-desc') return costB - costA;
      if (sortBy === 'date-desc') return dateB - dateA;
      if (sortBy === 'date-asc') return dateA - dateB;
      return 0;
    });

  if (filtered.length === 0) {
    itemsList.innerHTML = '';
    emptyState.classList.remove('is-hidden');
    emptyMessage.textContent =
      filterTab === 'ready'
        ? 'No items are 100% funded yet. Keep depositing!'
        : 'No active stuff listed yet. Tap "+ Add Stuff" to add your first item!';
    return;
  }

  emptyState.classList.add('is-hidden');

  itemsList.innerHTML = filtered
    .map((item) => {
      const totalCost = Number(item.unit_price) * Number(item.quantity);
      const percent = totalCost > 0 ? Math.min(100, Math.round((item.saved_amount / totalCost) * 100)) : 0;
      const unitsCovered = Math.min(item.quantity, Math.floor(item.saved_amount / item.unit_price));

      const unitLine =
        item.quantity > 1
          ? `${unitsCovered} of ${item.quantity} units covered @ ${formatUGX(item.unit_price)} UGX`
          : `1 unit @ ${formatUGX(item.unit_price)} UGX`;

      const primaryActionBtn =
        filterTab === 'ready'
          ? `<button type="button" class="btn btn--primary btn--compact" data-action="buy" data-id="${item.id}">Mark as Bought</button>`
          : `<button type="button" class="btn-outline" data-action="edit" data-id="${item.id}">Edit</button>`;

      return `
        <article class="stuff-card">
          <div class="stuff-card__top">
            <div>
              <h3 class="stuff-card__title">${escapeHTML(item.name)}</h3>
              <p class="stuff-card__meta">${unitLine}</p>
            </div>
            <span class="stuff-card__percent">${percent}%</span>
          </div>

          <div class="progress-bar">
            <div class="progress-bar__fill" style="width: ${percent}%;"></div>
          </div>

          <div class="stuff-card__numbers">
            <span>Saved: <strong>${formatUGX(item.saved_amount)} UGX</strong></span>
            <span>Goal: ${formatUGX(totalCost)} UGX</span>
          </div>

          <div class="stuff-card__actions">
            ${primaryActionBtn}
            <button type="button" class="btn-outline btn-outline--danger" data-action="delete" data-id="${item.id}">Delete</button>
          </div>
        </article>
      `;
    })
    .join('');
}

export function renderHistory(history) {
  const itemsList = document.getElementById('items-list');
  const historyList = document.getElementById('history-list');
  const sortBar = document.getElementById('sort-bar');
  const emptyState = document.getElementById('empty-state');
  const emptyMessage = document.getElementById('empty-state-message');

  itemsList.classList.add('is-hidden');
  sortBar.classList.add('is-hidden');
  historyList.classList.remove('is-hidden');

  if (!history || history.length === 0) {
    historyList.innerHTML = '';
    emptyState.classList.remove('is-hidden');
    emptyMessage.textContent = 'No cash deposits logged yet. Tap "+ Deposit Cash" to start!';
    return;
  }

  emptyState.classList.add('is-hidden');

  historyList.innerHTML = history
    .map((entry) => {
      const dateStr = new Date(entry.created_at).toLocaleDateString('en-UG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      return `
        <div class="history-row">
          <div>
            <div class="history-row__item">${escapeHTML(entry.item_name)}</div>
            <div class="history-row__date">${dateStr}</div>
          </div>
          <div class="history-row__amount">+${formatUGX(entry.amount)} UGX</div>
        </div>
      `;
    })
    .join('');
}

// ==========================================================================
// 4. DEPOSIT & ALLOCATION MODAL UI
// ==========================================================================
export function resetDepositModal() {
  document.getElementById('deposit-amount').value = '';
  hideDepositSuggestions();
}

export function hideDepositSuggestions() {
  document.getElementById('suggestion-box').classList.add('is-hidden');
  document.getElementById('override-section').classList.add('is-hidden');
  document.getElementById('override-list').innerHTML = '';
}

export function renderDepositPlan(plan) {
  if (!plan || !plan.recommended) {
    hideDepositSuggestions();
    return;
  }

  const { recommended, alternatives } = plan;
  const suggestionBox = document.getElementById('suggestion-box');
  const confirmBtn = document.getElementById('confirm-suggestion-btn');

  document.getElementById('suggested-item-name').textContent = recommended.item.name;
  document.getElementById('suggested-item-impact').textContent =
    `${recommended.reason} • ${recommended.oldPercent}% → ${recommended.newPercent}% (${formatUGX(recommended.newSaved)} / ${formatUGX(recommended.totalCost)} UGX)`;

  confirmBtn.textContent = `Put ${formatUGX(recommended.depositApplied)} UGX Here`;
  suggestionBox.classList.remove('is-hidden');

  const overrideSection = document.getElementById('override-section');
  const overrideList = document.getElementById('override-list');

  if (alternatives.length === 0) {
    overrideSection.classList.add('is-hidden');
    return;
  }

  overrideList.innerHTML = alternatives
    .map(
      (alt) => `
      <button
        type="button"
        class="override-item"
        data-allocate-item-id="${alt.item.id}"
        data-allocate-amount="${alt.depositApplied}"
      >
        <div>
          <div class="override-item__title">${escapeHTML(alt.item.name)}</div>
          <div class="override-item__meta">
            ${alt.oldPercent}% → <strong>${alt.newPercent}%</strong> (${formatUGX(alt.newSaved)} / ${formatUGX(alt.totalCost)} UGX)
          </div>
        </div>
        <span class="override-item__gain">+${formatUGX(alt.depositApplied)}</span>
      </button>
    `
    )
    .join('');

  overrideSection.classList.remove('is-hidden');
}

// ==========================================================================
// 5. ADD / EDIT ITEM MODAL UI
// ==========================================================================
export function openItemModal(item = null) {
  const modal = document.getElementById('item-modal');
  const title = document.getElementById('item-modal-title');
  const idInput = document.getElementById('item-id');
  const nameInput = document.getElementById('item-name');
  const priceInput = document.getElementById('item-unit-price');
  const qtyInput = document.getElementById('item-quantity');

  if (item) {
    title.textContent = 'Edit Stuff';
    idInput.value = item.id;
    nameInput.value = item.name;
    priceInput.value = item.unit_price;
    qtyInput.value = item.quantity;
    updateItemTotalPreview(item.unit_price * item.quantity);
  } else {
    title.textContent = 'Add Stuff';
    idInput.value = '';
    nameInput.value = '';
    priceInput.value = '';
    qtyInput.value = 1;
    updateItemTotalPreview(0);
  }

  modal.showModal();
}

export function updateItemTotalPreview(total) {
  document.getElementById('item-total-preview').textContent = formatUGX(total);
}
