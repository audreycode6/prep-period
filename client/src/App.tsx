import { useEffect, useState } from 'react';
import { Navigate, useMatches } from 'react-router';
import type { Teacher } from '@prep-period/shared';
import { ApiError, errorMessage } from './api/client';
import { getCurrentTeacher } from './api/auth';
import { AuthForm } from './components/auth/AuthForm';
import { HealthStatus } from './components/app/HealthStatus';
import { SignedInApp } from './components/app/SignedInApp';
import { NOT_FOUND_ROUTE_ID } from './notFoundRoute';

// who is signed in, as far as the server has answered
type Auth =
  | { kind: 'checkingSession' }
  | { kind: 'signedOut' }
  | { kind: 'signedIn'; teacher: Teacher }
  // the session check failed for a reason other than no one being signed in
  | { kind: 'sessionCheckFailed'; error: string };

/**
 * The root layout. Signed out, it shows the sign-in form and keeps the path,
 * or resets it to `/` when no page has it. Signed in, it shows the page the
 * path names.
 */
export default function App() {
  const [auth, setAuth] = useState<Auth>({ kind: 'checkingSession' });
  const pathIsUnknown = useMatches().some(
    (match) => match.id === NOT_FOUND_ROUTE_ID,
  );

  useEffect(() => {
    getCurrentTeacher()
      .then((teacher) => setAuth({ kind: 'signedIn', teacher }))
      .catch((err: unknown) =>
        setAuth(
          err instanceof ApiError && err.status === 401
            ? { kind: 'signedOut' }
            : { kind: 'sessionCheckFailed', error: errorMessage(err) },
        ),
      );
  }, []);

  return (
    <main>
      <header className="screen-only">
        <h1>Prep Period</h1>
        <HealthStatus />
      </header>
      {auth.kind === 'checkingSession' && <p>Checking sign-in...</p>}
      {auth.kind === 'sessionCheckFailed' && <p role="alert">{auth.error}</p>}
      {auth.kind === 'signedOut' &&
        (pathIsUnknown ? (
          <Navigate to="/" replace />
        ) : (
          <AuthForm
            onSignedIn={(teacher) => setAuth({ kind: 'signedIn', teacher })}
          />
        ))}
      {auth.kind === 'signedIn' && (
        <SignedInApp
          teacher={auth.teacher}
          onSignedOut={() => setAuth({ kind: 'signedOut' })}
        />
      )}
    </main>
  );
}
