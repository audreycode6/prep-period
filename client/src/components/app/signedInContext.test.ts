import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useSignedInContext } from './signedInContext';

describe('useSignedInContext', () => {
  it('throws when not wrapped in a signed-in page', () => {
    // React logs the thrown error; the throw itself is what's checked
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // with no wrapper, renderHook renders the hook on its own
    expect(() => renderHook(() => useSignedInContext())).toThrow(
      'only for components inside a signed-in page',
    );
  });
});
