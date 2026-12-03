import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Plan } from '@prep-period/shared';
import { ApiError, errorMessage } from '../../api/client';
import { getPlan } from '../../api/plans';
import { useRequest } from '../../hooks/useRequest';
import { PlanNotFoundPage } from '../app/NotFoundPage';
import { PlanView } from './PlanView';

type Props = {
  planId: string;
  onDuplicate: () => Promise<void>;
};

/**
 * The saved plan, read-only. Print stays disabled until the plan loads, and
 * from then until the page closes the tab's title is the plan's title. A
 * rejected `onDuplicate` shows its error. Shows an error when the plan fails
 * to load, and the not-found page when it doesn't exist.
 */
export function PlanPage({ planId, onDuplicate }: Props) {
  // null until the load answers
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planNotFound, setPlanNotFound] = useState(false);
  const { pending: copying, error: copyError, run: runCopy } = useRequest();

  useEffect(() => {
    getPlan(planId)
      .then(setPlan)
      .catch((err: unknown) =>
        err instanceof ApiError && err.status === 404
          ? setPlanNotFound(true)
          : setError(errorMessage(err)),
      );
  }, [planId]);

  // browsers suggest the page's title as a saved PDF's file name
  useEffect(() => {
    if (plan === null) return;
    const appTitle = document.title;
    document.title = plan.title;
    return () => {
      document.title = appTitle;
    };
  }, [plan]);

  if (planNotFound) return <PlanNotFoundPage />;

  return (
    <section>
      <div className="screen-only">
        <Link to="/plans">Back to plans</Link>
        <Link to={`/plans/${planId}/edit`}>Edit</Link>
        <button
          type="button"
          disabled={plan === null}
          onClick={() => window.print()}
        >
          Print
        </button>
        <button
          type="button"
          disabled={copying}
          onClick={() => runCopy(onDuplicate)}
        >
          Duplicate
        </button>
        {copyError && <p role="alert">{copyError}</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {plan === null ? (
        !error && <p>Loading plan...</p>
      ) : (
        <PlanView plan={plan} />
      )}
    </section>
  );
}
