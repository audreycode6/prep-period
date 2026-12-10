import type {
  Plan,
  PlanCreate,
  PlanListQuery,
  PlanListResponse,
  PlanUpdate,
} from '@prep-period/shared';
import { db } from '../db.js';
import { BLOCK_ORDER, copyBlocks } from './blocks.js';
import {
  readBlockContents,
  toBlock,
  toPlan,
  toSummary,
  type BlockRow,
  type PlanRow,
  type PlanSummaryRow,
} from './planRows.js';
import {
  findDefaultProfileId,
  findProfileIncludingArchived,
} from './profiles.js';

// plans.title is a varchar(255)
const TITLE_MAX_LENGTH = 255;
const COPY_SUFFIX = ' (copy)';
const PLANS_PER_PAGE = 20;
const ILIKE_PATTERN_CHARACTERS = /[\\%_]/g;

/**
 * Returns the text with a backslash before each `%`, `_` and `\`, so ILIKE
 * matches them as themselves instead of as a pattern.
 */
function escapeIlikePattern(text: string): string {
  return text.replace(ILIKE_PATTERN_CHARACTERS, '\\$&');
}

/**
 * Lists one page of summaries of the teacher's plans, most recently updated
 * first, keeping only plans that match every filter given: a title
 * containing case insensitive `query`, the profile `profileId`, and the `kind`.
 * A blank `query` matches every title. Plans on archived profiles are
 * included. `total` counts the matches across all pages, even on a page
 * past the end, which has no plans.
 */
export async function listPlans(
  teacherId: string,
  { query, profileId, kind, page }: PlanListQuery,
): Promise<PlanListResponse> {
  const matchingPlans = db('plans')
    .join('classroom_profiles', 'classroom_profiles.id', 'plans.profile_id')
    .where('plans.teacher_id', teacherId);
  if (query)
    matchingPlans.whereILike('plans.title', `%${escapeIlikePattern(query)}%`);
  if (profileId) matchingPlans.where('plans.profile_id', profileId);
  if (kind !== 'all') {
    matchingPlans.where('plans.is_template', kind === 'templates');
  }
  // Postgres returns count(*) as a string
  const [{ total }] = await matchingPlans.clone().count({ total: '*' });
  const rows: PlanSummaryRow[] = await matchingPlans
    // without id, plans with the same updated_at could change order between
    // pages and show twice or not at all
    .orderBy([
      { column: 'plans.updated_at', order: 'desc' },
      { column: 'plans.id' },
    ])
    .limit(PLANS_PER_PAGE)
    .offset((page - 1) * PLANS_PER_PAGE)
    .select(
      'plans.id',
      'plans.title',
      'plans.date',
      'plans.is_template',
      'plans.updated_at',
      'classroom_profiles.id as profile_id',
      'classroom_profiles.name as profile_name',
      'classroom_profiles.archived_at as profile_archived_at',
    );
  return {
    plans: rows.map(toSummary),
    total: Number(total),
    page,
    pageSize: PLANS_PER_PAGE,
  };
}

/**
 * Builds the full plan from its row: the profile (archived included), blocks
 * ordered by their times, and each block's activities and annotations by
 * position.
 */
async function assemblePlan(teacherId: string, row: PlanRow): Promise<Plan> {
  const profile = await findProfileIncludingArchived(teacherId, row.profile_id);
  if (!profile) {
    throw new Error('Every plan should have a profile, but this one has none');
  }

  const blockRows = await db<BlockRow>('blocks')
    .where({ plan_id: row.id })
    .orderBy(BLOCK_ORDER);
  const { activities, annotations } = await readBlockContents(
    db,
    blockRows.map((block) => block.id),
  );

  const blocks = blockRows.map((blockRow) =>
    toBlock(
      blockRow,
      activities.get(blockRow.id) ?? [],
      annotations.get(blockRow.id) ?? [],
    ),
  );
  return toPlan(row, profile, blocks);
}

/**
 * Gets the teacher's plan by id, with its profile (archived included), blocks
 * ordered by their times, and each block's activities and annotations by
 * position.
 * Returns undefined when the plan is not found or not yours.
 */
export async function findPlan(
  teacherId: string,
  id: string,
): Promise<Plan | undefined> {
  const row = await db<PlanRow>('plans')
    .where({ id, teacher_id: teacherId })
    .first();
  return row ? assemblePlan(teacherId, row) : undefined;
}

/**
 * Creates a plan with no blocks. Without a profileId it uses the teacher's
 * default profile. Returns:
 * the new plan: done
 * 'no_profile': no profileId, and the teacher has no profile to default to
 * 'profile_not_found': profileId is not one of the teacher's profiles
 * 'profile_archived': profileId names an archived profile
 */
