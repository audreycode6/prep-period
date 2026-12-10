import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlanListResponse, PlanSummary } from '@prep-period/shared';
import { createApp } from '../app.js';
import { db } from '../db.js';
import { sessionStore } from '../middleware/session.js';
import { createPlan, insertPlanRow } from '../test/plans.js';
import { teacherWithProfile, twoTeachers } from '../test/teachers.js';

// the page size and query length GET /api/plans promises
const PLANS_PER_PAGE = 20;
const QUERY_MAX_LENGTH = 255;

beforeEach(async () => {
  await db.raw('truncate table teachers, session cascade');
});

afterAll(async () => {
  await sessionStore.close(); // connect-pg-simple's pool
  await db.destroy(); // knex's pool
});

/** Returns the titles of the plans a GET /api/plans response lists. */
function listedTitles(res: { body: PlanListResponse }): string[] {
  return res.body.plans.map((plan) => plan.title);
}

/** Returns the numbers from 1 to `count`, in order. */
function numbersUpTo(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

/* Test Ownership:
 A teacher's plan list holds only their own plans, and filtering by another
 teacher's profile must not give away that the profile exists.
 */
describe('plans list: another teacher', () => {
  it("lists only the teacher's own plans on GET /, with total as the number of their plans", async () => {
    const { owner, other } = await twoTeachers();
    const planId = await createPlan(owner.agent);
    await createPlan(other.agent);

    const res = await owner.agent.get('/api/plans');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      plans: [
        {
          id: planId,
          title: 'Monday',
          date: null,
          isTemplate: false,
          updatedAt: expect.any(String),
          profile: {
            id: owner.profileId,
            name: "owner@example.com's classroom",
            isArchived: false,
          },
        },
      ],
      total: 1,
      page: 1,
      pageSize: PLANS_PER_PAGE,
    });
  });

  it("answers the same empty list on GET / for another teacher's profileId as for one that doesn't exist", async () => {
    const { owner, other } = await twoTeachers();
    await createPlan(owner.agent);
    await createPlan(other.agent);

    const res = await other.agent
      .get('/api/plans')
      .query({ profileId: owner.profileId });
    const missing = await other.agent
      .get('/api/plans')
      .query({ profileId: crypto.randomUUID() });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ plans: [], total: 0 });
    expect(res.body).toEqual(missing.body);
  });
});

/* Test page:
 plans come one page at a time, most recently updated first, and total counts
 every plan across all pages. Plans are inserted straight into Postgres with
 insertPlanRow, since the routes always set updated_at to now and the order
 tests need set dates.
 */
describe('plans list: pages', () => {
  it('lists plans one page at a time, most recently updated first', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const days = numbersUpTo(PLANS_PER_PAGE + 5);
    // inserted oldest first: "Day n" was last updated on November n
    for (const day of days) {
      await insertPlanRow(user.teacherId, user.profileId, {
        title: `Day ${day}`,
        updatedAt: new Date(Date.UTC(2026, 10, day)),
      });
    }
    const newestFirst = days.map((day) => `Day ${day}`).reverse();

    const pageOneRes = await user.agent.get('/api/plans');
    const pageTwoRes = await user.agent.get('/api/plans').query({ page: 2 });

    expect(pageOneRes.body).toMatchObject({
      total: days.length,
      page: 1,
      pageSize: PLANS_PER_PAGE,
    });
    expect(listedTitles(pageOneRes)).toEqual(
      newestFirst.slice(0, PLANS_PER_PAGE),
    );
    expect(pageTwoRes.body).toMatchObject({
      total: days.length,
      page: 2,
      pageSize: PLANS_PER_PAGE,
    });
    expect(listedTitles(pageTwoRes)).toEqual(newestFirst.slice(PLANS_PER_PAGE));
  });

  it('lists no plans on a page past the end, with the total across all pages', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    await createPlan(user.agent);

    const res = await user.agent.get('/api/plans').query({ page: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      plans: [],
      total: 1,
      page: 2,
      pageSize: PLANS_PER_PAGE,
    });
  });
});

/* Test query, profileId and kind:
 each filter keeps only the plans it matches, the filters combine, and total
 counts only the matches.
 */
