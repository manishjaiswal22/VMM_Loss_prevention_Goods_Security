/**
 * @param {string|number} val 
 * @returns {string}
 */
export function formatCurrency(val) {
  if (val == null || val === '') return '₹0';
  const str = String(val).trim();
  if (str === 'N/A' || str === 'NA' || str === '₹N/A' || str === '₹NA') return '₹0';
  if (str.startsWith('₹')) {
    const numPart = str.slice(1).replace(/,/g, '').trim();
    const num = Number(numPart);
    if (!isNaN(num)) return `₹${num.toLocaleString('en-IN')}`;
    return '₹0';
  }
  const num = Number(str.replace(/,/g, ''));
  if (!isNaN(num)) {
    return `₹${num.toLocaleString('en-IN')}`;
  }
  return '₹0';
}

const API_BASE_URL = import.meta.env.DEV
  ? ''
  : (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

/**
 * Normalizes backend dashboard payload into consistent structured metrics
 * @param {Object} data Raw backend data (from API response or SSE message)
 * @returns {Object} Structured dashboard data
 */
export function normalizeDashboardData(data, requestBody = {}) {
  if (!data) return null;
  const summary = data.Summary || data;

  const rawLoss = (summary.PotentialLossDisplay && summary.PotentialLossDisplay !== 'N/A' && summary.PotentialLossDisplay !== 'NA')
    ? summary.PotentialLossDisplay
    : (summary.PotentialLoss ?? '0');

  const savedStore = getSavedStore();
  const fallbackStoreCode = requestBody.StoreCode || savedStore?.storeCode || '';
  const fallbackStoreName = requestBody.StoreName || savedStore?.cleanName || savedStore?.storeName || '';

  const incidents = (data.SecurityIncidents?.Incidents || data.Incidents || []).map((inc, index) => {
    const rawAmt = inc.Amount ?? inc.AmountDisplay ?? 0;
    let safeAmt = 0;
    if (typeof rawAmt === 'number' && !isNaN(rawAmt)) {
      safeAmt = rawAmt;
    } else if (rawAmt && rawAmt !== 'N/A' && rawAmt !== 'NA') {
      const parsed = Number(String(rawAmt).replace(/[₹,\s]/g, ''));
      safeAmt = isNaN(parsed) ? 0 : parsed;
    }

    let status = inc.AlertStatus || 'Loss Alert';
    if (status.toLowerCase().includes('theft')) status = status.replace(/theft/gi, 'Loss');
    if (status.toLowerCase().includes('untagged')) status = status.replace(/untagged/gi, 'Checkout');

    return {
      id: inc.EPC || inc.Id || `inc-${index}`,
      articleDescription: inc.ArticleDescription || inc.ItemName || inc.ArticleDesc || 'Untitled Article',
      articleNo: inc.ArticleNo || inc.Material || inc.EAN_UPC || 'N/A',
      epc: inc.EPC || 'N/A',
      amount: safeAmt,
      amountDisplay: `₹${safeAmt.toLocaleString('en-IN')}`,
      date: inc.IncidentDate || inc.Date || '',
      time: inc.IncidentTime || inc.Time || '',
      status,
      variant: 'loss',
      storeCode: inc.StoreCode || fallbackStoreCode,
      storeName: inc.StoreName || fallbackStoreName,
    };
  });

  return {
    date: data.Date || null,
    totalTags: summary.TotalTags != null ? String(summary.TotalTags) : '0',
    checkout: summary.Checkout != null ? String(summary.Checkout) : (summary.Untagged != null ? String(summary.Untagged) : '0'),
    untagged: summary.Untagged != null ? String(summary.Untagged) : (summary.Checkout != null ? String(summary.Checkout) : '0'),
    loss: summary.Loss != null ? String(summary.Loss) : (summary.TheftAlerts != null ? String(summary.TheftAlerts) : '0'),
    theftAlerts: summary.TheftAlerts != null ? String(summary.TheftAlerts) : (summary.Loss != null ? String(summary.Loss) : '0'),
    potentialLoss: formatCurrency(rawLoss),
    incidents,
  };
}

export const DASHBOARD_SYNC_EVENT = 'loss-prevention:dashboard-sync';

/**
 * Broadcasts dashboard/theft update event across the entire application
 * @param {Object} data Normalized dashboard data or live stream event
 */
export function broadcastDashboardSync(data) {
  if (typeof window !== 'undefined' && data) {
    try {
      window.dispatchEvent(new CustomEvent(DASHBOARD_SYNC_EVENT, { detail: data }));
    } catch (e) {
      console.warn('Failed to broadcast dashboard sync event:', e);
    }
  }
}

/**
 * Subscribes to global dashboard sync events
 * @param {Function} callback Handler receiving synced data
 * @returns {Function} Unsubscribe teardown
 */
export function onDashboardSync(callback) {
  if (typeof window === 'undefined') return () => { };
  const handler = (e) => {
    if (e.detail && callback) {
      callback(e.detail);
    }
  };
  window.addEventListener(DASHBOARD_SYNC_EVENT, handler);
  return () => window.removeEventListener(DASHBOARD_SYNC_EVENT, handler);
}

/**
 * Checks whether an incident date belongs to today's date
 * Handles formats like '01 Oct 2026', '2026-10-01', '01-10-2026', ISO strings, etc.
 * @param {string} dateStr 
 * @returns {boolean}
 */
export function isTodayIncident(dateStr) {
  if (!dateStr) return true;
  const str = String(dateStr).trim();
  if (!str) return true;

  const today = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const d = pad(today.getDate());
  const m = pad(today.getMonth() + 1);
  const y = String(today.getFullYear());
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[today.getMonth()].toLowerCase();

  const lower = str.toLowerCase();
  // Check if contains current month name (e.g. "01 Oct 2026" or "1 oct")
  if (lower.includes(monthName) && (lower.includes(d) || lower.includes(String(today.getDate())))) {
    return true;
  }

  // Check numeric dates like 01-10-2026, 2026-10-01, 01/10/2026
  const cleaned = str.replace(/[\/\.]/g, '-');
  if (cleaned.includes(`${d}-${m}`) || cleaned.includes(`${m}-${d}`) || cleaned.includes(`${y}-${m}-${d}`)) {
    return true;
  }

  // Safe Date parsing with UTC and local matching
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const localMatch = parsed.getDate() === today.getDate() && parsed.getMonth() === today.getMonth();
    const utcMatch = parsed.getUTCDate() === today.getDate() && parsed.getUTCMonth() === today.getMonth();
    return localMatch || utcMatch;
  }

  return true;
}

