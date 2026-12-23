import { useEffect, useState } from 'react';

/**
 * Reveals `text` a few characters at a time, like SINA speaking it. With
 * `animate` false (reduce motion, tests) the whole line shows at once.
 * Returns the visible part and whether it is still "talking".
 */
export function useTypewriter(text: string, animate: boolean, charsPerTick = 2, tickMs = 28): { shown: string; talking: boolean } {
  const [progress, setProgress] = useState<{ text: string; count: number }>({ text: '', count: 0 });

  useEffect(() => {
    if (!animate) return undefined;
    let n = 0;
    const timer = setInterval(() => {
      n = Math.min(text.length, n + charsPerTick);
      setProgress({ text, count: n });
      if (n >= text.length) clearInterval(timer);
    }, tickMs);
    return () => clearInterval(timer);
  }, [text, animate, charsPerTick, tickMs]);

  // a new line starts from nothing; without animation it is all there at once
  const count = !animate ? text.length : progress.text === text ? progress.count : 0;
  if (count >= text.length) return { shown: text, talking: false };
  return { shown: text.slice(0, count), talking: true };
}