export async function insertPlan(
  teacherId: string,
  input: PlanCreate,
): Promise<Plan | 'no_profile' | 'profile_not_found' | 'profile_archived'> {
  let profileId: string;
  if (input.profileId) {
    const profile = await findProfileIncludingArchived(
      teacherId,
      input.profileId,
    );
    if (!profile) return 'profile_not_found';
    if (profile.isArchived) return 'profile_archived';
    profileId = profile.id;
  } else {
    const defaultProfileId = await findDefaultProfileId(teacherId);
    if (!defaultProfileId) return 'no_profile';
    profileId = defaultProfileId;
  }

  const [row]: PlanRow[] = await db('plans')
    .insert({
      teacher_id: teacherId,
      profile_id: profileId,
      title: input.title,
      date: input.date,
      today_note: input.todayNote,
    })
    .returning('*');
  return assemblePlan(teacherId, row);
}

/**
 * Applies a partial update: only the fields present in input change, and an
 * empty input changes nothing. A plan may keep an archived profile it already
 * uses, but cannot move to a different archived one. Returns:
 * the updated plan: done
 * 'profile_not_found': profileId is not one of this teacher's profiles
 * 'profile_archived': profileId is a different profile of theirs that is archived
 * undefined: plan not found or not yours
 */
export async function updatePlan(
  teacherId: string,
  id: string,
  input: PlanUpdate,
): Promise<Plan | 'profile_not_found' | 'profile_archived' | undefined> {
  const existing = await db<PlanRow>('plans')
    .where({ id, teacher_id: teacherId })
    .first();
  if (!existing) return undefined;

  if (
    input.profileId !== undefined &&
    input.profileId !== existing.profile_id
  ) {
    const profile = await findProfileIncludingArchived(
      teacherId,
      input.profileId,
    );
    if (!profile) return 'profile_not_found';
    // changing a plan to an archived profile is refused
    if (profile.isArchived) return 'profile_archived';
  }

  const changes: Record<string, unknown> = {};
  if (input.title !== undefined) changes.title = input.title;
  if (input.date !== undefined) changes.date = input.date;
  if (input.todayNote !== undefined) changes.today_note = input.todayNote;
  if (input.isTemplate !== undefined) changes.is_template = input.isTemplate;
  if (input.profileId !== undefined) changes.profile_id = input.profileId;
  if (Object.keys(changes).length === 0) {
    return assemblePlan(teacherId, existing);
  }

  const [row]: PlanRow[] = await db('plans')
    .where({ id, teacher_id: teacherId })
    .update({ ...changes, updated_at: db.fn.now() })
    .returning('*');
  // deleted between the read and the update
  if (!row) return undefined;
  return assemblePlan(teacherId, row);
}

/**
 * Returns the title with " (copy)" appended, trimming the end off a title too
 * long for the result to fit in TITLE_MAX_LENGTH.
 */
function toCopyTitle(title: string): string {
  const titleThatFits = title.slice(0, TITLE_MAX_LENGTH - COPY_SUFFIX.length);
  return titleThatFits.trimEnd() + COPY_SUFFIX;
}

/**
 * Copies the teacher's plan to a new plan titled "<title> (copy)", carrying
 * over its profile, today-note, blocks, activities and annotations under new
 * ids. Returns the new plan, or undefined when the plan is not found or not
 * yours.
 */
export async function duplicatePlan(
  teacherId: string,
  id: string,
): Promise<Plan | undefined> {
  const copyRow = await db.transaction(async (trx) => {
    const original = await trx<PlanRow>('plans')
      .where({ id, teacher_id: teacherId })
      .first();
    if (!original) return undefined;

    const [copy]: PlanRow[] = await trx('plans')
      .insert({
        teacher_id: teacherId,
        profile_id: original.profile_id,
        title: toCopyTitle(original.title),
        date: null, // cleared
        is_template: false, // start as regular plans
        today_note: original.today_note,
      })
      .returning('*');
    await copyBlocks(trx, original.id, copy.id);
    return copy;
  });
  return copyRow ? assemblePlan(teacherId, copyRow) : undefined;
}

/**
 * Deletes a plan along with its blocks and their activities and annotations.
 * Returns false when the plan is not found or not yours.
 */
export async function deletePlan(
  teacherId: string,
  id: string,
): Promise<boolean> {
  const deleted = await db('plans').where({ id, teacher_id: teacherId }).del();
  return deleted > 0;
}
