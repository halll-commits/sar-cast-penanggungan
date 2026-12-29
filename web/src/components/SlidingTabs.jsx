import { useLayoutEffect, useRef } from 'react';

export default function SlidingTabs({
  items,
  activeId,
  onChange,
  accent = 'safe',
  className = '',
}) {
  const containerRef = useRef(null);
  const pillRef = useRef(null);
  const tabRefs = useRef({});
  const initializedRef = useRef(false);

  useLayoutEffect(() => {
    const syncPill = (instant = false) => {
      const pill = pillRef.current;
      const activeBtn = tabRefs.current[activeId];
      if (!pill || !activeBtn) return;

      if (instant) {
        pill.style.transition = 'none';
      }
      pill.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
      pill.style.width = `${activeBtn.offsetWidth}px`;
      if (instant) {
        pill.getBoundingClientRect();
        pill.style.transition = '';
      }
    };

    syncPill(!initializedRef.current);
    initializedRef.current = true;

    const handleResize = () => syncPill(true);
    window.addEventListener('resize', handleResize);

    let observer;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(() => syncPill(true));
      observer.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
    };
  }, [activeId, items]);

  return (
    <div
      ref={containerRef}
      data-accent={accent}
      className={`t-tabs grid grid-cols-3 w-full sm:inline-flex sm:w-auto ${className}`}
      role="tablist"
    >
      <span ref={pillRef} className="t-tabs-pill" aria-hidden="true" />
      {items.map((item) => {
        const Icon = item.icon;
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            className="t-tab w-full sm:w-auto"
            onClick={() => onChange(item.id)}
          >
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0 opacity-85" />}
            <span className="sm:hidden">{item.shortLabel || item.label}</span>
            <span className="hidden sm:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
