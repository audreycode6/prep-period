import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan } from '@prep-period/shared';
import { ApiError } from '../../api/client';
import { getPlan } from '../../api/plans';
import { PlanPage } from './PlanPage';

vi.mock('../../api/plans');
// the mocked plan lacks the profile and blocks PlanView needs, so PlanView
// is replaced with one that renders nothing
vi.mock('./PlanView', () => ({ PlanView: () => null }));

// any title; the tests check PlanPage changes it
const APP_TITLE = 'Prep Period';

// any id; the tests only need the page, path and mocked plan to agree
const PLAN_ID = 'plan-1';

beforeEach(() => {
  document.title = APP_TITLE;
});

/**
 * Renders PlanPage for the plan `PLAN_ID` names, at its path, with stand-ins
 * for the plan list and that plan's editor. `onDuplicate` defaults to one
 * that resolves. Returns RTL's render result.
 */
function renderPlanPage(
  onDuplicate: () => Promise<void> = () => Promise.resolve(),
) {
  const router = createMemoryRouter(
    [
      {
        path: '/plans/:planId',
        element: <PlanPage planId={PLAN_ID} onDuplicate={onDuplicate} />,
      },
      { path: '/plans/:planId/edit', element: <p>Plan editor</p> },
      { path: '/plans', element: <p>Plan list</p> },
    ],
    { initialEntries: [`/plans/${PLAN_ID}`] },
  );
  return render(<RouterProvider router={router} />);
}

/**
 * Renders PlanPage with a loaded plan that has only an id and `title`.
 * Returns RTL's render result.
 */
function renderLoadedPlanPage(title: string) {
  vi.mocked(getPlan).mockResolvedValue({ id: PLAN_ID, title } as Plan);
  return renderPlanPage();
}

describe('PlanPage', () => {
  it("titles the tab with the plan's title once the plan loads", async () => {
    renderLoadedPlanPage('Thursday sub plan');
    await waitFor(() => expect(document.title).toBe('Thursday sub plan'));
  });

  it('puts back the title it replaced when the page closes', async () => {
    const { unmount } = renderLoadedPlanPage('Thursday sub plan');
    await waitFor(() => expect(document.title).toBe('Thursday sub plan'));
    unmount();
    expect(document.title).toBe(APP_TITLE);
  });

  it('enables the Print button once the plan loads', async () => {
    renderLoadedPlanPage('Thursday sub plan');
    const printButton = screen.getByRole('button', { name: 'Print' });

    expect(printButton).toBeDisabled();
    await waitFor(() => expect(printButton).toBeEnabled());
  });

  it("opens the browser's print dialog when the Print button is clicked", async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderLoadedPlanPage('Thursday sub plan');
    const printButton = screen.getByRole('button', { name: 'Print' });

    await waitFor(() => expect(printButton).toBeEnabled());
    await user.click(printButton);
    expect(print).toHaveBeenCalledOnce();
  });

  it('shows the error and keeps the Print button disabled when the plan fails to load', async () => {
    vi.mocked(getPlan).mockRejectedValue(new Error('Network error'));
    renderPlanPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Network error');
    expect(screen.queryByText('Loading plan...')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  });

  it('shows the not-found page when the plan does not exist', async () => {
    vi.mocked(getPlan).mockRejectedValue(
      new ApiError(404, { error: 'plan not found' }, 'Not Found'),
    );
    renderPlanPage();

    expect(
      await screen.findByRole('heading', { name: 'Plan not found' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("opens the plan's editor when the Edit link is clicked", async () => {
    const user = userEvent.setup();
    renderLoadedPlanPage('Thursday sub plan');
    await user.click(screen.getByRole('link', { name: 'Edit' }));
    expect(screen.getByText('Plan editor')).toBeInTheDocument();
  });

  it('opens the plan list when the Back to plans link is clicked', async () => {
    const user = userEvent.setup();
    renderLoadedPlanPage('Thursday sub plan');
    await user.click(screen.getByRole('link', { name: 'Back to plans' }));
    expect(screen.getByText('Plan list')).toBeInTheDocument();
  });

  it('shows the error when Duplicate is clicked and onDuplicate rejects', async () => {
    const user = userEvent.setup();
    vi.mocked(getPlan).mockResolvedValue({ id: PLAN_ID } as Plan);
    renderPlanPage(() => Promise.reject(new Error('Network error')));

    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Network error');
  });
});
