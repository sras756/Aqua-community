import React, { useEffect, useState } from 'react';

/**
 * Coordinates React mount/unmount lifecycle with Tailwind CSS entrance & exit transitions.
 * Keeps elements mounted long enough for exit transitions to complete smoothly.
 */
export function useAnimatedPresence(open: boolean, durationMs = 200) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (open) {
      setMounted(true);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setVisible(true);
        });
      });
    } else {
      setVisible(false);
      timer = setTimeout(() => {
        setMounted(false);
      }, durationMs);
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (timer) clearTimeout(timer);
    };
  }, [open, durationMs]);

  return { mounted, visible };
}

interface AnimatedDisclosureProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
  durationMs?: number;
}

/**
 * Smoothly animates collapsible/dropdown sub-panels on both enter and exit using Tailwind CSS.
 */
export function AnimatedDisclosure({
  open,
  children,
  className = '',
  durationMs = 200,
}: AnimatedDisclosureProps) {
  const { mounted, visible } = useAnimatedPresence(open, durationMs);

  if (!mounted) return null;

  return (
    <div
      className={`origin-top transition-all duration-200 ease-out ${
        visible
          ? 'translate-y-0 scale-100 opacity-100'
          : '-translate-y-1.5 scale-[0.98] opacity-0 pointer-events-none'
      } ${className}`}
    >
      {children}
    </div>
  );
}
