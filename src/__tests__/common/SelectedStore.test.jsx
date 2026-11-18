import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SelectedStore from '../../components/common/SelectedStore';
import { saveSelectedStore, clearSavedStore } from '../../utils/dashboardApi';

describe('SelectedStore Component', () => {
  it('renders default top store code HD44 and store name Uttam Nagar', () => {
    render(<SelectedStore />);

    expect(screen.getByText('HD44')).toBeInTheDocument();
    expect(screen.getByText(/Uttam Nagar/i)).toBeInTheDocument();
  });

  it('renders custom store props when provided', () => {
    render(<SelectedStore storeCode="HD55" storeName="Dwarka" location="Delhi" />);

    expect(screen.getByText('HD55')).toBeInTheDocument();
    expect(screen.getByText('Dwarka')).toBeInTheDocument();
  });

  it('toggles info popover when clicked', () => {
    render(<SelectedStore storeCode="HD44" storeName="UTTAM NAGAR" location="Delhi" />);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    expect(screen.getByText('Active Store')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText(/All telemetry metrics, gate sensors/i)).toBeInTheDocument();
  });

  it('filters stores list when typing in search input', async () => {
    render(<SelectedStore storeCode="HD44" storeName="UTTAM NAGAR" location="Delhi" />);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    const searchInput = screen.getByPlaceholderText('Search store code or name...');
    expect(searchInput).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'Dwarka' } });

    await waitFor(() => {
      expect(screen.getByText(/HD55 - Dwarka/i)).toBeInTheDocument();
      expect(screen.queryByText(/Dundahera/i)).not.toBeInTheDocument();
    });
  });

  it('calls onStoreChange and updates display when a store is selected', async () => {
    const handleStoreChange = vi.fn();
    render(<SelectedStore onStoreChange={handleStoreChange} />);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    const storeOption = screen.getByText(/HD55 - Dwarka/i);
    fireEvent.click(storeOption);

    expect(handleStoreChange).toHaveBeenCalled();
    expect(handleStoreChange.mock.calls[0][0].storeCode).toBe('HD55');
  });

  it('resets store selection to default top store HD44 when clearSavedStore is executed', async () => {
    saveSelectedStore({ storeId: 1, storeCode: 'HD55', storeName: 'HD55 - Dwarka', cleanName: 'Dwarka', userSelected: true });

    render(<SelectedStore />);

    expect(screen.getByText('HD55')).toBeInTheDocument();

    act(() => {
      clearSavedStore();
    });

    await waitFor(() => {
      expect(screen.getByText('HD44')).toBeInTheDocument();
      expect(screen.getByText(/Uttam Nagar/i)).toBeInTheDocument();
    });
  });

  it('displays "No stores assigned" when API returns 0 stores for user', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn(async (url) => {
      if (typeof url === 'string' && url.includes('/api/stores')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Code: 1,
            Msg: 'Success',
            Stores: [],
          }),
        };
      }
      return originalFetch(url);
    });

    sessionStorage.removeItem('vmm_cached_stores');
    localStorage.removeItem('vmm_selected_store');

    render(<SelectedStore />);

    await waitFor(() => {
      expect(screen.getByText(/No stores assigned/i)).toBeInTheDocument();
    });

    const button = screen.getByRole('button');
    fireEvent.click(button);

    expect(screen.getByText('0 Stores')).toBeInTheDocument();
    expect(screen.getByText(/Your user account currently has no assigned store facilities/i)).toBeInTheDocument();

    global.fetch = originalFetch;
  });

  it('ignores stale store in storage from another user when API returns 0 stores and displays "No stores assigned"', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn(async (url) => {
      if (typeof url === 'string' && url.includes('/api/stores')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            Code: 1,
            Msg: 'Success',
            Stores: [],
          }),
        };
      }
      return originalFetch(url);
    });

    // Simulate stale store from a previous user 'admin'
    sessionStorage.setItem('auth_user', JSON.stringify({ username: 'mukesh' }));
    localStorage.setItem('vmm_selected_store', JSON.stringify({
      storeId: 1,
      storeCode: 'HD55',
      storeName: 'HD55 - Dwarka',
      cleanName: 'Dwarka',
      userSelected: true,
      authUsername: 'admin',
    }));

    render(<SelectedStore />);

    await waitFor(() => {
      expect(screen.getByText(/No stores assigned/i)).toBeInTheDocument();
      expect(screen.queryByText('HD55')).not.toBeInTheDocument();
    });

    global.fetch = originalFetch;
  });
});
