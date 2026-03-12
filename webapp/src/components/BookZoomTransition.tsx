'use client';

import { useEffect, useState, useRef } from 'react';

interface BookZoomTransitionProps {
  rect: DOMRect;
  coverUrl?: string;
  onComplete: () => void;
}

const ZOOM_DURATION = 400; // ms

export default function BookZoomTransition({ rect, coverUrl, onComplete }: BookZoomTransitionProps) {
  const [phase, setPhase] = useState<'start' | 'zooming'>('start');
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  useEffect(() => {
    // Trigger zoom on next frame so the browser paints the start position first
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPhase('zooming');
      });
    });

    const timer = setTimeout(() => {
      onCompleteRef.current();
    }, ZOOM_DURATION + 50); // small buffer for animation to finish

    return () => clearTimeout(timer);
  }, []); // stable — uses ref for onComplete

  const isZooming = phase === 'zooming';

  // Calculate transform from card position to full viewport
  // Start at full viewport size, use transform to scale/position to card rect
  const scaleX = rect.width / window.innerWidth;
  const scaleY = rect.height / window.innerHeight;
  // Translate to card center from viewport center
  const cardCenterX = rect.left + rect.width / 2;
  const cardCenterY = rect.top + rect.height / 2;
  const viewCenterX = window.innerWidth / 2;
  const viewCenterY = window.innerHeight / 2;
  const translateX = cardCenterX - viewCenterX;
  const translateY = cardCenterY - viewCenterY;

  return (
    <div className="fixed inset-0 z-50 pointer-events-none book-zoom-overlay">
      {/* Background overlay */}
      <div
        className="absolute inset-0 bg-base-100"
        style={{
          opacity: isZooming ? 1 : 0,
          transition: `opacity ${ZOOM_DURATION}ms ease-in-out`,
        }}
      />

      {/* Book cover — starts at card position via transform, animates to full viewport */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          willChange: 'transform, border-radius',
          borderRadius: isZooming ? 0 : 12,
          transform: isZooming
            ? 'none'
            : `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})`,
          transition: `transform ${ZOOM_DURATION}ms ease-in-out, border-radius ${ZOOM_DURATION}ms ease-in-out`,
          backgroundColor: 'var(--color-base-300)',
        }}
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-full h-full bg-base-300" />
        )}
      </div>
    </div>
  );
}
