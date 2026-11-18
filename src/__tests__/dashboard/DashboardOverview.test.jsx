import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DashboardOverview from '../../components/dashboard/DashboardOverview';

describe('DashboardOverview Component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders 4 KPI StatCards with correct counts', async () => {
    render(
      <MemoryRouter>
        <DashboardOverview />
      </MemoryRouter>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(screen.getByText('Total Tags')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();

    expect(screen.getByText(/Checkout|Untagged/i)).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();

    expect(screen.getByText('Theft Alerts')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();

    expect(screen.getByText(/Revenue Loss|Potential Loss/i)).toBeInTheDocument();
    expect(screen.getByText('₹4,250')).toBeInTheDocument();
  });

  it('renders Loss & Gate Alarms event feed', async () => {
    render(
      <MemoryRouter>
        <DashboardOverview />
      </MemoryRouter>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(screen.getByText(/Loss & Gate Alarms|Theft & Gate Alarms/i)).toBeInTheDocument();
  });

  it('triggers shimmer loading on store filter selection', async () => {
    render(
      <MemoryRouter>
        <DashboardOverview />
      </MemoryRouter>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    // Open store filter dropdown
    const storeBtn = screen.getByRole('button', { name: /Selected Store/i });
    fireEvent.click(storeBtn);

    // Select a store
    const storeOption = screen.getByText(/Dwarka/i);
    fireEvent.click(storeOption);

    // Should now be in loading state with skeleton pulse
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);

    // Fast forward 600ms
    await act(async () => {
      await vi.advanceTimersByTimeAsync(650);
    });

    // Loading should complete
    expect(screen.getByText('100')).toBeInTheDocument();
  });
});
