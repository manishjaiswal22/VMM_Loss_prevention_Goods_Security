import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TheftByTimeOfDay from '../../components/analytics/TheftByTimeOfDay';

describe('TheftByTimeOfDay Component', () => {
  it('renders "Theft by Time of Day" header and hourly chart slots', () => {
    render(<TheftByTimeOfDay />);

    expect(screen.getByText(/Hourly theft trends|Theft by Time of Day/i)).toBeInTheDocument();
    expect(screen.getByText('View Details')).toBeInTheDocument();
  });

  it('opens detailed hourly breakdown modal when "View Details" is clicked', () => {
    render(<TheftByTimeOfDay />);

    const detailsBtn = screen.getByText('View Details');
    fireEvent.click(detailsBtn);

    expect(screen.getByText(/Hourly theft trends - Detailed Analysis|Theft by Time of Day - Detailed Analysis/i)).toBeInTheDocument();
    expect(screen.getByText('Total Thefts')).toBeInTheDocument();
  });

  it('closes modal when close button is clicked', () => {
    render(<TheftByTimeOfDay />);

    fireEvent.click(screen.getByText('View Details'));
    expect(screen.getByText(/Hourly theft trends - Detailed Analysis|Theft by Time of Day - Detailed Analysis/i)).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeBtn);

    expect(screen.queryByText(/Hourly theft trends - Detailed Analysis|Theft by Time of Day - Detailed Analysis/i)).not.toBeInTheDocument();
  });
});
