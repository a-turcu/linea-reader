// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDemoSteps } from '../components/useDemoSteps';

describe('useDemoSteps', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts in idle state', () => {
    const { result } = renderHook(() => useDemoSteps());
    expect(result.current.step).toBe('idle');
  });

  it('transitions to alignment on first hover', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    expect(result.current.step).toBe('alignment');
  });

  it('transitions to knowledge after 3 distinct hovers', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    expect(result.current.step).toBe('knowledge');
    expect(result.current.hoveredWordIndices).toEqual(new Set([0, 1, 2]));
  });

  it('does not count duplicate hovers', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    expect(result.current.step).toBe('alignment');
    act(() => result.current.recordHover(2));
    expect(result.current.step).toBe('knowledge');
  });

  it('transitions to scaffolding after 3s timer in knowledge state', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    expect(result.current.step).toBe('knowledge');
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.step).toBe('scaffolding');
  });

  it('does not auto-advance before 3s', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.step).toBe('knowledge');
  });

  it('resets to idle on reset()', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    act(() => result.current.reset());
    expect(result.current.step).toBe('idle');
    expect(result.current.hoveredWordIndices).toEqual(new Set());
  });

  it('cleans up timer on reset during knowledge state', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    act(() => result.current.reset());
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.step).toBe('idle');
  });

  it('ignores hovers during scaffolding state', () => {
    const { result } = renderHook(() => useDemoSteps());
    act(() => result.current.recordHover(0));
    act(() => result.current.recordHover(1));
    act(() => result.current.recordHover(2));
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.step).toBe('scaffolding');
    act(() => result.current.recordHover(5));
    expect(result.current.step).toBe('scaffolding');
  });
});
