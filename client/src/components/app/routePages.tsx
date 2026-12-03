import { useParams, useSearchParams } from 'react-router';
import type { ClassroomProfile } from '@prep-period/shared';
import { updatePlan } from '../../api/plans';
import { PlanEditor } from '../plans/PlanEditor';
import { PlanList } from '../plans/PlanList';
import { PlanPage } from '../plans/PlanPage';
import { ProfileForm } from '../profiles/ProfileForm';
import { useSignedInContext } from './signedInContext';

// each page's route path names its ids, so they're always in its params

/**
 * The plan list, at `/plans`.
 */
export function PlanListRoute() {
  const { duplicateAndEdit } = useSignedInContext();
  return <PlanList onDuplicate={duplicateAndEdit} />;
}

/**
 * The saved plan at `/plans/:planId`.
 */
export function PlanRoute() {
  const planId = useParams().planId!;
  const { duplicateAndEdit } = useSignedInContext();
  return (
    <PlanPage planId={planId} onDuplicate={() => duplicateAndEdit(planId)} />
  );
}

/**
 * The editor for the plan at `/plans/:planId/edit`. Returns to the plan list
 * once the plan is deleted.
 */
export function PlanEditorRoute() {
  const planId = useParams().planId!;
  const { onUnsavedChange, duplicateAndEdit, leaveWithoutAsking } =
    useSignedInContext();
  return (
    <PlanEditor
      // a new editor for each plan: drafts never carry over to a copy
      key={planId}
      planId={planId}
      onDeleted={() => leaveWithoutAsking('/plans', { replace: true })}
      onDuplicate={() => duplicateAndEdit(planId)}
      onUnsavedChange={onUnsavedChange}
    />
  );
}

/**
 * The profile form: at `/profiles/new` it creates a profile, at
 * `/profiles/:profileId/edit` it edits one. With `?planId=` it returns to
 * that plan's editor, setting a profile it creates on that plan; otherwise
 * it returns to the plan list. Saving or cancelling replaces the form in the
 * browser's history.
 */
export function ProfileFormRoute() {
  const { profileId = null } = useParams();
  const [searchParams] = useSearchParams();
  const planId = searchParams.get('planId');
  const { onUnsavedChange, leaveWithoutAsking } = useSignedInContext();
  const returnTo = planId === null ? '/plans' : `/plans/${planId}/edit`;

  async function handleSaved(profile: ClassroomProfile) {
    if (profileId === null && planId !== null) {
      await updatePlan(planId, { profileId: profile.id });
    }
    leaveWithoutAsking(returnTo, { replace: true });
  }

  return (
    <ProfileForm
      // a new form for each profile: a draft never carries over to another
      key={profileId}
      profileId={profileId}
      returnTo={returnTo}
      onSaved={handleSaved}
      onUnsavedChange={onUnsavedChange}
    />
  );
}
