import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import AnalyticsView from '../../components/analytics/AnalyticsView';

describe('AnalyticsView Component', () => {
  it('renders 4 KPI StatCards and all 4 analytical cards in 2x2 grid', async () => {
    render(
      <MemoryRouter>
        <AnalyticsView />
      </MemoryRouter>
    );

    // Wait for initialLoading to resolve
    await waitFor(() => {
      expect(screen.getAllByText('Total Tags').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText(/Checkout|Untagged/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Theft Alerts|Loss Alerts/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Revenue Loss|Potential Loss/i).length).toBeGreaterThan(0);

    // 4 Analytical visual cards
    expect(screen.getByText(/Theft Alert Overview|Tag Status/i)).toBeInTheDocument();
    expect(screen.getByText(/Top 5 Stolen Articles|Top 5 Stolen Items/i)).toBeInTheDocument();
    expect(screen.getByText(/Hourly theft trends|Theft by Time of Day/i)).toBeInTheDocument();
    expect(screen.getByText(/Day-wise theft trends|Theft by Day of Week/i)).toBeInTheDocument();
  });
});
