import { Link } from 'react-router';

type Props = {
  heading?: string;
  message?: string;
};

/**
 * The page shown when something doesn't exist, with a link to the plan
 * list. `heading` and `message` say what's missing.
 */
export function NotFoundPage({
  heading = 'Page not found',
  message = "This page doesn't exist.",
}: Props) {
  return (
    <section>
      <h2>{heading}</h2>
      <p>{message}</p>
      <Link to="/plans">Back to plans</Link>
    </section>
  );
}

/**
 * The not-found page for a plan that doesn't exist.
 */
export function PlanNotFoundPage() {
  return (
    <NotFoundPage
      heading="Plan not found"
      message="This plan doesn't exist. It may have been deleted."
    />
  );
}
