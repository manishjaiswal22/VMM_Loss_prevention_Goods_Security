import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Automatically unmount and cleanup DOM after each test
afterEach(() => {
  cleanup();
});

// Mock window.print
if (typeof window !== 'undefined') {
  window.print = vi.fn();

  // Mock window.scrollTo
  window.scrollTo = vi.fn();

  // Mock matchMedia
  window.matchMedia =
    window.matchMedia ||
    function () {
      return {
        matches: false,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    };

  // Mock ResizeObserver
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  // Mock IntersectionObserver
  global.IntersectionObserver = class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  // Mock Element.prototype.scrollIntoView
  if (window.HTMLElement) {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  }

  // Mock WebSocket to prevent real network connections during tests
  class MockWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    constructor(url) {
      this.url = url;
      this.readyState = MockWebSocket.CONNECTING;
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
    }

    send = vi.fn();

    close = vi.fn(() => {
      this.readyState = MockWebSocket.CLOSED;
      if (typeof this.onclose === 'function') {
        this.onclose({ code: 1000, reason: 'Normal Closure', wasClean: true });
      }
    });
  }
  global.WebSocket = MockWebSocket;
  window.WebSocket = MockWebSocket;

  // Mock global fetch for relative /api/ endpoints in Node/jsdom
  const originalFetch = global.fetch;
  global.fetch = vi.fn(async (url, options) => {
    if (typeof url === 'string' && url.includes('/api/stores')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          Code: 1,
          Msg: 'Success',
          Stores: [
            { StoreId: 6, StoreCode: 'HD44', StoreName: 'HD44 - Uttam Nagar 2', DisplayText: 'HD44 - Uttam Nagar 2' },
            { StoreId: 1, StoreCode: 'HD55', StoreName: 'HD55 - Dwarka', DisplayText: 'HD55 - Dwarka' },
            { StoreId: 5, StoreCode: 'HH15', StoreName: 'HH15 - Dundahera', DisplayText: 'HH15 - Dundahera' },
            { StoreId: 11, StoreCode: 'HH40', StoreName: 'HH40 - GURGAON SEC-89', DisplayText: 'HH40 - GURGAON SEC-89' },
            { StoreId: 13, StoreCode: 'HH43', StoreName: 'HH43 - GURGAON SEC-102', DisplayText: 'HH43 - GURGAON SEC-102' },
            { StoreId: 12, StoreCode: 'HH45', StoreName: 'HH45 - GURGAON SEC-92', DisplayText: 'HH45 - GURGAON SEC-92' },
          ],
        }),
      };
    }
    if (typeof url === 'string' && (url.startsWith('/api/') || url.includes('/api/'))) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          Code: 1,
          Msg: 'Success',
          TotalTags: 100,
          Checkout: 30,
          Untagged: 30,
          Loss: 12,
          TheftAlerts: 12,
          PotentialLoss: 4250,
          Summary: {
            TotalTags: 100,
            Checkout: 30,
            Untagged: 30,
            Loss: 12,
            TheftAlerts: 12,
            PotentialLoss: 4250,
          },
          Incidents: [],
        }),
      };
    }
    return typeof originalFetch === 'function' ? originalFetch(url, options) : Promise.resolve({ ok: true, json: async () => ({}) });
  });
}
