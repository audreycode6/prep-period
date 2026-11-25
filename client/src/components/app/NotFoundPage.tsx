import { Link } from 'react-router';

/**
 * The page shown when a path, or the plan or profile it names, doesn't
 * exist, with a link to the plan list.
 */
export function NotFoundPage() {
  return (
    <section>
      <h2>Page not found</h2>
      <p>This page doesn't exist.</p>
      <Link to="/plans">Back to plans</Link>
    </section>
  );
}
