import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useTheme } from './useTheme';

describe('useTheme', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('defaults to light when no preference is stored', () => {
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('persists toggles and restores stored preference', () => {
    const first = renderHook(() => useTheme());
    act(() => first.result.current.toggleTheme());
    expect(first.result.current.theme).toBe('dark');
    expect(window.localStorage.getItem('keel-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    first.unmount();
    const second = renderHook(() => useTheme());
    expect(second.result.current.theme).toBe('dark');
  });
});
