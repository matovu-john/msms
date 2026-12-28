// libsql://msms-db-padhox.aws-eu-central-1.turso.io
// eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTg0Njc2OTIsImlkIjoiMDFhMmJkMDQtZDMwMS03OTg1LTg5OTUtNzcwZjBjY2FlYWUwIiwia2lkIjoiVTlQMldIMndvNGs2ZjRYbFRTMGVPWFZ5dVR2Z0pKZTJzSmRFRFRSdUV1byIsInJpZCI6ImVmYjUxODNlLTBlNTYtNDZjMC05YzQxLWNiNTIyNGI2YjBhNiJ9.wPkbiL49qDIOXpyw_P7L3NUv-zZpdeWsRD5Pqu1iceyrFnF7WRbMoJtWEqE6575Y8PiQ6NraiHDJIcqJM86bAw

/* ==========================================================================
   MSMS — API & Data Adapter Module (js/api.js)
   Handles server communication with Render + Turso, plus a localStorage mode
   so you can test MSMS immediately before deploying your backend.
   ========================================================================== */

// Flip to `false` once your Render backend is deployed
const USE_LOCAL_STORAGE = false;
const API_BASE_URL = 'http://localhost:5000/api';

const SESSION_KEY = 'msms_session';
const LOCAL_DB_KEY = 'msms_local_db';

// ==========================================================================
// 1. SESSION MANAGEMENT
// ==========================================================================
export function getSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

// ==========================================================================
// 2. AUTHENTICATION ENDPOINTS
// ==========================================================================
export async function register(username, password) {
  if (USE_LOCAL_STORAGE) {
    if (!username || password.length < 4) {
      throw new Error('Use a username and a password of at least 4 characters.');
    }
    const db = getLocalDB();
    if (db.users[username.toLowerCase()]) {
      throw new Error('That username already exists locally. Try logging in.');
    }
    const user = { id: Date.now(), username };
    db.users[username.toLowerCase()] = { ...user, password, items: [], history: [] };
    saveLocalDB(db);
    return saveSession({ token: 'local-dev-token', user });
  }

  const data = await request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  return saveSession(data);
}

export async function login(username, password) {
  if (USE_LOCAL_STORAGE) {
    const db = getLocalDB();
    const record = db.users[username.toLowerCase()];
    if (!record || record.password !== password) {
      throw new Error('Invalid username or password.');
    }
    const user = { id: record.id, username: record.username };
    return saveSession({ token: 'local-dev-token', user });
  }

  const data = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
  return saveSession(data);
}

// ==========================================================================
// 3. STUFF ITEMS & DEPOSIT ENDPOINTS
// ==========================================================================
export async function fetchItems() {
  if (USE_LOCAL_STORAGE) {
    return getCurrentUserLocalData().items;
  }
  return request('/items');
}

export async function fetchHistory() {
  if (USE_LOCAL_STORAGE) {
    return getCurrentUserLocalData().history;
  }
  return request('/deposits');
}

export async function createItem({ name, unit_price, quantity }) {
  if (USE_LOCAL_STORAGE) {
    const { db, userRecord } = getCurrentUserLocalContext();
    const newItem = {
      id: Date.now(),
      name,
      unit_price: Number(unit_price),
      quantity: Number(quantity),
      saved_amount: 0,
      is_bought: false,
      created_at: new Date().toISOString()
    };
    userRecord.items.unshift(newItem);
    saveLocalDB(db);
    return newItem;
  }

  return request('/items', {
    method: 'POST',
    body: JSON.stringify({ name, unit_price, quantity })
  });
}

export async function updateItem(itemId, { name, unit_price, quantity }) {
  if (USE_LOCAL_STORAGE) {
    const { db, userRecord } = getCurrentUserLocalContext();
    const item = userRecord.items.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found.');
    item.name = name;
    item.unit_price = Number(unit_price);
    item.quantity = Number(quantity);
    saveLocalDB(db);
    return item;
  }

  return request(`/items/${itemId}`, {
    method: 'PUT',
    body: JSON.stringify({ name, unit_price, quantity })
  });
}

export async function allocateDeposit(itemId, amount) {
  if (USE_LOCAL_STORAGE) {
    const { db, userRecord } = getCurrentUserLocalContext();
    const item = userRecord.items.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found.');

    const totalCost = item.unit_price * item.quantity;
    const remaining = Math.max(0, totalCost - item.saved_amount);
    const applied = Math.min(Number(amount), remaining);

    item.saved_amount += applied;
    userRecord.history.unshift({
      id: Date.now(),
      item_id: item.id,
      item_name: item.name,
      amount: applied,
      created_at: new Date().toISOString()
    });

    saveLocalDB(db);
    return { item };
  }

  return request('/deposits', {
    method: 'POST',
    body: JSON.stringify({ item_id: itemId, amount })
  });
}

export async function markItemBought(itemId) {
  if (USE_LOCAL_STORAGE) {
    const { db, userRecord } = getCurrentUserLocalContext();
    const item = userRecord.items.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found.');
    item.is_bought = true;
    saveLocalDB(db);
    return item;
  }

  return request(`/items/${itemId}/buy`, { method: 'PATCH' });
}

export async function deleteItem(itemId) {
  if (USE_LOCAL_STORAGE) {
    const { db, userRecord } = getCurrentUserLocalContext();
    userRecord.items = userRecord.items.filter((i) => i.id !== itemId);
    saveLocalDB(db);
    return { success: true };
  }

  return request(`/items/${itemId}`, { method: 'DELETE' });
}

// ==========================================================================
// 4. REAL FETCH HELPER (For Render + Turso Backend)
// ==========================================================================
async function request(path, options = {}) {
  const session = getSavedSession();
  const headers = {
    'Content-Type': 'application/json',
    ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.error || 'Server request failed');
    error.status = response.status;
    throw error;
  }

  return data;
}

// ==========================================================================
// 5. LOCAL STORAGE HELPERS (Offline / Sandbox Mode)
// ==========================================================================
function getLocalDB() {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    return raw ? JSON.parse(raw) : { users: {} };
  } catch {
    return { users: {} };
  }
}

function saveLocalDB(db) {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
}

function getCurrentUserLocalContext() {
  const session = getSavedSession();
  if (!session) throw { status: 401, message: 'Please log in.' };

  const db = getLocalDB();
  const userRecord = db.users[session.user.username.toLowerCase()];
  if (!userRecord) throw { status: 401, message: 'Session expired.' };

  return { db, userRecord };
}

function getCurrentUserLocalData() {
  return getCurrentUserLocalContext().userRecord;
}
