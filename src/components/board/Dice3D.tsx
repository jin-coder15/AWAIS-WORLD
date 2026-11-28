import React, { useEffect, useMemo, useRef, useState } from 'react';

interface SingleDie3DProps {
  value: number;
  rolling: boolean;
  spinOffset: number;
  sizePx?: number;
  delayMs?: number;
}

// Target CSS rotateX / rotateY to bring face N (1..6) directly to front (+Z)
const FACE_ROTATIONS: Record<number, { rx: number; ry: number }> = {
  1: { rx: 0, ry: 0 },
  2: { rx: 0, ry: -90 },
  3: { rx: -90, ry: 0 },
  4: { rx: 90, ry: 0 },
  5: { rx: 0, ry: 90 },
  6: { rx: 0, ry: 180 },
};

// Standard 3x3 pip grid coordinates (row 0..2, col 0..2)
const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[1, 1]],
  2: [
    [0, 2],
    [2, 0],
  ],
  3: [
    [0, 2],
    [1, 1],
    [2, 0],
  ],
  4: [
    [0, 0],
    [0, 2],
    [2, 0],
    [2, 2],
  ],
  5: [
    [0, 0],
    [0, 2],
    [1, 1],
    [2, 0],
    [2, 2],
  ],
  6: [
    [0, 0],
    [0, 2],
    [1, 0],
    [1, 2],
    [2, 0],
    [2, 2],
  ],
};

const DieFace: React.FC<{
  faceValue: number;
  transform: string;
  sizePx: number;
  shadeClass: string;
}> = ({ faceValue, transform, sizePx, shadeClass }) => {
  const pips = PIP_LAYOUTS[faceValue] || PIP_LAYOUTS[1];
  const pipSize = Math.max(9, Math.round(sizePx * 0.19));
  const pad = Math.round(sizePx * 0.17);

  return (
    <div
      style={{
        width: sizePx,
        height: sizePx,
        transform,
        backfaceVisibility: 'hidden',
      }}
      className={`absolute inset-0 rounded-[18%] border border-[#DCD5C6] shadow-[inset_0_2px_6px_rgba(255,255,255,0.95),inset_0_-4px_8px_rgba(148,136,115,0.22)] flex items-center justify-center ${shadeClass}`}
    >
      <div
        className="w-full h-full grid grid-cols-3 grid-rows-3 place-items-center"
        style={{ padding: pad }}
      >
        {Array.from({ length: 9 }).map((_, idx) => {
          const r = Math.floor(idx / 3);
          const c = idx % 3;
          const active = pips.some(([pr, pc]) => pr === r && pc === c);
          return (
            <span
              key={idx}
              style={{ width: pipSize, height: pipSize }}
              className={
                active
                  ? 'rounded-full bg-[#181C24] shadow-[inset_0_2px_3px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.65)]'
                  : 'opacity-0'
              }
            />
          );
        })}
      </div>
    </div>
  );
};

