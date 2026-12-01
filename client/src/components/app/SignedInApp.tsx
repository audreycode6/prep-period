import { useEffect, useRef, useState } from 'react';
import {
  Outlet,
  useBlocker,
  useNavigate,
  type NavigateOptions,
  type To,
} from 'react-router';
import type { Teacher } from '@prep-period/shared';
import { logout } from '../../api/auth';
import { duplicatePlan } from '../../api/plans';
import { useRequest } from '../../hooks/useRequest';
import type { SignedInContext } from './signedInContext';

type Props = {
  teacher: Teacher;
  onSignedOut: () => void;
};

const LEAVE_UNSAVED_MESSAGE =
  'You have unsaved changes. Leave without saving them?';

/**
 * The app for a signed-in teacher, showing the page the path names.
 * Signing out resets the path to `/`, then calls `onSignedOut`; a failed
 * sign out shows its error. While the page has unsaved changes, leaving it
 * asks first, except through `leaveWithoutAsking`.
 */
export function SignedInApp({ teacher, onSignedOut }: Props) {
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  // the blocker clears it after one navigation, so later ones still ask
  const skipLeaveUnsavedConfirmation = useRef(false);
  const navigate = useNavigate();
  const { pending: signingOut, error, run } = useRequest();

  const blocker = useBlocker(() => {
    if (skipLeaveUnsavedConfirmation.current) {
      skipLeaveUnsavedConfirmation.current = false;
      return false;
    }
    return hasUnsavedChanges;
  });

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(LEAVE_UNSAVED_MESSAGE)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    // browsers show their own wording; preventing the unload is what asks
    function warnBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [hasUnsavedChanges]);

  /**
   * Whether the page can be left: true without asking when nothing is
   * unsaved. With unsaved changes, asks the teacher whether to leave without
   * saving them and returns their answer.
   */
  function confirmLeavingUnsaved() {
    return !hasUnsavedChanges || window.confirm(LEAVE_UNSAVED_MESSAGE);
  }

  function leaveWithoutAsking(to: To, options?: NavigateOptions) {
    skipLeaveUnsavedConfirmation.current = true;
    navigate(to, options);
  }

  /**
   * Duplicates the plan and opens the copy's editor. With unsaved changes it
   * asks first, and Cancel makes no copy. If the server can't make the copy,
   * throws its error and stays on the page.
   */
  async function duplicateAndEdit(planId: string) {
    if (!confirmLeavingUnsaved()) return;
    const copy = await duplicatePlan(planId);
    leaveWithoutAsking(`/plans/${copy.id}/edit`);
  }

  function handleSignOut() {
    if (!confirmLeavingUnsaved()) return;
    return run(async () => {
      await logout();
      leaveWithoutAsking('/', { replace: true });
      onSignedOut();
    });
  }

  const context: SignedInContext = {
    onUnsavedChange: setHasUnsavedChanges,
    duplicateAndEdit,
    leaveWithoutAsking,
  };

  return (
    <>
      <p className="screen-only">
        Signed in as {teacher.email}
        <button type="button" disabled={signingOut} onClick={handleSignOut}>
          Sign out
        </button>
      </p>
      {error && <p role="alert">{error}</p>}
      <Outlet context={context} />
    </>
  );
}
