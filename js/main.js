/* ==========================================================================
   MSMS — Main Controller (js/main.js)
   Manages app state, wires DOM events, and coordinates api, allocator, and ui.
   ========================================================================== */

import * as api from './api.js';
import { getDepositPlan } from './allocator.js';
import * as ui from './ui.js';

// Centralized Application State
const state = {
  user: null,
  authMode: 'login', // 'login' | 'register'
  activeTab: 'active', // 'active' | 'ready' | 'history'
  sortBy: 'amount-asc', // 'amount-asc' | 'amount-desc' | 'date-desc' | 'date-asc'
  items: [],
  history: [],
  currentPlan: null
};

// ==========================================================================
// 1. INITIALIZATION & SESSION CHECK
// ==========================================================================
async function init() {
  bindEvents();

  const savedSession = api.getSavedSession();
  if (savedSession) {
    state.user = savedSession.user;
    ui.showVaultView(state.user.username);
    await loadVaultData();
  } else {
    ui.showAuthView();
  }
}

async function loadVaultData() {
  ui.setLoading(true, 'Waking up MSMS vault...');
  try {
    const [items, history] = await Promise.all([
      api.fetchItems(),
      api.fetchHistory()
    ]);
    state.items = items;
    state.history = history;
    refreshScreen();
  } catch (err) {
    if (err.status === 401) {
      handleLogout();
    } else {
      alert(err.message || 'Could not load your MSMS data.');
    }
  } finally {
    ui.setLoading(false);
  }
}

function refreshScreen() {
  ui.renderTabCounts(state.items);

  if (state.activeTab === 'history') {
    ui.renderHistory(state.history);
  } else {
    ui.renderItems(state.items, state.activeTab, state.sortBy);
  }
}

// ==========================================================================
// 2. EVENT BINDINGS
// ==========================================================================
function bindEvents() {
  // Auth mode toggle (Log In vs Create Account)
  document.querySelectorAll('.auth-tabs__btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.authMode = tab.dataset.mode;
      ui.updateAuthMode(state.authMode);
    });
  });

  // Auth form submission
  document.getElementById('auth-form').addEventListener('submit', handleAuthSubmit);
  document.getElementById('logout-btn').addEventListener('click', handleLogout);

  // Filter tabs (Active, Ready to Buy, History)
  document.querySelectorAll('.filter-tabs__btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.activeTab = tab.dataset.tab;
      ui.setActiveFilterTab(state.activeTab);
      refreshScreen();
    });
  });

  // Sort dropdown (Amount / Date)
  document.getElementById('sort-select').addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    refreshScreen();
  });

  // Open Modals
  document.getElementById('open-deposit-btn').addEventListener('click', openDepositModal);
  document.getElementById('open-item-btn').addEventListener('click', () => ui.openItemModal());

  // Close Modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).close();
    });
  });

  // Live Deposit Input -> Instant Smart Suggestion
  document.getElementById('deposit-amount').addEventListener('input', handleDepositInput);

  // Confirm Suggested Allocation
  document.getElementById('confirm-suggestion-btn').addEventListener('click', () => {
    if (!state.currentPlan?.recommended) return;
    const { item, depositApplied } = state.currentPlan.recommended;
    commitDeposit(item.id, depositApplied);
  });

  // Manual Override Click inside Deposit Modal (Event Delegation)
  document.getElementById('override-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-allocate-item-id]');
    if (!btn) return;
    const itemId = Number(btn.dataset.allocateItemId);
    const amount = Number(btn.dataset.allocateAmount);
    commitDeposit(itemId, amount);
  });

  // Live Total Cost Preview inside Add/Edit Stuff Modal
  const priceInput = document.getElementById('item-unit-price');
  const qtyInput = document.getElementById('item-quantity');
  const updatePreview = () => {
    const total = (Number(priceInput.value) || 0) * (Number(qtyInput.value) || 1);
    ui.updateItemTotalPreview(total);
  };
  priceInput.addEventListener('input', updatePreview);
  qtyInput.addEventListener('input', updatePreview);

  // Add / Edit Stuff Form Submit
  document.getElementById('item-form').addEventListener('submit', handleItemSubmit);

  // Stuff Card Actions: Edit, Mark as Bought, or Delete (Event Delegation)
  document.getElementById('items-list').addEventListener('click', handleItemCardAction);
}

