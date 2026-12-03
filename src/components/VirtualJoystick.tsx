import { useRef, useState } from 'react';

export interface JoystickVector {
  x: number; // -1 (Off) to +1 (Leg)
  y: number; // -1 (Straight/Up) to +1 (Back)
}

interface VirtualJoystickProps {
  onChange: (vec: JoystickVector) => void;
}

export function VirtualJoystick({ onChange }: VirtualJoystickProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ dx: 0, dy: 0 });
  const [aimLabel, setAimLabel] = useState('AIM: STRAIGHT');

  const updateFromPointer = (clientX: number, clientY: number) => {
    const zone = zoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    const nx = dx / maxR;
    const ny = dy / maxR;
    setKnobOffset({ dx, dy });
    onChange({ x: nx, y: ny });

    if (Math.hypot(nx, ny) < 0.2) {
      setAimLabel('AIM: STRAIGHT');
    } else {
      const deg = (Math.atan2(nx, -ny) * 180) / Math.PI;
      if (deg < -110) setAimLabel('AIM: THIRD MAN');
      else if (deg < -35) setAimLabel('AIM: COVER / OFF');
      else if (deg <= 35) setAimLabel('AIM: STRAIGHT');
      else if (deg <= 110) setAimLabel('AIM: MID-WICKET');
      else setAimLabel('AIM: FINE LEG');
    }
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnobOffset({ dx: 0, dy: 0 });
    setAimLabel('AIM: STRAIGHT');
    onChange({ x: 0, y: 0 });
  };

  return (
    <div className="flex flex-col items-center pointer-events-auto">
      <div
        ref={zoneRef}
        onPointerDown={(e) => {
          e.preventDefault();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current === e.pointerId) reset();
        }}
        onPointerCancel={reset}
        className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/85 border-2 border-sky-400/70 shadow-[0_0_20px_rgba(56,189,248,0.22)] flex items-center justify-center touch-none cursor-pointer"
      >
        <span className="absolute top-1 text-[8px] font-bold text-sky-300/80">STRAIGHT</span>
        <span className="absolute bottom-1 text-[8px] font-bold text-sky-300/80">BACK</span>
        <span className="absolute left-1.5 text-[8px] font-bold text-amber-300/80">OFF</span>
        <span className="absolute right-1.5 text-[8px] font-bold text-emerald-300/80">LEG</span>
        <div
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 border-2 border-white shadow-lg pointer-events-none"
          style={{
            transform: `translate(${knobOffset.dx}px, ${knobOffset.dy}px)`,
          }}
        />
      </div>
      <span className="text-[9px] text-slate-200 font-semibold mt-1 bg-slate-950/90 border border-slate-700 px-2 py-0.5 rounded">
        {aimLabel}
      </span>
    </div>
  );
}
