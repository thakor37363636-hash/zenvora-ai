import {
  useEffect,
  useRef,
  type MouseEventHandler,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

export type GlassTone = 'emerald' | 'bluepurple' | 'prism';

interface GlassCard3DProps {
  as?: 'div' | 'button' | 'article' | 'section';
  tone?: GlassTone;
  glowHex?: string;
  interactive?: boolean;
  active?: boolean;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  onClick?: MouseEventHandler<HTMLElement>;
  className?: string;
  ariaLabel?: string;
  dataAgentId?: string;
  children: ReactNode;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return [16, 185, 129];
}

/**
 * High-FPS 3D Glass Card with smooth Android touch-responsive tilt & mouse parallax.
 * Updates CSS custom properties directly inside requestAnimationFrame so pointer/touch
 * motion never triggers React state re-renders.
 */
export function GlassCard3D({
  as = 'div',
  tone = 'emerald',
  glowHex,
  interactive = true,
  active = false,
  type = 'button',
  disabled = false,
  onClick,
  className = '',
  ariaLabel,
  dataAgentId,
  children,
}: GlassCard3DProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingTiltRef = useRef<{
    rx: number;
    ry: number;
    gx: number;
    gy: number;
  }>({ rx: 0, ry: 0, gx: 50, gy: 18 });

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const defaultHex =
      tone === 'bluepurple' ? '#6366F1' : tone === 'prism' ? '#10B981' : '#10B981';
    const [r, g, b] = hexToRgb(glowHex || defaultHex);
    el.style.setProperty('--card-glow', `rgba(${r}, ${g}, ${b}, ${active ? 0.5 : 0.34})`);
    el.style.setProperty('--card-border-glow', `rgba(${r}, ${g}, ${b}, ${active ? 0.65 : 0.32})`);
  }, [glowHex, tone, active]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const reducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scheduleApply = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = cardRef.current;
      if (!el) return;
      const { rx, ry, gx, gy } = pendingTiltRef.current;
      el.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--glow-x', `${gx.toFixed(1)}%`);
      el.style.setProperty('--glow-y', `${gy.toFixed(1)}%`);
    });
  };

  const updateTiltFromPointer = (ev: ReactPointerEvent<HTMLElement>, strength: number) => {
    if (!interactive || disabled || reducedMotion()) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((ev.clientY - rect.top) / rect.height) * 2 - 1));
    const maxDeg = ev.pointerType === 'touch' ? 4.5 : 5.5;

    pendingTiltRef.current = {
      rx: -ny * maxDeg * strength,
      ry: nx * maxDeg * strength,
      gx: ((nx + 1) * 50),
      gy: ((ny + 1) * 50),
    };
    scheduleApply();
  };

  const resetTilt = () => {
    const el = cardRef.current;
    if (el) {
      el.removeAttribute('data-pressed');
    }
    pendingTiltRef.current = { rx: 0, ry: 0, gx: 50, gy: 18 };
    scheduleApply();
  };

  const handlePointerDown = (ev: ReactPointerEvent<HTMLElement>) => {
    if (!interactive || disabled) return;
    const el = cardRef.current;
    if (el) {
      el.setAttribute('data-pressed', 'true');
    }
    updateTiltFromPointer(ev, ev.pointerType === 'touch' ? 1.0 : 1.1);
  };

  const handlePointerMove = (ev: ReactPointerEvent<HTMLElement>) => {
    if (!interactive || disabled) return;
    if (ev.pointerType === 'touch' && cardRef.current?.getAttribute('data-pressed') !== 'true') {
      return;
    }
    updateTiltFromPointer(ev, ev.pointerType === 'touch' ? 0.95 : 0.9);
  };

  const toneClass =
    tone === 'bluepurple'
      ? 'zenvora-glass-bluepurple'
      : tone === 'prism'
      ? 'zenvora-glass-prism'
      : 'zenvora-glass-emerald';

  const composedClass = `zenvora-glass-3d ${toneClass} ${interactive ? 'select-none' : ''} ${className}`;

  if (as === 'button') {
    return (
      <button
        ref={(node) => {
          cardRef.current = node;
        }}
        type={type}
        disabled={disabled}
        onClick={onClick}
        aria-label={ariaLabel}
        data-agent-card={dataAgentId}
        data-interactive={interactive && !disabled ? 'true' : 'false'}
        data-active={active ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetTilt}
        onPointerLeave={resetTilt}
        onPointerCancel={resetTilt}
        className={composedClass}
      >
        {children}
      </button>
    );
  }

  if (as === 'article') {
    return (
      <article
        ref={(node) => {
          cardRef.current = node;
        }}
        onClick={onClick}
        aria-label={ariaLabel}
        data-interactive={interactive ? 'true' : 'false'}
        data-active={active ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetTilt}
        onPointerLeave={resetTilt}
        onPointerCancel={resetTilt}
        className={composedClass}
      >
        {children}
      </article>
    );
  }

  if (as === 'section') {
    return (
      <section
        ref={(node) => {
          cardRef.current = node;
        }}
        aria-label={ariaLabel}
        data-interactive={interactive ? 'true' : 'false'}
        data-active={active ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={resetTilt}
        onPointerLeave={resetTilt}
        onPointerCancel={resetTilt}
        className={composedClass}
      >
        {children}
      </section>
    );
  }

  return (
    <div
      ref={(node) => {
        cardRef.current = node;
      }}
      onClick={onClick}
      aria-label={ariaLabel}
      data-interactive={interactive ? 'true' : 'false'}
      data-active={active ? 'true' : 'false'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={resetTilt}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      className={composedClass}
    >
      {children}
    </div>
  );
}
