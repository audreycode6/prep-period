import { useOutletContext, type NavigateOptions, type To } from 'react-router';
import type { OnUnsavedChange } from '../../hooks/unsavedChanges';

export type SignedInContext = {
  // reports whether the page has unsaved changes, so leaving asks first
  onUnsavedChange: OnUnsavedChange;
  duplicateAndEdit: (planId: string) => Promise<void>;
  // goes to `to` without asking about unsaved changes, for a page that has
  // already asked, or has just saved or deleted what was unsaved
  leaveWithoutAsking: (to: To, options?: NavigateOptions) => void;
};

/**
 * The context of a page shown to a signed-in teacher, for any component
 * inside that page. Throws anywhere else.
 */
export function useSignedInContext() {
  const context = useOutletContext<SignedInContext | null>();
  if (context === null) {
    throw new Error(
      'useSignedInContext is only for components inside a signed-in page',
    );
  }
  return context;
}
