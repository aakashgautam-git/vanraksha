import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CategoryTag, SeverityBadge, StatusBadge } from './Badges.jsx';
import { StatusSteps } from './Timeline.jsx';

describe('badges', () => {
  it('shows human labels and the score', () => {
    render(
      <>
        <StatusBadge status="under_review" />
        <SeverityBadge severity="critical" score={85} />
        <CategoryTag category="mining" />
      </>,
    );
    expect(screen.getByText('Under review')).toHaveClass('status-under_review');
    expect(screen.getByText('Critical')).toHaveTextContent('Critical85');
    expect(screen.getByText(/Illegal mining/)).toBeInTheDocument();
  });
});

describe('StatusSteps', () => {
  it('marks steps up to the current status as done', () => {
    render(<StatusSteps status="dispatched" />);
    const steps = screen.getAllByRole('listitem');
    expect(steps.map((li) => li.classList.contains('done'))).toEqual([true, true, true, false]);
    expect(steps[2]).toHaveAttribute('aria-current', 'step');
  });

  it('explains a closed report instead of showing progress', () => {
    render(<StatusSteps status="rejected" />);
    expect(screen.getByText(/without further action/)).toBeInTheDocument();
  });
});