describe('plans list: filters', () => {
  it('lists only plans whose title contains query, case insensitive', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    for (const title of ['Monday Math', 'math review', 'Science']) {
      await insertPlanRow(user.teacherId, user.profileId, { title });
    }

    const res = await user.agent.get('/api/plans').query({ query: 'MATH' });

    expect(listedTitles(res).sort()).toEqual(['Monday Math', 'math review']);
    expect(res.body.total).toBe(2);
  });

  // ILIKE reads % and _ as wildcards and \ as its escape character
  it('matches %, _ and \\ in query literally', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const titlesWithPatternCharacters = ['100% done', 'a_b', 'a\\b'];
    // read as a pattern, % and _ match every title and \ matches none
    for (const title of [...titlesWithPatternCharacters, 'Monday']) {
      await insertPlanRow(user.teacherId, user.profileId, { title });
    }

    const percentRes = await user.agent.get('/api/plans').query({ query: '%' });
    const underscoreRes = await user.agent
      .get('/api/plans')
      .query({ query: '_' });
    const backslashRes = await user.agent
      .get('/api/plans')
      .query({ query: '\\' });

    expect(listedTitles(percentRes)).toEqual(['100% done']);
    expect(listedTitles(underscoreRes)).toEqual(['a_b']);
    expect(listedTitles(backslashRes)).toEqual(['a\\b']);
  });

  it('ignores spaces at the start and end of query, keeping those inside it', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    for (const title of ['Monday Math', 'Science']) {
      await insertPlanRow(user.teacherId, user.profileId, { title });
    }

    const res = await user.agent
      .get('/api/plans')
      .query({ query: ' monday math ' });

    expect(listedTitles(res)).toEqual(['Monday Math']);
  });

  it('lists every plan when query is blank', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    for (const title of ['Monday Math', 'Science']) {
      await insertPlanRow(user.teacherId, user.profileId, { title });
    }

    const res = await user.agent.get('/api/plans').query({ query: '   ' });

    expect(listedTitles(res).sort()).toEqual(['Monday Math', 'Science']);
  });

  it('lists only the plans on the profile the profileId query parameter names', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const labRes = await user.agent
      .post('/api/profiles')
      .send({ name: 'Science lab' });
    await insertPlanRow(user.teacherId, user.profileId, { title: 'Homeroom' });
    await insertPlanRow(user.teacherId, labRes.body.id, { title: 'Lab day' });

    const res = await user.agent
      .get('/api/plans')
      .query({ profileId: labRes.body.id });

    expect(listedTitles(res)).toEqual(['Lab day']);
    expect(res.body.total).toBe(1);
  });

  it('lists the plans on an archived profile when the profileId query parameter names it', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const labRes = await user.agent
      .post('/api/profiles')
      .send({ name: 'Science lab' });
    await insertPlanRow(user.teacherId, labRes.body.id, { title: 'Lab day' });
    await user.agent.post(`/api/profiles/${labRes.body.id}/archive`);

    const res = await user.agent
      .get('/api/plans')
      .query({ profileId: labRes.body.id });

    expect(listedTitles(res)).toEqual(['Lab day']);
    expect(res.body.total).toBe(1);
  });

  it('lists templates and other plans on GET / without a kind query parameter, with isTemplate telling them apart', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const planId = await createPlan(user.agent);
    const templateId = await createPlan(user.agent);
    await user.agent
      .patch(`/api/plans/${templateId}`)
      .send({ isTemplate: true });

    const res = await user.agent.get('/api/plans');

    expect(res.status).toBe(200);
    const isTemplateById = Object.fromEntries(
      res.body.plans.map((plan: PlanSummary) => [plan.id, plan.isTemplate]),
    );
    expect(isTemplateById).toEqual({ [planId]: false, [templateId]: true });
  });

  it('lists the plans the kind query parameter names: templates, other plans or both', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    await insertPlanRow(user.teacherId, user.profileId, { title: 'Monday' });
    await insertPlanRow(user.teacherId, user.profileId, {
      title: 'Field trip',
      isTemplate: true,
    });

    const listTitlesOfKind = async (kind: string) =>
      listedTitles(await user.agent.get('/api/plans').query({ kind })).sort();

    expect(await listTitlesOfKind('templates')).toEqual(['Field trip']);
    expect(await listTitlesOfKind('plans')).toEqual(['Monday']);
    expect(await listTitlesOfKind('all')).toEqual(['Field trip', 'Monday']);
  });

  it('lists only the plans matching query, profileId and kind together', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');
    const labRes = await user.agent
      .post('/api/profiles')
      .send({ name: 'Science lab' });
    await insertPlanRow(user.teacherId, user.profileId, {
      title: 'Math quiz',
      isTemplate: true,
    });
    // each fails one filter: another title, another profile, not a template
    await insertPlanRow(user.teacherId, user.profileId, {
      title: 'Science',
      isTemplate: true,
    });
    await insertPlanRow(user.teacherId, labRes.body.id, {
      title: 'Math lab',
      isTemplate: true,
    });
    await insertPlanRow(user.teacherId, user.profileId, { title: 'Math plan' });

    const res = await user.agent.get('/api/plans').query({
      query: 'math',
      profileId: user.profileId,
      kind: 'templates',
    });

    expect(listedTitles(res)).toEqual(['Math quiz']);
    expect(res.body.total).toBe(1);
  });
});

/* Test query parameters the schema refuses:
 each one answers 400 naming the field.
 */
describe('plans list: bad input', () => {
  it('answers 400 naming the field on GET / with a kind, page, profileId or query the schema refuses', async () => {
    const user = await teacherWithProfile(createApp(), 'user@example.com');

    const refusedParams = [
      { kind: 'drafts' },
      { page: '0' },
      { page: '1.5' },
      { page: 'abc' },
      { page: '99999999999999999999' },
      { profileId: 'not-a-uuid' },
      { query: 'a'.repeat(QUERY_MAX_LENGTH + 1) },
    ];
    for (const params of refusedParams) {
      const res = await user.agent.get('/api/plans').query(params);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid query');
      expect(Object.keys(res.body.fields)).toEqual(Object.keys(params));
    }
  });
});
