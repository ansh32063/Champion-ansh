import { WagonShotRecord } from '../game/types';

interface WagonWheelSVGProps {
  shots: WagonShotRecord[];
}

export function WagonWheelSVG({ shots }: WagonWheelSVGProps) {
  const cx = 75;
  const cy = 75;
  const maxR = 64;

  return (
    <div className="flex flex-col items-center">
      <svg width="150" height="150" viewBox="0 0 150 150" className="rounded-full border border-emerald-500/40 bg-emerald-950/90">
        <circle cx={cx} cy={cy} r={maxR} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={maxR * 0.45} fill="none" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" strokeWidth="1" />
        <rect x={cx - 4} y={cy - 12} width="8" height="24" rx="1" fill="#c9ae7e" />
        {shots.map((s, idx) => {
          const rad = (s.angleDeg * Math.PI) / 180;
          const len = Math.max(10, Math.min(maxR, s.distanceRatio * maxR));
          const x2 = cx + Math.sin(rad) * len;
          const y2 = cy - Math.cos(rad) * len;
          const stroke = s.isSix ? '#fbbf24' : s.isFour ? '#38bdf8' : '#a7f3d0';
          return (
            <line
              key={idx}
              x1={cx}
              y1={cy}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth={s.isSix || s.isFour ? 2.2 : 1.3}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="flex items-center gap-3 text-[10px] text-slate-300 mt-1.5">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> 6s
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" /> 4s
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-200 inline-block" /> Runs
        </span>
      </div>
    </div>
  );
}
