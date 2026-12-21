import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  subscribeToLiveStream,
  sendLiveStoreSubscription,
  saveSelectedStore,
  DASHBOARD_SYNC_EVENT,
} from '../../utils/dashboardApi';

class ControlledWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = ControlledWebSocket.CONNECTING;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    this.send = vi.fn();
    this.close = vi.fn(() => {
      this.readyState = ControlledWebSocket.CLOSED;
      this.onclose?.({ code: 1000, wasClean: true });
    });
    ControlledWebSocket.instances.push(this);
  }

  emitOpen() {
    this.readyState = ControlledWebSocket.OPEN;
    this.onopen?.({});
  }

  emitMessage(data) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }

  emitError(err) {
    this.onerror?.(err);
  }

  emitClose() {
    this.readyState = ControlledWebSocket.CLOSED;
    this.onclose?.({ code: 1006, wasClean: false });
  }
}

describe('subscribeToLiveStream (WebSocket /api/liveWs)', () => {
  let originalWebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    ControlledWebSocket.instances = [];
    originalWebSocket = global.WebSocket;
    global.WebSocket = ControlledWebSocket;
    window.WebSocket = ControlledWebSocket;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    global.WebSocket = originalWebSocket;
    window.WebSocket = originalWebSocket;
    vi.useRealTimers();
  });

  it('connects to ws://172.20.204.166:8080/api/liveWs and shares a single socket across subscribers', () => {
    const status1 = vi.fn();
    const status2 = vi.fn();

    const unsub1 = subscribeToLiveStream(vi.fn(), vi.fn(), status1);
    const unsub2 = subscribeToLiveStream(vi.fn(), vi.fn(), status2);

    expect(ControlledWebSocket.instances).toHaveLength(1);
    expect(ControlledWebSocket.instances[0].url).toBe('ws://172.20.204.166:8080/api/liveWs');
    expect(status1).toHaveBeenCalledWith('connecting');

    ControlledWebSocket.instances[0].emitOpen();
    expect(status1).toHaveBeenCalledWith('connected');
    expect(status2).toHaveBeenCalledWith('connected');

    unsub1();
    vi.advanceTimersByTime(200);
    expect(ControlledWebSocket.instances[0].close).not.toHaveBeenCalled();

    unsub2();
    vi.advanceTimersByTime(150);
    expect(ControlledWebSocket.instances[0].close).toHaveBeenCalledTimes(1);
  });

  it('reuses a CONNECTING socket across StrictMode unmount/remount and avoids aborting handshake mid-flight', () => {
    const unsubFirstMount = subscribeToLiveStream(vi.fn(), vi.fn(), vi.fn());
    const ws = ControlledWebSocket.instances[0];
    expect(ws.readyState).toBe(ControlledWebSocket.CONNECTING);

    // StrictMode immediately unmounts and remounts before handshake completes
    unsubFirstMount();
    const unsubSecondMount = subscribeToLiveStream(vi.fn(), vi.fn(), vi.fn());

    vi.advanceTimersByTime(200);
    expect(ControlledWebSocket.instances).toHaveLength(1);
    expect(ws.close).not.toHaveBeenCalled();

    // Even if genuinely unmounted while still CONNECTING, close waits until onopen
    unsubSecondMount();
    vi.advanceTimersByTime(150);
    expect(ws.close).not.toHaveBeenCalled();

    ws.emitOpen();
    expect(ws.close).toHaveBeenCalledTimes(1);
  });

  it('handles maxTagId progression from 0 to higher id and broadcasts DASHBOARD_SYNC_EVENT', () => {
    const onMessage = vi.fn();
    const syncHandler = vi.fn();
    window.addEventListener(DASHBOARD_SYNC_EVENT, syncHandler);

    const unsub = subscribeToLiveStream(onMessage, vi.fn(), vi.fn());
    const ws = ControlledWebSocket.instances[0];
    ws.emitOpen();

    // Initial baseline maxTagId of 0 should emit connected (not new_record)
    ws.emitMessage({ maxTagId: 0 });
    expect(onMessage).toHaveBeenCalledWith({ event: 'connected', maxTagId: 0 });
    expect(syncHandler).not.toHaveBeenCalled();

    // Next higher maxTagId should emit new_record and sync event
    ws.emitMessage({ maxTagId: 5 });
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'new_record', maxTagId: 5 })
    );
    expect(syncHandler).toHaveBeenCalledTimes(1);

    // Duplicate/older maxTagId should be ignored
    ws.emitMessage({ maxTagId: 5 });
    expect(syncHandler).toHaveBeenCalledTimes(1);

    window.removeEventListener(DASHBOARD_SYNC_EVENT, syncHandler);
    unsub();
  });

  it('handles explicit hasNew flag, plain text new_record, full dashboard payload, and ignores heartbeats', () => {
    const onMessage = vi.fn();
    const unsub = subscribeToLiveStream(onMessage, vi.fn(), vi.fn());
    const ws = ControlledWebSocket.instances[0];
    ws.emitOpen();

    ws.emitMessage({ event: 'ping' });
    ws.emitMessage('pong');
    expect(onMessage).not.toHaveBeenCalled();

    ws.emitMessage({ hasNew: true, maxTagId: 42 });
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'new_record', maxTagId: 42 })
    );

    ws.emitMessage('new_record');
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'new_record' })
    );

    const dashboardPayload = { Summary: { TotalTags: 10 }, Incidents: [] };
    ws.emitMessage(dashboardPayload);
    expect(onMessage).toHaveBeenCalledWith(dashboardPayload);

    unsub();
  });

  it('reconnects automatically with backoff after unexpected close and cancels on unsubscribe', () => {
    const onStatus = vi.fn();
    const unsub = subscribeToLiveStream(vi.fn(), vi.fn(), onStatus);
    const firstWs = ControlledWebSocket.instances[0];
    firstWs.emitOpen();

    firstWs.emitClose();
    expect(onStatus).toHaveBeenCalledWith('disconnected');

    vi.advanceTimersByTime(2000);
    expect(ControlledWebSocket.instances).toHaveLength(2);

    const secondWs = ControlledWebSocket.instances[1];
    secondWs.emitClose();

    // Unsubscribe cancels pending reconnect
    unsub();
    vi.advanceTimersByTime(10000);
    expect(ControlledWebSocket.instances).toHaveLength(2);
  });

  it('handles inline INSERT (new_record), DELETE (record_deleted), and snapshot payloads without redundant sync broadcasts', () => {
    const onMessage = vi.fn();
    const syncHandler = vi.fn();
    window.addEventListener(DASHBOARD_SYNC_EVENT, syncHandler);

    const unsub = subscribeToLiveStream(onMessage, vi.fn(), vi.fn());
    const ws = ControlledWebSocket.instances[0];
    ws.emitOpen();

    const insertPayload = {
      event: 'new_record',
      hasNew: true,
      changeType: 'insert',
      maxTagId: 14326,
      Summary: { TotalTags: 1, TheftAlerts: 1, Loss: 1, PotentialLoss: 499 },
      Incidents: [{ EPC: 'EPC-1', Amount: 499 }],
    };
    ws.emitMessage(insertPayload);
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
      event: 'new_record',
      hasNew: true,
      changeType: 'insert',
      maxTagId: 14326,
      Summary: insertPayload.Summary,
      Incidents: insertPayload.Incidents,
    }));
    expect(syncHandler).not.toHaveBeenCalled();

    const deletePayload = {
      event: 'record_deleted',
      isDeleted: true,
      changeType: 'delete',
      maxTagId: 14325,
      Summary: { TotalTags: 0, TheftAlerts: 0, Loss: 0, PotentialLoss: 0 },
      Incidents: [],
    };
    ws.emitMessage(deletePayload);
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
      event: 'record_deleted',
      isDeleted: true,
      changeType: 'delete',
      maxTagId: 14325,
      Summary: deletePayload.Summary,
      Incidents: [],
    }));
    expect(syncHandler).not.toHaveBeenCalled();

    const snapshotPayload = {
      event: 'snapshot',
      maxTagId: 14325,
      Summary: { TotalTags: 0, TheftAlerts: 0, Loss: 0, PotentialLoss: 0 },
      Incidents: [],
    };
    ws.emitMessage(snapshotPayload);
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({
      event: 'snapshot',
      maxTagId: 14325,
    }));

    // Signal-only delete without inline Summary still triggers DASHBOARD_SYNC_EVENT fallback
    ws.emitMessage({ event: 'record_deleted', isDeleted: true });
    expect(syncHandler).toHaveBeenCalledTimes(1);

    window.removeEventListener(DASHBOARD_SYNC_EVENT, syncHandler);
    unsub();
  });

  it('sends store subscription frames on store switch, on open, for all stores, and skips noStore', () => {
    localStorage.removeItem('vmm_selected_store');
    sessionStorage.removeItem('vmm_selected_store');

    const unsub = subscribeToLiveStream(vi.fn(), vi.fn(), vi.fn());
    const ws = ControlledWebSocket.instances[0];
    ws.emitOpen();

    expect(ws.send).not.toHaveBeenCalled();

    saveSelectedStore({ storeId: 6, storeCode: 'HD44', storeName: 'HD44 - Uttam Nagar 2', userSelected: true });
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify({
      action: 'subscribe',
      storeId: 6,
      storeCode: 'HD44',
    }));

    sendLiveStoreSubscription({ storeCode: 'all' });
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify({
      action: 'subscribe',
      storeCode: 'all',
    }));

    const callsBeforeNoStore = ws.send.mock.calls.length;
    sendLiveStoreSubscription({ noStore: true, storeName: 'No stores assigned' });
    expect(ws.send.mock.calls).toHaveLength(callsBeforeNoStore);

    // Reconnect replays the saved store subscription automatically
    ws.emitClose();
    vi.advanceTimersByTime(2000);
    const reconnectedWs = ControlledWebSocket.instances[1];
    reconnectedWs.emitOpen();
    expect(reconnectedWs.send).toHaveBeenCalledWith(JSON.stringify({
      action: 'subscribe',
      storeId: 6,
      storeCode: 'HD44',
    }));

    localStorage.removeItem('vmm_selected_store');
    sessionStorage.removeItem('vmm_selected_store');
    unsub();
  });
});
