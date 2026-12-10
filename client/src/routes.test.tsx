import { render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import {
  createMemoryRouter,
  RouterProvider,
  type DataRouter,
} from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClassroomProfile, Plan, Teacher } from '@prep-period/shared';
import { getCurrentTeacher, login, logout } from './api/auth';
import { ApiError } from './api/client';
import {
  createPlan,
  deletePlan,
  duplicatePlan,
  getPlan,
  getPlans,
  updatePlan,
} from './api/plans';
import {
  createProfile,
  getProfile,
  getProfiles,
  updateProfile,
} from './api/profiles';
import { routes } from './routes';

vi.mock('./api/auth');
vi.mock('./api/plans');
vi.mock('./api/profiles');

const TEACHER: Teacher = {
  id: 'teacher-1',
  email: 'sub@example.com',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

const PROFILE: ClassroomProfile = {
  id: 'profile-1',
  name: 'Room 12',
  isDefault: true,
  schoolInfo: [],
  contacts: [],
  classroomNotes: [],
  studentNotes: [],
  inUse: true,
  isArchived: false,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

const PLAN: Plan = {
  id: 'plan-1',
  title: 'Thursday sub plan',
  date: null,
  todayNote: null,
  isTemplate: false,
  profile: PROFILE,
  blocks: [],
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

beforeEach(() => {
  vi.mocked(getCurrentTeacher).mockResolvedValue(TEACHER);
  vi.mocked(getPlans).mockResolvedValue({
    plans: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  vi.mocked(getProfiles).mockResolvedValue([PROFILE]);
  vi.mocked(getPlan).mockImplementation(async (id) => ({ ...PLAN, id }));
});

/**
 * Renders the app at the final path in `paths`, with the earlier paths
 * behind it in the browser history, as if visited in order. Returns the
 * router.
 */
function renderAt(...paths: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: paths });
  render(<RouterProvider router={router} />);
  return router;
}

/**
 * Opens the plan editor at the final path in `paths`, with the earlier paths
 * behind it in history, and leaves a draft block in it. Returns the router
 * and the user-event instance to keep using.
 */
async function renderEditorWithDraftBlock(...paths: string[]) {
  const user = userEvent.setup();
  const router = renderAt(...paths);
  await user.type(await screen.findByLabelText('Title'), 'Reading');
  return { router, user };
}

// a way of leaving the editor, given the test's router and user
type LeaveEditor = (router: DataRouter, user: UserEvent) => Promise<unknown>;

describe('routes: paths', () => {
  it('opens the plan list at /', async () => {
    const router = renderAt('/');
    expect(
      await screen.findByRole('heading', { name: 'Plans' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/plans');
  });

  it('shows the not-found page at an unknown path, whose Back to plans link opens the plan list', async () => {
    const user = userEvent.setup();
    renderAt('/nothing-here');

    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument();
    await user.click(
      await screen.findByRole('link', { name: 'Back to plans' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Plans' }),
    ).toBeInTheDocument();
  });

  it('shows the not-found page for a plan that does not exist', async () => {
    vi.mocked(getPlan).mockRejectedValue(
      new ApiError(404, { error: 'plan not found' }, 'Not Found'),
    );
    renderAt('/plans/missing/edit');
    expect(
      await screen.findByRole('heading', { name: 'Plan not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This plan doesn't exist. It may have been deleted."),
    ).toBeInTheDocument();
  });

  it('shows the not-found page for a profile that does not exist', async () => {
    vi.mocked(getProfile).mockRejectedValue(
      new ApiError(404, { error: 'profile not found' }, 'Not Found'),
    );
    renderAt('/profiles/missing/edit');
    expect(
      await screen.findByRole('heading', { name: 'Profile not found' }),
    ).toBeInTheDocument();
    expect(screen.getByText("This profile doesn't exist.")).toBeInTheDocument();
  });

  it('deleting a plan replaces it with the plan list in history', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(deletePlan).mockResolvedValue(undefined);
    const router = renderAt('/plans', `/plans/${PLAN.id}/edit`);

    await user.click(
      await screen.findByRole('button', { name: 'Delete plan' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/plans'));
    expect(router.state.historyAction).toBe('REPLACE');
  });
});

describe('routes: signing in and out', () => {
  it("at a page's path, shows the sign-in form while signed out and that page once signed in", async () => {
    const user = userEvent.setup();
    vi.mocked(getCurrentTeacher).mockRejectedValue(
      new ApiError(401, { error: 'not signed in' }, 'Unauthorized'),
    );
    vi.mocked(login).mockResolvedValue(TEACHER);
    const router = renderAt(`/plans/${PLAN.id}/edit`);

    await user.type(await screen.findByLabelText('Email'), TEACHER.email);
    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: PLAN.title }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`);
  });

  it('opens the plan list on sign-in from an unknown path', async () => {
    const user = userEvent.setup();
    vi.mocked(getCurrentTeacher).mockRejectedValue(
      new ApiError(401, { error: 'not signed in' }, 'Unauthorized'),
    );
    vi.mocked(login).mockResolvedValue(TEACHER);
    const router = renderAt('/nothing-here');

    await user.type(await screen.findByLabelText('Email'), TEACHER.email);
    expect(router.state.location.pathname).toBe('/');
    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'Plans' }),
    ).toBeInTheDocument();
  });

  it('after signing out from a page, signing back in opens the plan list, not that page', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(logout).mockResolvedValue(undefined);
    vi.mocked(login).mockResolvedValue(TEACHER);
    const { router, user } =
      await renderEditorWithDraftBlock(`/plans/${PLAN.id}/edit`);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await user.type(await screen.findByLabelText('Email'), TEACHER.email);
    expect(confirm).toHaveBeenCalledOnce();
    expect(router.state.location.pathname).toBe('/');

    await user.type(screen.getByLabelText('Password'), 'password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByRole('heading', { name: 'Plans' }),
    ).toBeInTheDocument();
  });
});

describe('routes: unsaved changes', () => {
  // Back undoes a history move the browser already made, while a link is
  // stopped before it starts, so each way of leaving is checked
  it.each<{ way: string; leave: LeaveEditor }>([
    {
      way: "the browser's Back button",
      leave: (router) => router.navigate(-1),
    },
    {
      way: 'the Close link',
      leave: (_router, user) =>
        user.click(screen.getByRole('link', { name: 'Close' })),
    },
  ])(
    'asks before leaving by $way, and cancelling the confirmation keeps the page and its draft',
    async ({ leave }) => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      const { router, user } = await renderEditorWithDraftBlock(
        '/plans',
        `/plans/${PLAN.id}/edit`,
      );

      await leave(router, user);
      await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
      expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`);
      expect(screen.getByLabelText('Title')).toHaveValue('Reading');
    },
  );

  it('asks before leaving the profile form, and cancelling the confirmation keeps the form and its draft', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const router = renderAt('/plans', '/profiles/new');
    await user.type(await screen.findByLabelText('Name'), 'Room 14');

    await router.navigate(-1);
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(router.state.location.pathname).toBe('/profiles/new');
    expect(screen.getByLabelText('Name')).toHaveValue('Room 14');
  });

  it('leaves once the teacher confirms leaving, and the discarded changes no longer trigger the confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { router, user } = await renderEditorWithDraftBlock(
      '/plans',
      `/plans/${PLAN.id}/edit`,
    );

    await router.navigate(-1);
    expect(
      await screen.findByRole('heading', { name: 'Plans' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/plans');

    await user.click(
      screen.getByRole('link', { name: 'New classroom profile' }),
    );
    expect(router.state.location.pathname).toBe('/profiles/new');
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("accepting the Duplicate button's confirmation makes and opens the copy, without asking again", async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const copy = { ...PLAN, id: 'copy-1' };
    vi.mocked(duplicatePlan).mockResolvedValue(copy);
    const { router, user } =
      await renderEditorWithDraftBlock(`/plans/${PLAN.id}/edit`);

    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${copy.id}/edit`),
    );
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("cancelling the Duplicate button's confirmation makes no copy and keeps the page", async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { router, user } =
      await renderEditorWithDraftBlock(`/plans/${PLAN.id}/edit`);

    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(duplicatePlan).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`);
  });

  it('deleting a plan with unsaved changes asks only the delete confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(deletePlan).mockResolvedValue(undefined);
    const { router, user } = await renderEditorWithDraftBlock(
      '/plans',
      `/plans/${PLAN.id}/edit`,
    );

    await user.click(screen.getByRole('button', { name: 'Delete plan' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/plans'));
    expect(confirm).toHaveBeenCalledOnce();
  });
});

describe('routes: reloading or closing the tab', () => {
  it('has the browser ask before reloading or closing only once the page has unsaved changes', async () => {
    const user = userEvent.setup();
    renderAt(`/plans/${PLAN.id}/edit`);
    const title = await screen.findByLabelText('Title');

    // browsers show their prompt when a page cancels this event
    const withoutDraft = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(withoutDraft);
    expect(withoutDraft.defaultPrevented).toBe(false);

    await user.type(title, 'Reading');
    const withDraft = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(withDraft);
    expect(withDraft.defaultPrevented).toBe(true);
  });
});

describe('routes: links from the plan list', () => {
  it('the Open link opens that saved plan', async () => {
    const user = userEvent.setup();
    vi.mocked(getPlans).mockResolvedValue({
      plans: [
        {
          id: PLAN.id,
          title: PLAN.title,
          date: PLAN.date,
          isTemplate: PLAN.isTemplate,
          updatedAt: PLAN.updatedAt,
          profile: { id: PROFILE.id, name: PROFILE.name, isArchived: false },
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    const router = renderAt('/plans');

    await user.click(
      await screen.findByRole('link', { name: `Open "${PLAN.title}"` }),
    );
    expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}`);
  });

  it("the New plan button opens the new plan's editor", async () => {
    const user = userEvent.setup();
    const created = { ...PLAN, id: 'plan-2' };
    vi.mocked(createPlan).mockResolvedValue(created);
    const router = renderAt('/plans');

    await user.type(await screen.findByLabelText('Title'), 'Friday sub plan');
    await user.click(screen.getByRole('button', { name: 'New plan' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${created.id}/edit`),
    );
  });
});

describe('routes: links from the saved plan', () => {
  it("the Duplicate button makes a copy and opens the copy's editor", async () => {
    const user = userEvent.setup();
    const copy = { ...PLAN, id: 'copy-1' };
    vi.mocked(duplicatePlan).mockResolvedValue(copy);
    const router = renderAt(`/plans/${PLAN.id}`);

    await user.click(await screen.findByRole('button', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${copy.id}/edit`),
    );
    expect(duplicatePlan).toHaveBeenCalledWith(PLAN.id);
  });
});

describe('routes: links from the plan editor', () => {
  it('the Close link opens the saved plan', async () => {
    const user = userEvent.setup();
    const router = renderAt(`/plans/${PLAN.id}/edit`);

    await user.click(await screen.findByRole('link', { name: 'Close' }));
    expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}`);
    expect(
      await screen.findByRole('link', { name: 'Edit' }),
    ).toBeInTheDocument();
  });

  it("the Edit profile link opens the plan's profile in the profile form, with the plan to return to", async () => {
    const user = userEvent.setup();
    vi.mocked(getProfile).mockResolvedValue(PROFILE);
    const router = renderAt(`/plans/${PLAN.id}/edit`);

    await user.click(await screen.findByRole('link', { name: 'Edit profile' }));
    expect(router.state.location.pathname).toBe(`/profiles/${PROFILE.id}/edit`);
    expect(router.state.location.search).toBe(`?planId=${PLAN.id}`);
  });

  it('choosing New classroom profile... in the Classroom profile dropdown opens a blank profile form, with the plan to return to', async () => {
    const user = userEvent.setup();
    const router = renderAt(`/plans/${PLAN.id}/edit`);

    const profileSelect = await screen.findByLabelText('Classroom profile');
    // the dropdown stays disabled until its profiles load
    await waitFor(() => expect(profileSelect).toBeEnabled());
    await user.selectOptions(profileSelect, 'New classroom profile...');
    expect(router.state.location.pathname).toBe('/profiles/new');
    expect(router.state.location.search).toBe(`?planId=${PLAN.id}`);
  });
});

describe('routes: leaving the profile form', () => {
  it('the Cancel link replaces the profile form with the plan list in history', async () => {
    const user = userEvent.setup();
    const router = renderAt('/plans', '/profiles/new');

    await user.click(await screen.findByRole('link', { name: 'Cancel' }));
    expect(router.state.location.pathname).toBe('/plans');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('saving an edited profile reopens the plan, still using that profile', async () => {
    const user = userEvent.setup();
    const renamed = { ...PROFILE, name: 'Room 9' };
    vi.mocked(getProfile).mockResolvedValue(PROFILE);
    vi.mocked(updateProfile).mockResolvedValue(renamed);
    const router = renderAt(
      `/plans/${PLAN.id}/edit`,
      `/profiles/${PROFILE.id}/edit?planId=${PLAN.id}`,
    );

    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, renamed.name);
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`),
    );
    expect(updatePlan).not.toHaveBeenCalled();
  });

  it("if a new profile can't be saved to the plan, the form keeps it, and the next Save profile click saves it to the plan and opens the plan's editor", async () => {
    const user = userEvent.setup();
    const created = { ...PROFILE, id: 'profile-2', name: 'Room 14' };
    vi.mocked(createProfile).mockResolvedValue(created);
    vi.mocked(updateProfile).mockResolvedValue(created);
    // the first try to save the new profile to the plan fails
    vi.mocked(updatePlan)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValue({ ...PLAN, profile: created });
    const router = renderAt(`/profiles/new?planId=${PLAN.id}`);
    const name = await screen.findByLabelText('Name');

    // first click: the profile is created, saving it to the plan fails
    await user.type(name, created.name);
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Network error');
    expect(name).toHaveValue(created.name);

    // second click: saves the created profile to the plan, then opens it
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`),
    );
    expect(updatePlan).toHaveBeenLastCalledWith(PLAN.id, {
      profileId: created.id,
    });
  });

  it("a profile created from a plan becomes that plan's profile, then its editor reopens", async () => {
    const user = userEvent.setup();
    const created = { ...PROFILE, id: 'profile-2', name: 'Room 14' };
    vi.mocked(createProfile).mockResolvedValue(created);
    vi.mocked(updatePlan).mockResolvedValue({ ...PLAN, profile: created });
    const router = renderAt(
      `/plans/${PLAN.id}/edit`,
      `/profiles/new?planId=${PLAN.id}`,
    );

    await user.type(await screen.findByLabelText('Name'), created.name);
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/plans/${PLAN.id}/edit`),
    );
    expect(updatePlan).toHaveBeenCalledWith(PLAN.id, {
      profileId: created.id,
    });
  });
});