// ==========================================================================
// 3. AUTHENTICATION HANDLERS
// ==========================================================================
async function handleAuthSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('auth-username').value.trim();
  const password = document.getElementById('auth-password').value;

  ui.clearAuthError();
  ui.setLoading(true, state.authMode === 'login' ? 'Logging into MSMS...' : 'Creating your account...');

  try {
    const session = state.authMode === 'login'
      ? await api.login(username, password)
      : await api.register(username, password);

    state.user = session.user;
    e.target.reset();
    ui.showVaultView(state.user.username);
    await loadVaultData();
  } catch (err) {
    ui.showAuthError(err.message || 'Authentication failed.');
  } finally {
    ui.setLoading(false);
  }
}

function handleLogout() {
  api.clearSession();
  state.user = null;
  state.items = [];
  state.history = [];
  ui.showAuthView();
}

// ==========================================================================
// 4. DEPOSIT & SMART ALLOCATION HANDLERS
// ==========================================================================
function openDepositModal() {
  const activeItems = state.items.filter((item) => !item.is_bought && item.saved_amount < item.unit_price * item.quantity);
  if (activeItems.length === 0) {
    alert('Add at least one active item to MSMS before depositing cash!');
    return;
  }
  state.currentPlan = null;
  ui.resetDepositModal();
  document.getElementById('deposit-modal').showModal();
}

function handleDepositInput(e) {
  const amount = Number(e.target.value);
  if (!amount || amount <= 0) {
    state.currentPlan = null;
    ui.hideDepositSuggestions();
    return;
  }

  // Ask allocator.js for the top recommendation + manual override previews
  state.currentPlan = getDepositPlan(state.items, amount);
  ui.renderDepositPlan(state.currentPlan);
}

async function commitDeposit(itemId, amount) {
  document.getElementById('deposit-modal').close();
  ui.setLoading(true, 'Locking cash into your goal...');

  try {
    await api.allocateDeposit(itemId, amount);
    await loadVaultData();
  } catch (err) {
    alert(err.message || 'Failed to record deposit.');
  } finally {
    ui.setLoading(false);
  }
}

// ==========================================================================
// 5. ADD / EDIT / BUY STUFF HANDLERS
// ==========================================================================
async function handleItemSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('item-id').value;
  const payload = {
    name: document.getElementById('item-name').value.trim(),
    unit_price: Number(document.getElementById('item-unit-price').value),
    quantity: Number(document.getElementById('item-quantity').value)
  };

  document.getElementById('item-modal').close();
  ui.setLoading(true, 'Saving stuff to MSMS...');

  try {
    if (id) {
      await api.updateItem(Number(id), payload);
    } else {
      await api.createItem(payload);
    }
    await loadVaultData();
  } catch (err) {
    alert(err.message || 'Could not save item.');
  } finally {
    ui.setLoading(false);
  }
}

async function handleItemCardAction(e) {
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const action = actionBtn.dataset.action;
  const itemId = Number(actionBtn.dataset.id);
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return;

  if (action === 'edit') {
    ui.openItemModal(item);
  } else if (action === 'buy') {
    if (!confirm(`Mark "${item.name}" as bought with your physical cash?`)) return;
    ui.setLoading(true, 'Updating MSMS...');
    try {
      await api.markItemBought(itemId);
      await loadVaultData();
    } finally {
      ui.setLoading(false);
    }
  } else if (action === 'delete') {
    if (!confirm(`Remove "${item.name}" from MSMS?`)) return;
    ui.setLoading(true, 'Removing item...');
    try {
      await api.deleteItem(itemId);
      await loadVaultData();
    } finally {
      ui.setLoading(false);
    }
  }
}

// Boot MSMS
init();
