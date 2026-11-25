import { useEffect, useRef, useState } from 'react';
import { heroHeadlines } from './data/heroHeadlines.js';

const ROTATION_MS = 6500;

export default function RotatingHeroHeadline({ pickerLabel, optionLabel }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const rootRef = useRef(null);
  const headline = heroHeadlines[activeIndex];

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(mediaQuery.matches);
    updatePreference();
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', updatePreference);
    else mediaQuery.addListener(updatePreference);
    return () => {
      if (mediaQuery.removeEventListener) mediaQuery.removeEventListener('change', updatePreference);
      else mediaQuery.removeListener(updatePreference);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion || hovered || focused) return undefined;
    const intervalId = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % heroHeadlines.length);
    }, ROTATION_MS);
    return () => window.clearInterval(intervalId);
  }, [reducedMotion, hovered, focused, activeIndex]);

  const handleBlur = (event) => {
    if (!rootRef.current?.contains(event.relatedTarget)) setFocused(false);
  };
  const splitIndex = headline.text.indexOf(headline.accent);
  const beforeAccent = headline.text.slice(0, splitIndex);
  const afterAccent = headline.text.slice(splitIndex + headline.accent.length);

  return <div
    ref={rootRef}
    className="hero-headline-rotator"
    onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)}
    onBlur={handleBlur}
  >
    <h1 className="hero-headline-title" aria-live="off" aria-atomic="true">
      <span className="hero-headline-copy" key={headline.text}>
        {beforeAccent}<span className="hero-headline-highlight">{headline.accent}</span>{afterAccent}
      </span>
    </h1>
    <div className="hero-headline-picker" role="group" aria-label={pickerLabel}>
      {heroHeadlines.map((item, index) => <button
        className={`hero-headline-dot${index === activeIndex ? ' is-active' : ''}`}
        type="button"
        key={item.text}
        aria-label={`${optionLabel} ${index + 1} of ${heroHeadlines.length}: ${item.text}`}
        aria-pressed={index === activeIndex}
        onClick={() => setActiveIndex(index)}
      ><span className="sr-only">{`${optionLabel} ${index + 1}`}</span></button>)}
    </div>
  </div>;
}
