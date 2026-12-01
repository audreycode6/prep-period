import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ClassroomProfile } from '@prep-period/shared';
import { createProfile, getProfiles, updateProfile } from '../../api/profiles';
import { ProfileForm } from './ProfileForm';

vi.mock('../../api/profiles');

const CREATED: ClassroomProfile = {
  id: 'profile-2',
  name: 'Room 14',
  isDefault: false,
  schoolInfo: [],
  contacts: [],
  classroomNotes: [],
  studentNotes: [],
  inUse: false,
  isArchived: false,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

type OnSaved = (profile: ClassroomProfile) => Promise<void>;

/**
 * Renders the form for a new profile, calling `onSaved` after each save,
 * inside a router for its Cancel link.
 */
function renderNewProfileForm(onSaved: OnSaved) {
  const router = createMemoryRouter(
    [
      {
        path: '/profiles/new',
        element: (
          <ProfileForm profileId={null} returnTo="/plans" onSaved={onSaved} />
        ),
      },
    ],
    { initialEntries: ['/profiles/new'] },
  );
  render(<RouterProvider router={router} />);
}

describe('ProfileForm', () => {
  it('a Save profile click after a failed onSaved updates the created profile', async () => {
    const user = userEvent.setup();
    vi.mocked(getProfiles).mockResolvedValue([CREATED]);
    vi.mocked(createProfile).mockResolvedValue(CREATED);
    vi.mocked(updateProfile).mockResolvedValue(CREATED);
    const onSaved = vi
      .fn<OnSaved>()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValue(undefined);
    renderNewProfileForm(onSaved);

    await user.type(await screen.findByLabelText('Name'), CREATED.name);
    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Network error');

    await user.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(createProfile).toHaveBeenCalledOnce();
    expect(updateProfile).toHaveBeenCalledWith(
      CREATED.id,
      expect.objectContaining({ name: CREATED.name }),
    );
  });
});