export const SingleDie3D: React.FC<SingleDie3DProps> = ({
  value,
  rolling,
  spinOffset,
  sizePx = 82,
  delayMs = 0,
}) => {
  const safeVal = Math.min(6, Math.max(1, Math.round(value || 1)));
  const half = sizePx / 2;

  const target = useMemo(() => {
    const base = FACE_ROTATIONS[safeVal] || FACE_ROTATIONS[1];
    // Add full 360-degree spin multiples whenever spinOffset increments so every roll tumbles naturally
    const extraX = spinOffset * 720;
    const extraY = spinOffset * 720;
    return {
      rx: base.rx + extraX + (rolling ? 290 : -14),
      ry: base.ry + extraY + (rolling ? 380 : 18),
      rz: rolling ? 140 : -4,
    };
  }, [safeVal, spinOffset, rolling]);

  return (
    <div
      className="relative flex flex-col items-center select-none"
      style={{ width: sizePx + 18, height: sizePx + 22 }}
    >
      <div
        className="relative flex items-center justify-center"
        style={{
          width: sizePx,
          height: sizePx,
          perspective: 900,
          transform: rolling ? 'translateY(-10px) scale(1.07)' : 'translateY(0px) scale(1)',
          transition: `transform 420ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms`,
        }}
      >
        <div
          style={{
            width: sizePx,
            height: sizePx,
            transformStyle: 'preserve-3d',
            transform: `rotateX(${target.rx}deg) rotateY(${target.ry}deg) rotateZ(${target.rz}deg)`,
            transition: rolling
              ? `transform 620ms cubic-bezier(0.25, 0.8, 0.35, 1) ${delayMs}ms`
              : `transform 780ms cubic-bezier(0.16, 1, 0.3, 1) ${delayMs}ms`,
          }}
          className="relative"
        >
          {/* Face 1: Front */}
          <DieFace
            faceValue={1}
            sizePx={sizePx}
            transform={`rotateY(0deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#FFFFFF] via-[#FAF8F3] to-[#ECE6D9]"
          />
          {/* Face 6: Back */}
          <DieFace
            faceValue={6}
            sizePx={sizePx}
            transform={`rotateY(180deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#FAF7F0] via-[#F2ECE0] to-[#E2DACB]"
          />
          {/* Face 2: Right */}
          <DieFace
            faceValue={2}
            sizePx={sizePx}
            transform={`rotateY(90deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#F7F4EC] via-[#EEE8DA] to-[#DDD4C4]"
          />
          {/* Face 5: Left */}
          <DieFace
            faceValue={5}
            sizePx={sizePx}
            transform={`rotateY(-90deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#FFFFFF] via-[#F5F1E8] to-[#E5DDD0]"
          />
          {/* Face 3: Top */}
          <DieFace
            faceValue={3}
            sizePx={sizePx}
            transform={`rotateX(90deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#FFFFFF] via-[#FCFBF8] to-[#EFEAE0]"
          />
          {/* Face 4: Bottom */}
          <DieFace
            faceValue={4}
            sizePx={sizePx}
            transform={`rotateX(-90deg) translateZ(${half}px)`}
            shadeClass="bg-gradient-to-br from-[#EDE7DA] via-[#E5DEC9] to-[#D4CBB8]"
          />
        </div>
      </div>

      {/* Realistic Cast Felt Shadow */}
      <div
        style={{
          width: rolling ? sizePx * 0.72 : sizePx * 0.92,
          height: 12,
          marginTop: 8,
          transition: 'all 500ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`rounded-full bg-black/30 blur-[5px] ${rolling ? 'opacity-60' : 'opacity-90'}`}
      />
    </div>
  );
};

interface Dice3DPairProps {
  dice: [number, number] | null;
  rolling: boolean;
  rollCount: number;
  sizePx?: number;
}

export const Dice3DPair: React.FC<Dice3DPairProps> = ({
  dice,
  rolling,
  rollCount,
  sizePx = 82,
}) => {
  const prevRollRef = useRef(rollCount);
  const [spinCount, setSpinCount] = useState(0);

  useEffect(() => {
    if (rollCount !== prevRollRef.current) {
      prevRollRef.current = rollCount;
      setSpinCount((s) => s + 1);
    }
  }, [rollCount]);

  const d1 = dice ? dice[0] : 1;
  const d2 = dice ? dice[1] : 6;

  return (
    <div
      className="flex items-center justify-center gap-5 sm:gap-7 py-1"
      aria-label={dice ? `Dice showing ${d1} and ${d2}` : 'Dice ready to roll'}
    >
      <SingleDie3D value={d1} rolling={rolling} spinOffset={spinCount} sizePx={sizePx} delayMs={0} />
      <SingleDie3D value={d2} rolling={rolling} spinOffset={spinCount} sizePx={sizePx} delayMs={70} />
    </div>
  );
};
