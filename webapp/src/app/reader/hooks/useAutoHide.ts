import { useState, useEffect, useCallback, useRef } from 'react';

const PROXIMITY_THRESHOLD = 60; // pixels from edge
const HIDE_DELAY = 800; // ms after mouse leaves before hiding

/**
 * Hook that manages auto-hide visibility for top/bottom toolbars.
 * Bars appear when mouse is near screen edges, hide after delay when mouse leaves.
 */
export function useAutoHide() {
  const [topVisible, setTopVisible] = useState(false);
  const [bottomVisible, setBottomVisible] = useState(false);
  const hideTopTimer = useRef<NodeJS.Timeout | null>(null);
  const hideBottomTimer = useRef<NodeJS.Timeout | null>(null);
  const mouseOverTop = useRef(false);
  const mouseOverBottom = useRef(false);

  const clearTimers = useCallback(() => {
    if (hideTopTimer.current) clearTimeout(hideTopTimer.current);
    if (hideBottomTimer.current) clearTimeout(hideBottomTimer.current);
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    const { clientY } = e;
    const windowHeight = window.innerHeight;

    // Top proximity zone
    if (clientY <= PROXIMITY_THRESHOLD) {
      if (hideTopTimer.current) clearTimeout(hideTopTimer.current);
      setTopVisible(true);
    } else if (!mouseOverTop.current) {
      if (hideTopTimer.current) clearTimeout(hideTopTimer.current);
      hideTopTimer.current = setTimeout(() => setTopVisible(false), HIDE_DELAY);
    }

    // Bottom proximity zone
    if (clientY >= windowHeight - PROXIMITY_THRESHOLD) {
      if (hideBottomTimer.current) clearTimeout(hideBottomTimer.current);
      setBottomVisible(true);
    } else if (!mouseOverBottom.current) {
      if (hideBottomTimer.current) clearTimeout(hideBottomTimer.current);
      hideBottomTimer.current = setTimeout(() => setBottomVisible(false), HIDE_DELAY);
    }
  }, []);

  const handleTopMouseEnter = useCallback(() => {
    mouseOverTop.current = true;
    if (hideTopTimer.current) clearTimeout(hideTopTimer.current);
    setTopVisible(true);
  }, []);

  const handleTopMouseLeave = useCallback(() => {
    mouseOverTop.current = false;
    hideTopTimer.current = setTimeout(() => setTopVisible(false), HIDE_DELAY);
  }, []);

  const handleBottomMouseEnter = useCallback(() => {
    mouseOverBottom.current = true;
    if (hideBottomTimer.current) clearTimeout(hideBottomTimer.current);
    setBottomVisible(true);
  }, []);

  const handleBottomMouseLeave = useCallback(() => {
    mouseOverBottom.current = false;
    hideBottomTimer.current = setTimeout(() => setBottomVisible(false), HIDE_DELAY);
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      clearTimers();
    };
  }, [handleMouseMove, clearTimers]);

  return {
    topVisible,
    bottomVisible,
    topBarProps: {
      onMouseEnter: handleTopMouseEnter,
      onMouseLeave: handleTopMouseLeave,
    },
    bottomBarProps: {
      onMouseEnter: handleBottomMouseEnter,
      onMouseLeave: handleBottomMouseLeave,
    },
  };
}
