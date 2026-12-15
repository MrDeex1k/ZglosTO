import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

import { mountStreetSign } from './street-sign';

/**
 * The empty-feed illustration: a blank street sign over a row of pavement slabs. Pointing at a
 * slab moves the traffic cone onto it. Decorative, so it is hidden from assistive technology; the
 * message next to it carries the meaning.
 */
export function StreetSignFigure({ className }: Readonly<{ className?: string }>) {
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const svg = svgRef.current;
    if (stage === null || svg === null) return;
    return mountStreetSign(stage, svg);
  }, []);

  return (
    <div
      ref={stageRef}
      data-hairline="street-sign"
      aria-hidden="true"
      className={cn('w-full max-w-sm', className)}
    >
      <svg ref={svgRef} viewBox="0 0 400 320" />
    </div>
  );
}