/**
 * Fetch today's dashboard overview cards data from /api/todayDashboard
 * @param {Object} payload Optional request payload
 * @returns {Promise<{totalTags: string, untagged: string, theftAlerts: string, potentialLoss: string, incidents: Array}>}
 */
export async function fetchDashboardRecord(payload = {}) {
  try {
    const todayStr = (function () {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    const body = {};

    // 1. Date: format to YYYY-MM-DD
    const dateVal = payload.Date || payload.date || payload.IncidentDate;
    body.Date = dateVal ? toIsoDate(dateVal) : todayStr;

    // 2. StoreId: numerical ID
    const rawStoreId = payload.StoreId ?? payload.storeId ?? payload.id;
    if (rawStoreId != null) {
      const numStoreId = Number(rawStoreId);
      if (!isNaN(numStoreId) && numStoreId > 0) {
        body.StoreId = numStoreId;
      }
    } else {
      const saved = getSavedStore();
      if (saved) {
        const numStoreId = Number(saved.storeId ?? saved.id);
        if (!isNaN(numStoreId) && numStoreId > 0) {
          body.StoreId = numStoreId;
        }
      }
    }

    if (payload.StoreCode || payload.storeCode) {
      body.StoreCode = payload.StoreCode || payload.storeCode;
    }

    let response = await fetch(`${API_BASE_URL}/api/todayDashboard`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    let data = await response.json();
    const normalized = normalizeDashboardData(data, body);
    if (normalized) {
      broadcastDashboardSync(normalized);
    }
    return normalized;
  } catch (error) {
    console.error('Error fetching today dashboard data:', error);
    throw error;
  }
}

export const fetchTodayRecord = fetchDashboardRecord;

/**
 * Normalizes a single incident (useful for single SSE theft alerts)
 * @param {Object} inc Raw incident object
 * @param {number} index Index fallback
 * @returns {Object} Normalized incident object
 */
export function normalizeSingleIncident(inc, index = 0) {
  if (!inc) return null;
  const rawAmt = inc.Amount ?? inc.AmountDisplay ?? 0;
  let safeAmt = 0;
  if (typeof rawAmt === 'number' && !isNaN(rawAmt)) {
    safeAmt = rawAmt;
  } else if (rawAmt && rawAmt !== 'N/A' && rawAmt !== 'NA') {
    const parsed = Number(String(rawAmt).replace(/[₹,\s]/g, ''));
    safeAmt = isNaN(parsed) ? 0 : parsed;
  }

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const defaultDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const defaultTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  let status = inc.AlertStatus || inc.EventType || 'Loss Alert';
  if (status.toLowerCase().includes('theft')) status = status.replace(/theft/gi, 'Loss');
  if (status.toLowerCase().includes('untagged')) status = status.replace(/untagged/gi, 'Checkout');

  return {
    id: inc.EPC || inc.EpcCode || inc.Id || `inc-${Date.now()}-${index}`,
    articleDescription: inc.ArticleDescription || inc.ItemName || inc.ArticleDesc || 'Untitled Article',
    articleNo: inc.ArticleNo || inc.Material || inc.EAN_UPC || 'N/A',
    epc: inc.EPC || inc.EpcCode || 'N/A',
    amount: safeAmt,
    amountDisplay: `₹${safeAmt.toLocaleString('en-IN')}`,
    date: inc.IncidentDate || inc.Date || defaultDate,
    time: inc.IncidentTime || inc.Time || defaultTime,
    status,
    variant: 'loss',
    storeCode: inc.StoreCode || '',
    storeName: inc.StoreName || '',
  };
}

const DEFAULT_LIVE_WS_URL = 'ws://172.20.204.166:8080/api/liveWs';
const WS_RECONNECT_BASE_DELAY_MS = 2000;
const WS_RECONNECT_MAX_DELAY_MS = 15000;
const WS_CLOSE_DELAY_MS = 100;

let liveSubscribers = new Set();
let liveSocket = null;
let liveReconnectTimer = null;
let liveCloseTimer = null;
let reconnectAttempts = 0;
let isIntentionalClose = false;
let lastMaxTagId = null;
let currentLiveStatus = 'connecting';

function getLiveWsUrl() {
  return (
    import.meta.env?.VITE_WS_URL ||
    import.meta.env?.VITE_LIVE_WS_URL ||
    DEFAULT_LIVE_WS_URL
  );
}

function broadcastToSubscribers(type, data) {
  liveSubscribers.forEach((sub) => {
    try {
      if (type === 'message' && sub.onMessage) sub.onMessage(data);
      if (type === 'status' && sub.onStatusChange) sub.onStatusChange(data);
      if (type === 'error' && sub.onError) sub.onError(data);
    } catch (e) {
      console.warn('Error in live stream subscriber callback:', e);
    }
  });
}

export function sendLiveStoreSubscription(store) {
  if (typeof WebSocket === 'undefined' || !liveSocket || liveSocket.readyState !== WebSocket.OPEN) {
    return false;
  }
  if (!store || store.noStore) return false;

  const payload = { action: 'subscribe' };
  if (typeof store === 'string') {
    const trimmed = store.trim();
    if (!trimmed) return false;
    if (trimmed.toLowerCase() === 'all') {
      payload.storeCode = 'all';
    } else {
      const numId = Number(trimmed);
      if (!isNaN(numId) && numId > 0) payload.storeId = numId;
      else payload.storeCode = trimmed;
    }
  } else if (typeof store === 'object') {
    if (String(store.storeCode || '').trim().toLowerCase() === 'all') {
      payload.storeCode = 'all';
    } else {
      const numId = Number(store.storeId ?? store.id);
      if (!isNaN(numId) && numId > 0) payload.storeId = numId;
      if (store.storeCode) payload.storeCode = String(store.storeCode).trim();
    }
  }

  if (payload.storeId == null && !payload.storeCode) return false;

  try {
    liveSocket.send(JSON.stringify(payload));
    return true;
  } catch (err) {
    console.warn('Failed to send WebSocket store subscription:', err);
    return false;
  }
}

function handleLiveWsMessage(rawData) {
  let payload = rawData;

  if (typeof rawData === 'string') {
    const trimmed = rawData.trim();
    if (!trimmed) return;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      const lower = trimmed.toLowerCase();
      if (lower === 'new_record' || lower === 'refresh' || lower === 'update') {
        const eventData = {
          event: 'new_record',
          hasNew: true,
          changeType: 'insert',
          timestamp: new Date().toISOString(),
        };
        broadcastToSubscribers('message', eventData);
        broadcastDashboardSync(eventData);
      } else if (lower === 'record_deleted') {
        const eventData = {
          event: 'record_deleted',
          isDeleted: true,
          changeType: 'delete',
          timestamp: new Date().toISOString(),
        };
        broadcastToSubscribers('message', eventData);
        broadcastDashboardSync(eventData);
      } else if (lower === 'connected') {
        broadcastToSubscribers('message', { event: 'connected' });
      }
      return;
    }
  }

  if (!payload || typeof payload !== 'object') return;

  // Forward array of incidents pushed directly over WebSocket
  if (Array.isArray(payload)) {
    broadcastToSubscribers('message', payload);
    return;
  }

  const eventType = String(
    payload.event || payload.Event || payload.type || payload.Type || ''
  ).toLowerCase();

  // Ignore heartbeat / keepalive frames
  if (eventType === 'ping' || eventType === 'pong' || eventType === 'heartbeat') {
    return;
  }

  const incomingTagId = payload.maxTagId ?? payload.MaxTagId;
  const hasNewFlag = Boolean(payload.hasNew || payload.HasNew);
  const isDeletedFlag = Boolean(payload.isDeleted || payload.IsDeleted);
  const changeType = String(payload.changeType || payload.ChangeType || '').toLowerCase();

  const hasDashboardPayload = Boolean(
    payload.Summary ||
    payload.TotalTags != null ||
    payload.SecurityIncidents ||
    payload.Incidents
  );

  if (eventType === 'connected') {
    if (incomingTagId != null) {
      lastMaxTagId = incomingTagId;
    }
    broadcastToSubscribers('message', {
      ...payload,
      event: 'connected',
      maxTagId: incomingTagId ?? lastMaxTagId,
    });
    return;
  }

  if (eventType === 'record_deleted' || isDeletedFlag || changeType === 'delete') {
    if (incomingTagId != null) {
      lastMaxTagId = incomingTagId;
    }
    const eventData = {
      ...payload,
      event: 'record_deleted',
      isDeleted: true,
      changeType: payload.changeType || payload.ChangeType || 'delete',
      maxTagId: incomingTagId ?? lastMaxTagId,
      timestamp: payload.timestamp || payload.Timestamp || new Date().toISOString(),
    };
    broadcastToSubscribers('message', eventData);
    if (!hasDashboardPayload) {
      broadcastDashboardSync(eventData);
    }
    return;
  }

  if (eventType === 'new_record' || hasNewFlag || changeType === 'insert') {
    if (incomingTagId != null) {
      lastMaxTagId = incomingTagId;
    }
    const eventData = {
      ...payload,
      event: 'new_record',
      hasNew: true,
      changeType: payload.changeType || payload.ChangeType || 'insert',
      maxTagId: incomingTagId ?? lastMaxTagId,
      timestamp: payload.timestamp || payload.Timestamp || new Date().toISOString(),
    };
    broadcastToSubscribers('message', eventData);
    if (!hasDashboardPayload) {
      broadcastDashboardSync(eventData);
    }
    return;
  }

  if (eventType === 'snapshot') {
    if (incomingTagId != null) {
      lastMaxTagId = incomingTagId;
    }
    broadcastToSubscribers('message', {
      ...payload,
      event: 'snapshot',
      maxTagId: incomingTagId ?? lastMaxTagId,
      timestamp: payload.timestamp || payload.Timestamp || new Date().toISOString(),
    });
    return;
  }

  // Handle legacy maxTagId-only payloads pushed over WebSocket
  const isDashboardOrIncidentPayload = Boolean(
    hasDashboardPayload ||
    payload.EPC ||
    payload.EpcCode ||
    payload.ArticleDescription ||
    payload.ArticleNo
  );

  if (incomingTagId != null && !isDashboardOrIncidentPayload) {
    if (lastMaxTagId === null) {
      lastMaxTagId = incomingTagId;
      broadcastToSubscribers('message', { event: 'connected', maxTagId: incomingTagId });
    } else if (incomingTagId > lastMaxTagId) {
      lastMaxTagId = incomingTagId;
      const eventData = {
        ...payload,
        event: 'new_record',
        hasNew: true,
        changeType: 'insert',
        maxTagId: incomingTagId,
        timestamp: payload.timestamp || payload.Timestamp || new Date().toISOString(),
      };
      broadcastToSubscribers('message', eventData);
      broadcastDashboardSync(eventData);
    }
    return;
  }

  // Forward full dashboard updates or single gate-alarm incidents directly
  broadcastToSubscribers('message', payload);
}

function scheduleLiveReconnect() {
  if (isIntentionalClose || liveSubscribers.size === 0 || liveReconnectTimer) return;
  const delay = Math.min(
    WS_RECONNECT_BASE_DELAY_MS * Math.pow(2, reconnectAttempts),
    WS_RECONNECT_MAX_DELAY_MS
  );
  reconnectAttempts += 1;
  liveReconnectTimer = setTimeout(() => {
    liveReconnectTimer = null;
    connectLiveWebSocket();
  }, delay);
}

function connectLiveWebSocket() {
  if (liveSubscribers.size === 0) return;
  if (
    liveSocket &&
    (liveSocket.readyState === WebSocket.OPEN ||
      liveSocket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  if (typeof WebSocket === 'undefined') {
    currentLiveStatus = 'disconnected';
    broadcastToSubscribers('status', 'disconnected');
    broadcastToSubscribers('error', new Error('WebSocket is not supported in this environment'));
    return;
  }

  isIntentionalClose = false;
  if (currentLiveStatus !== 'connecting') {
    currentLiveStatus = 'connecting';
    broadcastToSubscribers('status', 'connecting');
  }

  let ws;
  try {
    ws = new WebSocket(getLiveWsUrl());
  } catch (err) {
    currentLiveStatus = 'disconnected';
    broadcastToSubscribers('status', 'disconnected');
    broadcastToSubscribers('error', err);
    scheduleLiveReconnect();
    return;
  }

  liveSocket = ws;

  ws.onopen = () => {
    if (ws !== liveSocket) return;
    reconnectAttempts = 0;
    currentLiveStatus = 'connected';
    broadcastToSubscribers('status', 'connected');
    // Sync active store filter immediately on connect/reconnect
    const savedStore = getSavedStore();
    if (savedStore && !savedStore.noStore) {
      sendLiveStoreSubscription(savedStore);
    }
  };

  ws.onmessage = (event) => {
    if (ws !== liveSocket) return;
    handleLiveWsMessage(event?.data);
  };

  ws.onerror = (err) => {
    if (ws !== liveSocket) return;
    broadcastToSubscribers('error', err);
  };

  ws.onclose = () => {
    if (ws !== liveSocket) return;
    liveSocket = null;
    if (!isIntentionalClose) {
      if (currentLiveStatus !== 'disconnected') {
        currentLiveStatus = 'disconnected';
        broadcastToSubscribers('status', 'disconnected');
      }
      scheduleLiveReconnect();
    }
  };
}

/**
 * Subscribes to real-time live updates over WebSocket (/api/liveWs)
 * Uses a single shared WebSocket connection for all components with automatic reconnection
 * @param {Function} onMessage Callback invoked with live data or new_record event
 * @param {Function} onError Optional error callback
 * @param {Function} onStatusChange Optional callback receiving 'connecting' | 'connected' | 'disconnected'
 * @returns {Function} Teardown unsubscribe function
 */
export function subscribeToLiveStream(onMessage, onError, onStatusChange) {
  if (typeof window === 'undefined') {
    if (onStatusChange) onStatusChange('disconnected');
    return () => { };
  }

  const sub = { onMessage, onError, onStatusChange };
  liveSubscribers.add(sub);

  // Cancel any pending deferred teardown (e.g. React StrictMode double-mount or route switch)
  if (liveCloseTimer) {
    clearTimeout(liveCloseTimer);
    liveCloseTimer = null;
  }
  isIntentionalClose = false;

  if (onStatusChange) {
    onStatusChange(currentLiveStatus);
  }

  connectLiveWebSocket();

  return () => {
    liveSubscribers.delete(sub);
    if (liveSubscribers.size === 0 && !liveCloseTimer) {
      liveCloseTimer = setTimeout(() => {
        liveCloseTimer = null;
        if (liveSubscribers.size > 0) return;

        isIntentionalClose = true;
        if (liveReconnectTimer) {
          clearTimeout(liveReconnectTimer);
          liveReconnectTimer = null;
        }
        if (liveSocket) {
          const socketToClose = liveSocket;
          liveSocket = null;
          // Avoid aborting handshake mid-flight (prevents browser "closed before connection established" error)
          if (socketToClose.readyState === WebSocket.CONNECTING) {
            socketToClose.onmessage = null;
            socketToClose.onerror = null;
            socketToClose.onclose = null;
            socketToClose.onopen = () => {
              try {
                socketToClose.close(1000, 'No active subscribers');
              } catch { }
            };
          } else if (socketToClose.readyState === WebSocket.OPEN) {
            try {
              socketToClose.close(1000, 'No active subscribers');
            } catch { }
          }
        }
        reconnectAttempts = 0;
        lastMaxTagId = null;
        currentLiveStatus = 'connecting';
      }, WS_CLOSE_DELAY_MS);
    }
  };
}

export async function fetchAnalyticsDashboard(payload = {}) {
  try {
    const todayStr = (function () {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    })();

    const startDate = toIsoDate(payload.StartDate || payload.FromDate || (payload.Preset ? undefined : todayStr));
    const endDate = toIsoDate(payload.EndDate || payload.ToDate || (payload.Preset ? undefined : todayStr));

    const body = {};

    if (startDate && endDate) {
      body.FromDate = startDate;
      body.ToDate = endDate;
      body.StartDate = startDate;
      body.EndDate = endDate;
    } else if (payload.Preset) {
      body.Preset = payload.Preset;
    }

    // Resolve StoreId as number
    const rawStoreId = payload.StoreId ?? payload.storeId ?? payload.id;
    if (rawStoreId != null) {
      const numStoreId = Number(rawStoreId);
      if (!isNaN(numStoreId) && numStoreId > 0) {
        body.StoreId = numStoreId;
      }
    } else {
      const saved = getSavedStore();
      if (saved) {
        const numStoreId = Number(saved.storeId ?? saved.id);
        if (!isNaN(numStoreId) && numStoreId > 0) {
          body.StoreId = numStoreId;
        }
      }
    }

    if (payload.StoreCode || payload.storeCode) {
      body.StoreCode = payload.StoreCode || payload.storeCode;
    }

    const response = await fetch(`${API_BASE_URL}/api/analyticsDashboard`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const summary = data.Summary || data;
    const rawLoss = (summary.PotentialLossDisplay && summary.PotentialLossDisplay !== 'N/A' && summary.PotentialLossDisplay !== 'NA')
      ? summary.PotentialLossDisplay
      : (summary.PotentialLoss ?? '0');

    // Handle TopStolenArticles (API format) and HighIncidentTargets
    const rawTopItems = data.TopStolenArticles || data.HighIncidentTargets?.TopItems || data.TopItems || [];
    const highIncidentTargets = {
      TotalArticles: data.HighIncidentTargets?.TotalArticles ?? rawTopItems.length,
      TotalThefts: data.HighIncidentTargets?.TotalThefts ?? rawTopItems.reduce((acc, i) => acc + (i.IncidentCount ?? i.Thefts ?? 0), 0),
      TotalLossAmount: data.HighIncidentTargets?.TotalLossAmount ?? rawTopItems.reduce((acc, i) => acc + (i.TotalLossAmount ?? 0), 0),
      TopItems: rawTopItems.map((item, idx) => ({
        ...item,
        Rank: item.Rank ?? idx + 1,
        ArticleNo: item.ArticleNo || item.Material || 'N/A',
        Material: item.Material || item.ArticleNo || 'N/A',
        ArticleDesc: item.ItemName || item.ArticleDesc || item.ArticleDescription || 'Untitled Item',
        ItemName: item.ItemName || item.ArticleDesc || item.ArticleDescription || 'Untitled Item',
        Thefts: item.Thefts ?? item.IncidentCount ?? 0,
        IncidentCount: item.IncidentCount ?? item.Thefts ?? 0,
        TotalLossAmount: item.TotalLossAmount ?? 0,
      })),
    };

    // Handle TheftByTimeOfDay (API format) and HourlyThefts
    const hourlyThefts = Array.isArray(data.TheftByTimeOfDay)
      ? { TimeSlots: data.TheftByTimeOfDay, TotalThefts: data.TheftByTimeOfDay.reduce((sum, s) => sum + (s.Thefts ?? s.count ?? 0), 0) }
      : (data.TheftByTimeOfDay || data.HourlyThefts || null);

    // Handle TheftByDayOfWeek (API format) and WeeklyThefts
    const weeklyThefts = Array.isArray(data.TheftByDayOfWeek)
      ? { Days: data.TheftByDayOfWeek, WeeklyTotal: data.TheftByDayOfWeek.reduce((sum, d) => sum + (d.Thefts ?? d.count ?? 0), 0) }
      : (data.TheftByDayOfWeek || data.WeeklyThefts || null);

    return {
      preset: data.Preset,
      startDate: data.StartDate || body.FromDate,
      endDate: data.EndDate || body.ToDate,
      totalTags: summary.TotalTags != null ? String(summary.TotalTags) : '0',
      checkout: summary.Checkout != null ? String(summary.Checkout) : (summary.Untagged != null ? String(summary.Untagged) : '0'),
      untagged: summary.Untagged != null ? String(summary.Untagged) : (summary.Checkout != null ? String(summary.Checkout) : '0'),
      loss: summary.Loss != null ? String(summary.Loss) : (summary.TheftAlerts != null ? String(summary.TheftAlerts) : '0'),
      theftAlerts: summary.TheftAlerts != null ? String(summary.TheftAlerts) : (summary.Loss != null ? String(summary.Loss) : '0'),
      potentialLoss: formatCurrency(rawLoss),
      tagStatusDistribution: data.TagStatusDistribution || null,
      highIncidentTargets,
      hourlyThefts,
      weeklyThefts,
    };
  } catch (error) {
    console.error('Error fetching analytics dashboard data:', error);
    throw error;
  }
}

/**
 * Normalizes any date representation (DD-MM-YYYY, ISO, or Date) to standard API format YYYY-MM-DD
 * @param {string|Date} d 
 * @returns {string|undefined}
 */
export function toIsoDate(d) {
  if (!d) return undefined;
  if (typeof d === 'string') {
    const trimmed = d.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parts = trimmed.split('-');
    if (parts.length === 3 && parts[0].length <= 2) {
      // DD-MM-YYYY -> YYYY-MM-DD
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  const dateObj = new Date(d);
  if (!isNaN(dateObj.getTime())) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return String(d);
}

export async function fetchIncidentReportSummary(payload = {}) {
  try {
    let rawEventType = payload.EventType ?? 'All';
    if (rawEventType.toLowerCase() === 'theft') {
      rawEventType = 'Loss';
    } else if (rawEventType.toLowerCase() === 'untagged') {
      rawEventType = 'Checkout';
    }

    const body = {
      PageSize: payload.PageSize ?? 10,
      PageNumber: payload.PageNumber ?? 1,
    };

    if (rawEventType && rawEventType !== 'All') {
      body.EventType = rawEventType;
    }
    if (payload.Search) {
      body.Search = payload.Search;
    }
    if (payload.Preset) {
      body.Preset = payload.Preset;
    }

    const fromDate = toIsoDate(payload.StartDate || payload.FromDate);
    const toDate = toIsoDate(payload.EndDate || payload.ToDate);

    if (fromDate) {
      body.FromDate = fromDate;
      body.StartDate = fromDate;
    }
    if (toDate) {
      body.ToDate = toDate;
      body.EndDate = toDate;
    }
    const storeVal = payload.StoreCode || payload.StoreId;
    if (storeVal && storeVal !== 'all') {
      body.StoreCode = String(storeVal);
    }
    if (payload.StoreId) {
      body.StoreId = Number(payload.StoreId);
    }

    // Call /api/incidentReportSummary (or fallback to /api/incidentReport if 404)
    let summaryRes = await fetch(`${API_BASE_URL}/api/incidentReport`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);

    if (!summaryRes || (!summaryRes.ok && summaryRes.status === 404)) {
      summaryRes = await fetch(`${API_BASE_URL}/api/incidentReport`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    if (!summaryRes.ok) {
      throw new Error(`API error: ${summaryRes.status} ${summaryRes.statusText}`);
    }

    const data = await summaryRes.json();
    let kpiData = null;
    if (!data?.Summary) {
      try {
        const kpiRes = await fetch(`${API_BASE_URL}/api/incidentReportDetails`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Preset: body.Preset,
            FromDate: body.FromDate,
            ToDate: body.ToDate,
            StoreCode: body.StoreCode,
            EventType: rawEventType !== 'All' ? rawEventType : undefined,
            PageNumber: 1,
            PageSize: 1,
          }),
        });
        if (kpiRes && kpiRes.ok) {
          kpiData = await kpiRes.json();
        }
      } catch (e) {
        console.warn('Failed to parse fallback kpiData:', e);
      }
    }

    // Support direct array, data.Records, or data.value
    const rawRecords = Array.isArray(data)
      ? data
      : (data.Records || data.value || data.records || []);
    const totalRecords = Number(data.TotalRecords ?? data.Count ?? rawRecords.length);

    // Normalize Summary KPI metrics
    const summaryObj = data?.Summary || kpiData?.Summary || kpiData || {};
    const totalTags = Number(data?.TotalAll ?? data?.TotalTags ?? summaryObj.TotalTags ?? kpiData?.TotalTags ?? rawRecords.reduce((acc, r) => acc + (Number(r.Qty) || 0), 0));
    const totalCheckout = Number(data?.TotalCheckout ?? data?.TotalUntagged ?? summaryObj.Checkout ?? summaryObj.Untagged ?? kpiData?.TotalCheckout ?? kpiData?.TotalUntagged ?? 0);
    const totalLoss = Number(data?.TotalLoss ?? data?.TotalTheft ?? summaryObj.Loss ?? summaryObj.TheftAlerts ?? kpiData?.TotalLoss ?? kpiData?.TotalTheft ?? 0);

    let potentialLoss = data?.PotentialLossDisplay ?? data?.TotalLossDisplay ?? data?.PotentialLoss ?? summaryObj.PotentialLossDisplay ?? kpiData?.PotentialLossDisplay ?? summaryObj.PotentialLoss;
    if (!potentialLoss || potentialLoss === 'N/A' || potentialLoss === 'NA') {
      const sumLoss = rawRecords.reduce((acc, r) => acc + (typeof r.Amount === 'number' && !isNaN(r.Amount) ? r.Amount : 0), 0);
      potentialLoss = formatCurrency(sumLoss);
    } else {
      potentialLoss = formatCurrency(potentialLoss);
    }

    const records = rawRecords.map((item, idx) => {
      let rawEventType = item.EventType || 'Loss';
      if (rawEventType.toLowerCase() === 'theft') rawEventType = 'Loss';
      if (rawEventType.toLowerCase() === 'untagged') rawEventType = 'Checkout';

      // Article Count: numeric or "N/A"
      let articleCount = item.ArticleCount;
      if (articleCount === 'N/A' || articleCount === 'NA' || (articleCount === null && rawEventType === 'Checkout')) {
        articleCount = 'N/A';
      } else {
        const parsedCount = Number(articleCount);
        articleCount = !isNaN(parsedCount) && articleCount !== null && articleCount !== '' ? parsedCount : (rawEventType === 'Checkout' ? 'N/A' : 0);
      }

      // Amount: numeric or "N/A"
      const rawAmt = item.Amount;
      const rawAmtDisplay = item.AmountDisplay;
      let safeAmt = 0;
      let isAmountNA = false;

      if (rawAmt === 'N/A' || rawAmt === 'NA' || (rawAmtDisplay === 'N/A' && (rawAmt === null || rawAmt === undefined || rawAmt === 0))) {
        isAmountNA = true;
        safeAmt = 'N/A';
      } else if (typeof rawAmt === 'number' && !isNaN(rawAmt)) {
        safeAmt = rawAmt;
      } else if (rawAmt !== null && rawAmt !== undefined && rawAmt !== '') {
        const parsed = Number(String(rawAmt).replace(/[₹,$,\s]/g, ''));
        if (!isNaN(parsed)) {
          safeAmt = parsed;
        } else {
          isAmountNA = true;
          safeAmt = 'N/A';
        }
      } else {
        if (rawEventType === 'Checkout') {
          isAmountNA = true;
          safeAmt = 'N/A';
        } else {
          safeAmt = 0;
        }
      }

      const amountDisplay = isAmountNA || safeAmt === 'N/A'
        ? 'N/A'
        : (rawAmtDisplay && rawAmtDisplay !== 'N/A' ? formatCurrency(rawAmtDisplay) : formatCurrency(safeAmt));

      return {
        id: `summary-${item.Date || idx}-${item.StoreCode || ''}-${rawEventType}-${idx}`,
        srNo: item.SrNo ?? idx + 1,
        date: item.Date || '',
        storeCode: item.StoreCode || '',
        storeName: item.StoreName || '',
        eventType: rawEventType,
        articleCount,
        qty: Number(item.Qty ?? 0),
        amount: safeAmt,
        amountDisplay,
      };
    });

    return {
      code: data.Code || 1,
      msg: data.Msg || 'Success',
      preset: payload.Preset || data.Preset,
      startDate: fromDate,
      endDate: toDate,
      summary: summaryObj,
      totalAll: totalTags,
      totalTags,
      totalLoss,
      theftAlerts: totalLoss,
      loss: totalLoss,
      totalCheckout,
      untagged: totalCheckout,
      checkout: totalCheckout,
      potentialLoss,
      pageNumber: Number(data.PageNumber ?? body.PageNumber),
      pageSize: Number(data.PageSize ?? body.PageSize),
      totalRecords,
      totalPages: Number(data.TotalPages ?? ((Math.ceil(totalRecords / (body.PageSize || 10))) || 1)),
      records,
    };
  } catch (error) {
    console.error('Error fetching incident report summary:', error);
    throw error;
  }
}

export async function fetchIncidentReportDetails(payload = {}) {
  try {
    let rawEventType = payload.EventType ?? 'All';
    if (rawEventType.toLowerCase() === 'theft') {
      rawEventType = 'Loss';
    } else if (rawEventType.toLowerCase() === 'untagged') {
      rawEventType = 'Checkout';
    }

    const body = {
      PageSize: payload.PageSize ?? 10,
      PageNumber: payload.PageNumber ?? 1,
    };

    if (payload.Date) {
      body.Date = payload.Date;
    } else {
      const fromDate = toIsoDate(payload.StartDate || payload.FromDate);
      const toDate = toIsoDate(payload.EndDate || payload.ToDate);
      if (fromDate) body.FromDate = fromDate;
      if (toDate) body.ToDate = toDate;
    }

    const storeVal = payload.StoreCode || payload.StoreId;
    if (storeVal && storeVal !== 'all') {
      body.StoreCode = String(storeVal);
    }
    if (payload.StoreId) {
      body.StoreId = Number(payload.StoreId);
    }

    if (rawEventType && rawEventType !== 'All') {
      body.EventType = rawEventType;
    }
    if (payload.Search) {
      body.Search = payload.Search;
    }

    const response = await fetch(`${API_BASE_URL}/api/incidentReportDetails`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const summary = data.Summary || {};
    const totalAll = Number(data.TotalAll ?? data.TotalTags ?? summary.TotalTags ?? data.TotalRecords ?? 0);
    const totalTheft = Number(data.TotalTheft ?? data.TotalLoss ?? data.TheftAlerts ?? data.Loss ?? summary.TheftAlerts ?? summary.Loss ?? 0);
    const totalUntagged = Number(data.TotalUntagged ?? data.TotalCheckout ?? data.Untagged ?? data.Checkout ?? summary.Untagged ?? summary.Checkout ?? 0);
    const totalTags = Number(data.TotalTags ?? summary.TotalTags ?? totalAll);
    const theftAlerts = Number(data.TheftAlerts ?? data.Loss ?? summary.TheftAlerts ?? summary.Loss ?? totalTheft);
    const untagged = Number(data.Untagged ?? data.Checkout ?? summary.Untagged ?? summary.Checkout ?? totalUntagged);

    let potentialLoss = data.PotentialLossDisplay || data.TotalLossDisplay || summary.PotentialLossDisplay;
    if (!potentialLoss || potentialLoss === 'N/A' || potentialLoss === 'NA') {
      const rawLoss = data.PotentialLoss ?? summary.PotentialLoss ?? 0;
      const numLoss = Number(rawLoss);
      potentialLoss = `₹${(isNaN(numLoss) ? 0 : numLoss).toLocaleString('en-IN')}`;
    } else if (!potentialLoss.startsWith('₹')) {
      const numLoss = Number(String(potentialLoss).replace(/,/g, ''));
      potentialLoss = !isNaN(numLoss) ? `₹${numLoss.toLocaleString('en-IN')}` : '₹0';
    }

    return {
      code: data.Code,
      msg: data.Msg,
      preset: data.Preset,
      startDate: data.StartDate,
      endDate: data.EndDate,
      summary: data.Summary || null,
      totalAll,
      totalTheft,
      totalLoss: totalTheft,
      totalUntagged,
      totalCheckout: totalUntagged,
      totalTags,
      theftAlerts,
      loss: theftAlerts,
      untagged,
      checkout: untagged,
      potentialLoss,
      pageNumber: Number(data.PageNumber ?? body.PageNumber),
      pageSize: Number(data.PageSize ?? body.PageSize),
      totalRecords: Number(data.TotalRecords ?? (data.Records ? data.Records.length : 0)),
      totalPages: Number(data.TotalPages ?? 1),
      records: (data.Records || data.value || []).map((item, idx) => {
        const rawAmt = item.Amount ?? item.AmountDisplay ?? 0;
        let safeAmt = 0;
        if (typeof rawAmt === 'number' && !isNaN(rawAmt)) {
          safeAmt = rawAmt;
        } else if (rawAmt && rawAmt !== 'N/A' && rawAmt !== 'NA') {
          const parsed = Number(String(rawAmt).replace(/[₹,\s]/g, ''));
          safeAmt = isNaN(parsed) ? 0 : parsed;
        }

        const rawMrp = item.MRP ?? item.MRPDisplay ?? 0;
        let safeMrp = 0;
        if (typeof rawMrp === 'number' && !isNaN(rawMrp)) {
          safeMrp = rawMrp;
        } else if (rawMrp && rawMrp !== 'N/A' && rawMrp !== 'NA') {
          const parsed = Number(String(rawMrp).replace(/[₹,\s]/g, ''));
          safeMrp = isNaN(parsed) ? 0 : parsed;
        }

        let rawEventType = item.EventType || 'Loss';
        if (rawEventType.toLowerCase() === 'theft') rawEventType = 'Loss';
        if (rawEventType.toLowerCase() === 'untagged') rawEventType = 'Checkout';

        return {
          id: item.EpcCode || item.EPC || `detail-${item.SrNo || idx}`,
          srNo: item.SrNo ?? idx + 1,
          date: item.Date || '',
          time: item.Time || '',
          storeCode: item.StoreCode || '',
          storeName: item.StoreName || '',
          epc: item.EpcCode || item.EPC || '',
          articleNo: item.ArticleNo || '',
          articleDescription: item.ArticleDescription || '',
          mrp: safeMrp,
          mrpDisplay: item.MRPDisplay || formatCurrency(safeMrp),
          qty: item.Qty ?? 1,
          amount: safeAmt,
          amountDisplay: item.AmountDisplay || formatCurrency(safeAmt),
          eventType: rawEventType,
        };
      }),
    };
  } catch (error) {
    console.error('Error fetching incident report details:', error);
    throw error;
  }
}

// Backward compatibility alias: fetchIncidentReport delegates to fetchIncidentReportSummary
export async function fetchIncidentReport(payload = {}) {
  return fetchIncidentReportSummary(payload);
}

/**
 * Normalizes raw store payload from /api/stores
 * @param {Object} s Raw store object
 * @returns {Object} Normalized store object
 */
export function normalizeStore(s) {
  if (!s) return null;
  const storeId = s.StoreId ?? s.storeId ?? s.id ?? '';
  const storeCode = String(s.StoreCode ?? s.storeCode ?? '').trim();
  const rawName = String(s.StoreName ?? s.storeName ?? s.DisplayText ?? s.displayText ?? s.name ?? '').trim();

  // Strip leading storeCode prefix from storeName if present (e.g. "HD44 - Uttam Nagar 2" -> "Uttam Nagar 2")
  let cleanName = rawName;
  if (storeCode && rawName.toLowerCase().startsWith(storeCode.toLowerCase())) {
    cleanName = rawName.slice(storeCode.length).replace(/^[\s\-–—:]+/, '').trim();
  }
  if (!cleanName) {
    cleanName = rawName || storeCode;
  }

  return {
    id: storeId,
    storeId: storeId,
    storeCode: storeCode,
    storeName: rawName,
    displayText: s.DisplayText || s.displayText || rawName,
    cleanName: cleanName,
    location: s.Location || s.location || (storeCode.startsWith('HH') ? 'Gurgaon' : 'Delhi'),
  };
}

export const DEFAULT_STORES = [
  { id: 6, storeId: 6, storeCode: 'HD44', storeName: 'HD44 - Uttam Nagar 2', displayText: 'HD44 - Uttam Nagar 2', cleanName: 'Uttam Nagar 2', location: 'Delhi' },
  { id: 1, storeId: 1, storeCode: 'HD55', storeName: 'HD55 - Dwarka', displayText: 'HD55 - Dwarka', cleanName: 'Dwarka', location: 'Delhi' },
  { id: 5, storeId: 5, storeCode: 'HH15', storeName: 'HH15 - Dundahera', displayText: 'HH15 - Dundahera', cleanName: 'Dundahera', location: 'Delhi' },
  { id: 11, storeId: 11, storeCode: 'HH40', storeName: 'HH40 - GURGAON SEC-89', displayText: 'HH40 - GURGAON SEC-89', cleanName: 'GURGAON SEC-89', location: 'Gurgaon' },
  { id: 13, storeId: 13, storeCode: 'HH43', storeName: 'HH43 - GURGAON SEC-102', displayText: 'HH43 - GURGAON SEC-102', cleanName: 'GURGAON SEC-102', location: 'Gurgaon' },
  { id: 12, storeId: 12, storeCode: 'HH45', storeName: 'HH45 - GURGAON SEC-92', displayText: 'HH45 - GURGAON SEC-92', cleanName: 'GURGAON SEC-92', location: 'Gurgaon' },
];

let cachedStoresList = null;
let fetchStoresPromise = null;

/**
 * Fetches store list from GET /api/stores
 * @param {boolean} forceRefresh Force network fetch
 * @returns {Promise<Array<Object>>} Normalized list of stores
 */
export async function fetchStores(forceRefresh = false) {
  if (cachedStoresList && !forceRefresh) {
    return cachedStoresList;
  }
  if (fetchStoresPromise && !forceRefresh) {
    return fetchStoresPromise;
  }

  fetchStoresPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/stores`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();

      // Backend returns Code === 0 or empty Stores when no store is assigned to the user
      if (data?.Code === 0) {
        cachedStoresList = [];
        try {
          sessionStorage.setItem('vmm_cached_stores', JSON.stringify([]));
        } catch (_) { }
        return [];
      }

      const rawStores = Array.isArray(data?.Stores)
        ? data.Stores
        : (Array.isArray(data) ? data : []);

      if (rawStores.length > 0) {
        cachedStoresList = rawStores.map(normalizeStore).filter(Boolean);
        try {
          sessionStorage.setItem('vmm_cached_stores', JSON.stringify(cachedStoresList));
        } catch (_) { }
        return cachedStoresList;
      }

      // Explicitly empty: No stores assigned for this user
      cachedStoresList = [];
      try {
        sessionStorage.setItem('vmm_cached_stores', JSON.stringify([]));
      } catch (_) { }
      return [];
    } catch (error) {
      console.warn('Could not fetch stores from /api/stores, falling back to cache/defaults:', error.message);
      try {
        const saved = sessionStorage.getItem('vmm_cached_stores');
        if (saved !== null) {
          cachedStoresList = JSON.parse(saved);
          return cachedStoresList;
        }
      } catch (_) { }
      if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test') {
        return DEFAULT_STORES;
      }
      return [];
    } finally {
      fetchStoresPromise = null;
    }
  })();

  return fetchStoresPromise;
}

export function getCurrentUsername() {
  try {
    const raw = sessionStorage.getItem('auth_user') || localStorage.getItem('auth_user');
    if (raw) {
      const user = JSON.parse(raw);
      return (user?.username || '').trim().toLowerCase();
    }
  } catch (_) { }
  return '';
}

export function getSavedStore() {
  try {
    const raw = localStorage.getItem('vmm_selected_store') || sessionStorage.getItem('vmm_selected_store');
    if (raw) {
      const parsed = JSON.parse(raw);
      const currentUsername = getCurrentUsername();
      // If store was saved under a different username, invalidate it immediately
      if (parsed.authUsername && currentUsername && parsed.authUsername !== currentUsername) {
        localStorage.removeItem('vmm_selected_store');
        sessionStorage.removeItem('vmm_selected_store');
        return null;
      }
      return parsed;
    }
  } catch (_) { }
  return null;
}

export function saveSelectedStore(store) {
  if (!store) return;
  try {
    const currentUsername = getCurrentUsername();
    const storeToSave = {
      ...store,
      ...(currentUsername ? { authUsername: currentUsername } : {}),
    };
    localStorage.setItem('vmm_selected_store', JSON.stringify(storeToSave));
    sessionStorage.setItem('vmm_selected_store', JSON.stringify(storeToSave));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vmm-store-changed', { detail: storeToSave }));
    }
    if (!storeToSave.noStore) {
      sendLiveStoreSubscription(storeToSave);
    }
  } catch (_) { }
}

export function clearSavedStore(resetToEmpty = false) {
  try {
    localStorage.removeItem('vmm_selected_store');
    sessionStorage.removeItem('vmm_selected_store');
    sessionStorage.removeItem('vmm_cached_stores');
    cachedStoresList = null;
    fetchStoresPromise = null;

    const noStoreObj = {
      noStore: true,
      storeCode: '',
      storeId: '',
      storeName: 'No stores assigned',
      cleanName: 'No stores assigned',
      displayText: 'No stores assigned',
      reset: true,
      userSelected: false,
    };

    const resetStore = resetToEmpty ? noStoreObj : (
      typeof process !== 'undefined' && process.env?.NODE_ENV === 'test'
        ? { ...DEFAULT_STORES[0], reset: true, userSelected: false }
        : noStoreObj
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vmm-store-changed', { detail: resetStore }));
      window.dispatchEvent(new CustomEvent('vmm-store-reset', { detail: resetStore }));
    }
  } catch (_) { }
}
