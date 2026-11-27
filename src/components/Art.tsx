import { useEffect, useRef } from 'react';
import { drawTarget } from '@/art/sprites';
import { renderTargetBoard, type ShotLite } from '@/art/composite';
import type { Raster } from '@/art/pixel';
import { renderRangeWithShots } from '@/share/card';
import type { ShotResult } from '@core/types.ts';

function RasterCanvas({ make, className = '', label, deps }: { make: () => Raster; className?: string; label?: string; deps: unknown[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const r = make();
    c.width = r.w;
    c.height = r.h;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(r.canvas, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return <canvas ref={ref} className={`pixel ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

export function TargetIcon({ size = 32, R = 8, className = '' }: { size?: number; R?: number; className?: string }) {
  return (
    <span className={`inline-block ${className}`} style={{ width: size, height: size }}>
      <RasterCanvas make={() => drawTarget(R)} className="h-full w-full" deps={[R]} />
    </span>
  );
}

export function TargetBoard({ shots, date, version, className = '', label }: { shots: ShotLite[]; date: string; version: string; className?: string; label?: string }) {
  const key = shots.map((s) => `${s.index}${s.result}${s.error}`).join('|');
  return <RasterCanvas make={() => renderTargetBoard(shots, date, version)} className={className} label={label} deps={[key, date, version]} />;
}

/** ORBIA wordmark — the O is the target. */
export function Wordmark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const cfg = {
    sm: { text: 'text-2xl', icon: 24, R: 7, gap: 'gap-0.5', shadow: '2px' },
    md: { text: 'text-4xl', icon: 36, R: 10, gap: 'gap-1', shadow: '3px' },
    lg: { text: 'text-6xl sm:text-7xl', icon: 64, R: 16, gap: 'gap-1.5', shadow: '4px' },
    xl: { text: 'text-7xl sm:text-8xl md:text-9xl', icon: 92, R: 22, gap: 'gap-2', shadow: '5px' },
  }[size];
  const s = cfg.shadow;
  return (
    <span className={`inline-flex items-center ${cfg.gap} font-display font-bold leading-none tracking-tight`} aria-label="ORBIA">
      <TargetIcon size={cfg.icon} R={cfg.R} className="shrink-0" />
      <span
        aria-hidden="true"
        className={`${cfg.text} text-cream`}
        style={{
          textShadow: `${s} 0 0 #271f35, -${s} 0 0 #271f35, 0 ${s} 0 #271f35, 0 -${s} 0 #271f35, ${s} ${s} 0 #271f35, -${s} ${s} 0 #271f35, ${s} -${s} 0 #271f35, -${s} -${s} 0 #271f35, calc(${s} * 2) calc(${s} * 2) 0 #7f5ae0`,
        }}
      >
        RBIA
      </span>
    </span>
  );
}

/** The range scene with a finished day's arrows exactly where they landed. */
export function RangeBoard({ shots, date, version, className = '', label }: { shots: ShotResult[]; date: string; version: string; className?: string; label?: string }) {
  const key = shots.map((s) => `${s.index}${s.result}${s.error}`).join('|');
  return <RasterCanvas make={() => renderRangeWithShots({ shots, date, scoringVersion: version })} className={className} label={label} deps={[key, date, version]} />;
}
