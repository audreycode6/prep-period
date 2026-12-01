import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plan } from '@prep-period/shared';
import { ApiError } from '../../api/client';
import { getPlan } from '../../api/plans';
import { PrintPage } from './PrintPage';

vi.mock('../../api/plans');
// the mocked plan lacks the profile and blocks PlanView needs, so PlanView
// is replaced with one that renders nothing
vi.mock('./PlanView', () => ({ PlanView: () => null }));

// any title; the tests check PrintPage changes it
const APP_TITLE = 'Prep Period';

// any id; the tests only need the page, path and mocked plan to agree
const PLAN_ID = 'plan-1';

beforeEach(() => {
  document.title = APP_TITLE;
});

/**
 * Renders PrintPage for the plan `PLAN_ID` names, at its print path, with a
 * stand-in for that plan's editor. Returns RTL's render result.
 */
function renderPrintPage() {
  const router = createMemoryRouter(
    [
      { path: '/plans/:planId/print', element: <PrintPage planId={PLAN_ID} /> },
      { path: '/plans/:planId/edit', element: <p>Plan editor</p> },
    ],
    { initialEntries: [`/plans/${PLAN_ID}/print`] },
  );
  return render(<RouterProvider router={router} />);
}

/**
 * Renders PrintPage with the plan loading as one titled `title`. Returns
 * RTL's render result.
 */
function renderLoadedPrintPage(title: string) {
  vi.mocked(getPlan).mockResolvedValue({ id: PLAN_ID, title } as Plan);
  return renderPrintPage();
}

describe('PrintPage', () => {
  it("titles the tab with the plan's title once the plan loads", async () => {
    renderLoadedPrintPage('Thursday sub plan');
    await waitFor(() => expect(document.title).toBe('Thursday sub plan'));
  });

  it('puts back the title it replaced when the page closes', async () => {
    const { unmount } = renderLoadedPrintPage('Thursday sub plan');
    await waitFor(() => expect(document.title).toBe('Thursday sub plan'));
    unmount();
    expect(document.title).toBe(APP_TITLE);
  });

  it('enables the Print button once the plan loads', async () => {
    renderLoadedPrintPage('Thursday sub plan');
    const printButton = screen.getByRole('button', { name: 'Print' });

    expect(printButton).toBeDisabled();
    await waitFor(() => expect(printButton).toBeEnabled());
  });

  it("opens the browser's print dialog when the Print button is clicked", async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderLoadedPrintPage('Thursday sub plan');
    const printButton = screen.getByRole('button', { name: 'Print' });

    await waitFor(() => expect(printButton).toBeEnabled());
    await user.click(printButton);
    expect(print).toHaveBeenCalledOnce();
  });

  it('shows the load error and keeps the Print button disabled', async () => {
    vi.mocked(getPlan).mockRejectedValue(new Error('Plan not found'));
    renderPrintPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Plan not found',
    );
    expect(screen.queryByText('Loading plan...')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  });

  it('shows the not-found page when the plan does not exist', async () => {
    vi.mocked(getPlan).mockRejectedValue(
      new ApiError(404, { error: 'plan not found' }, 'Not Found'),
    );
    renderPrintPage();

    expect(
      await screen.findByRole('heading', { name: 'Plan not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This plan doesn't exist. It may have been deleted."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("opens the plan's editor when the Back to plan link is clicked", async () => {
    const user = userEvent.setup();
    renderLoadedPrintPage('Thursday sub plan');
    await user.click(screen.getByRole('link', { name: 'Back to plan' }));
    expect(screen.getByText('Plan editor')).toBeInTheDocument();
  });
});
