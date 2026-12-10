import type {
  Block,
  BlockCreateRequest,
  Plan,
  PlanCreateRequest,
  PlanListResponse,
  PlanUpdate,
} from '@prep-period/shared';
import { apiDel, apiGet, apiPatch, apiPost } from './client';

/**
 * Returns the first page of the teacher's plans, most recently updated
 * first, with the number of plans across all pages.
 */
export function getPlans() {
  return apiGet<PlanListResponse>('/plans');
}

export function getPlan(id: string) {
  return apiGet<Plan>(`/plans/${id}`);
}

export function createPlan(plan: PlanCreateRequest) {
  return apiPost<Plan>('/plans', plan);
}

/**
 * Updates only the fields present in `changes` and returns the updated plan.
 */
export function updatePlan(id: string, changes: PlanUpdate) {
  return apiPatch<Plan>(`/plans/${id}`, changes);
}

/**
 * Deletes the plan along with its blocks, activities and annotations.
 */
export function deletePlan(id: string) {
  return apiDel(`/plans/${id}`);
}

/**
 * Creates a copy of the plan as a new plan, blocks, activities and
 * annotations included, and returns the new plan.
 */
export function duplicatePlan(id: string) {
  return apiPost<Plan>(`/plans/${id}/duplicate`);
}

export function addBlock(planId: string, block: BlockCreateRequest) {
  return apiPost<Block>(`/plans/${planId}/blocks`, block);
}
