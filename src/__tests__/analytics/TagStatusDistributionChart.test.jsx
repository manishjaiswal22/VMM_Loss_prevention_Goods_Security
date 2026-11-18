import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TagStatusDistributionChart from '../../components/analytics/TagStatusDistributionChart';

describe('TagStatusDistributionChart Component', () => {
  const defaultMetrics = {
    totalTags: '12,568',
    checkout: '315',
    loss: '280',
    potentialLoss: '₹4,23,010',
  };

  it('renders 3D pie chart header, legend labels, and potential loss bar', () => {
    render(<TagStatusDistributionChart metrics={defaultMetrics} />);

    expect(screen.getByText(/Theft Alert Overview|Tag Status Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/Potential Loss:/i)).toBeInTheDocument();
    expect(screen.getByText(/₹4,23,010/i)).toBeInTheDocument();
  });

  it('renders slice legend cards for Total Tags, Checkout/Untagged, and Loss/Theft Alerts', () => {
    render(<TagStatusDistributionChart metrics={defaultMetrics} />);

    expect(screen.getByText('Total Tags')).toBeInTheDocument();
    expect(screen.getAllByText(/12,568/i).length).toBeGreaterThan(0);

    expect(screen.getByText(/Checkout|Untagged/i)).toBeInTheDocument();
    expect(screen.getByText('315')).toBeInTheDocument();

    expect(screen.getByText(/Loss Alerts|Theft Alerts/i)).toBeInTheDocument();
    expect(screen.getByText('280')).toBeInTheDocument();
  });

  it('updates dynamic focus indicator on slice hover', () => {
    render(<TagStatusDistributionChart metrics={defaultMetrics} />);

    expect(screen.getByText('Hover slices to inspect 3D layers')).toBeInTheDocument();

    const checkoutCard = screen.getByText(/Checkout|Untagged/i).closest('div');
    fireEvent.mouseEnter(checkoutCard);

    expect(screen.getByText('(2.4%)')).toBeInTheDocument();
  });

  it('calculates 3D pie slices dynamically across all 3 values (total, checkout, loss)', () => {
    const metrics = {
      totalTags: '45',
      checkout: '5',
      loss: '40',
      potentialLoss: '₹22,131',
    };

    render(<TagStatusDistributionChart metrics={metrics} />);

    expect(screen.getByText('Total Tags')).toBeInTheDocument();
    expect(screen.getAllByText('45').length).toBeGreaterThan(0);
    expect(screen.getByText(/Checkout|Untagged/i)).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText(/Loss Alerts|Theft Alerts/i)).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();

    // Hover checkout slice: 5 / (45 + 5 + 40) = 5.6%
    const checkoutCard = screen.getByText(/Checkout|Untagged/i).closest('div');
    fireEvent.mouseEnter(checkoutCard);
    expect(screen.getByText('(5.6%)')).toBeInTheDocument();

    // Hover loss slice: 40 / (45 + 5 + 40) = 44.4%
    const lossCard = screen.getByText(/Loss Alerts|Theft Alerts/i).closest('div');
    fireEvent.mouseEnter(lossCard);
    expect(screen.getByText('(44.4%)')).toBeInTheDocument();

    // Hover total tags slice: 45 / (45 + 5 + 40) = 50%
    const totalCard = screen.getByText('Total Tags').closest('div');
    fireEvent.mouseEnter(totalCard);
    expect(screen.getByText('(50%)')).toBeInTheDocument();
  });
});
