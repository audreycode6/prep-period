import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  overlappingBlockIds,
  type Block,
  type BlockUpdate,
  type Plan,
} from '@prep-period/shared';
import { deleteBlock, updateBlock } from '../../api/blocks';
import { ApiError, errorMessage } from '../../api/client';
import { addBlock, deletePlan, getPlan } from '../../api/plans';
import {
  useReportUnsavedChanges,
  useUnsavedSections,
  type OnUnsavedChange,
} from '../../hooks/unsavedChanges';
import { useRequest } from '../../hooks/useRequest';
import { PlanNotFoundPage } from '../app/NotFoundPage';
import { BlockForm, type BlockFormValues } from '../blocks/BlockForm';
import { PlanBlock } from '../blocks/PlanBlock';
import { PlanDate } from './PlanDate';
import { ProfileSelect } from '../profiles/ProfileSelect';
import { joinWithAnd, pluralize } from '../../text';
import { TemplateToggle } from './TemplateToggle';
import { TodayNote } from './TodayNote';

type Props = {
  planId: string;
  onDeleted: () => void;
  onDuplicate: () => Promise<void>;
  onUnsavedChange?: OnUnsavedChange;
};

/**
 * Editor for one plan: its date, profile, today-note and blocks, with their
 * activities and annotations. `onDeleted` fires only once the plan is
 * deleted, after confirming. A rejected `onDuplicate` shows its error.
 * `onUnsavedChange` covers the whole plan. A plan that doesn't exist shows
 * the not-found page.
 */
export function PlanEditor({
  planId,
  onDeleted,
  onDuplicate,
  onUnsavedChange,
}: Props) {
  const navigate = useNavigate();
  // null until the first load answers
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planNotFound, setPlanNotFound] = useState(false);
  // the block whose edit form is open, or null when none is
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const { pending: copying, error: copyError, run: runCopy } = useRequest();
  const { hasUnsavedChanges, onUnsavedChangeFor } = useUnsavedSections();
  useReportUnsavedChanges(hasUnsavedChanges, onUnsavedChange);

  useEffect(() => {
    getPlan(planId)
      .then(setPlan)
      .catch((err: unknown) =>
        err instanceof ApiError && err.status === 404
          ? setPlanNotFound(true)
          : setError(errorMessage(err)),
      );
  }, [planId]);

  async function reload() {
    try {
      setPlan(await getPlan(planId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleAdd(values: BlockFormValues) {
    await addBlock(planId, values);
    await reload();
  }

  /**
   * Saves an edited block: compares each form value with the block's saved
   * value and sends only the ones that differ, then reloads the plan and
   * closes the form. Sends no request when nothing changed.
   */
  async function handleEdit(block: Block, values: BlockFormValues) {
    const changes: BlockUpdate = {};
    if (values.title.trim() !== block.title) changes.title = values.title;
    // a blank field and a saved null both mean no description
    if ((values.description ?? '').trim() !== (block.description ?? ''))
      changes.description = values.description;
    if (values.startMinutes !== block.startMinutes)
      changes.startMinutes = values.startMinutes;
    if (values.endMinutes !== block.endMinutes)
      changes.endMinutes = values.endMinutes;

    if (Object.keys(changes).length > 0) {
      await updateBlock(block.id, changes);
      await reload();
    }
    setEditingBlockId(null);
  }

  /**
   * Asks for confirmation, naming how many activities and annotations will be
   * deleted with the block, then deletes it and reloads the plan. Cancel does
   * nothing.
   */
  async function handleDeleteBlock(block: Block) {
    const contents = [];
    if (block.activities.length > 0)
      contents.push(
        pluralize(block.activities.length, 'activity', 'activities'),
      );
    if (block.annotations.length > 0)
      contents.push(
        pluralize(block.annotations.length, 'annotation', 'annotations'),
      );
    const cascadeNote =
      contents.length === 0 ? '' : ` and its ${joinWithAnd(contents)}`;

    if (!window.confirm(`Delete the "${block.title}" block${cascadeNote}?`)) {
      return;
    }

    try {
      await deleteBlock(block.id);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  /**
   * Asks for confirmation, naming how many blocks will be deleted with the
   * plan, along with their activities and annotations, then deletes it and
   * returns to the plan list. Cancel does nothing.
   */
  async function handleDeletePlan() {
    if (plan === null) return;
    const count = plan.blocks.length;
    const cascadeNote =
      count === 0
        ? ''
        : ` and its ${pluralize(count, 'block', 'blocks')} with their activities and annotations`;

    if (!window.confirm(`Delete the "${plan.title}" plan${cascadeNote}?`)) {
      return;
    }

    try {
      await deletePlan(plan.id);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (planNotFound) return <PlanNotFoundPage />;

  // ids of the blocks whose times overlap another block's
  const overlappingIds = plan
    ? overlappingBlockIds(plan.blocks)
    : new Set<string>();

  return (
    <section>
      <Link to="/plans">Back to plans</Link>
      {error && <p role="alert">{error}</p>}
      {plan === null ? (
        !error && <p>Loading plan...</p>
      ) : (
        <>
          <h2>{plan.title}</h2>
          <Link to={`/plans/${plan.id}/print`}>Print View</Link>
          <TemplateToggle
            planId={plan.id}
            isTemplate={plan.isTemplate}
            onSaved={setPlan}
          />
          <button type="button" onClick={handleDeletePlan}>
            Delete plan
          </button>
          <button
            type="button"
            disabled={copying}
            onClick={() => runCopy(onDuplicate)}
          >
            Duplicate
          </button>
          {copyError && <p role="alert">{copyError}</p>}
          <h3>Add a block</h3>
          <BlockForm
            submitLabel="Add block"
            onSubmit={handleAdd}
            onUnsavedChange={onUnsavedChangeFor('newBlock')}
          />
          <PlanDate
            planId={plan.id}
            date={plan.date}
            onSaved={setPlan}
            onUnsavedChange={onUnsavedChangeFor('date')}
          />
          <ProfileSelect
            plan={plan}
            onSaved={setPlan}
            onNewProfile={() => navigate(`/profiles/new?planId=${plan.id}`)}
          />
          {!plan.profile.isArchived && (
            <Link to={`/profiles/${plan.profile.id}/edit?planId=${plan.id}`}>
              Edit profile
            </Link>
          )}
          <TodayNote
            planId={plan.id}
            todayNote={plan.todayNote}
            onSaved={setPlan}
            onUnsavedChange={onUnsavedChangeFor('todayNote')}
          />
          {plan.blocks.length === 0 ? (
            <p>No blocks yet.</p>
          ) : (
            <ol>
              {plan.blocks.map((block) => (
                <PlanBlock
                  key={block.id}
                  block={block}
                  isEditing={editingBlockId === block.id}
                  overlaps={overlappingIds.has(block.id)}
                  onEdit={() => setEditingBlockId(block.id)}
                  onCancelEdit={() => setEditingBlockId(null)}
                  onSave={(values) => handleEdit(block, values)}
                  onDelete={() => handleDeleteBlock(block)}
                  onContentSaved={reload}
                  onUnsavedChange={onUnsavedChangeFor(block.id)}
                />
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
