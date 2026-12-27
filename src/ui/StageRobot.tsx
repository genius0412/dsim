import { useEffect, useRef, useState } from 'react';
import type { GameSettings } from '../types';
import { moduleFor } from '../games';
import { ChainRobotPreview } from '../games/chain/RobotPreview';
import { FootprintSvg } from './FootprintSvg';
import { stageOrbit, useStageMode } from './MenuStage';
import { RobotPreview } from './RobotPreview';

/**
 * THE ROBOT'S SPACE over the menu stage, on Play and on a phone's Home: the drag surface that turns the
 * 3D robot, or the robot itself where the stage is 2D. The camera frames the robot in this element's box
 * (`insetsFor`, MenuStage.tsx), so its class is what places the robot.
 */
export function StageRobot({ settings, className }: { settings: GameSettings; className: string }) {
  const stageMode = useStageMode();
  const spec = settings.spec;
  const GamePreview = moduleFor(settings.game).Preview;
  // THE 2D ROBOT FITS THE FREE AREA: a fixed 260 ran under the picker at 720 and was lost at 1080
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(240);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setFit(Math.max(96, Math.min(400, Math.floor(Math.min(width, height) - 32))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // where the drag last was: `movementX` is not reliable for a finger, so the change is measured
  const at = useRef({ x: 0, y: 0 });
  return (
    <div
      ref={ref}
      className={className}
      onPointerDown={(e) => {
        // the first finger only: a second one would drag against its position
        if (stageMode !== '3d' || !e.isPrimary) return;
        at.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        stageOrbit.drag(e.clientX - at.current.x, e.clientY - at.current.y);
        at.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => stageOrbit.release()}
      onPointerCancel={() => stageOrbit.release()}
    >
      {stageMode === '2d' && (
        <div className="ds-setup-robot2d">
          {/* an import's footprint, else the game's own 2D schematic */}
          {spec.imported ? (
            <FootprintSvg imported={spec.imported} drivetrain={spec.drivetrain} size={fit} />
          ) : GamePreview ? (
            <GamePreview spec={spec} size={fit} alliance={settings.alliance} caption={false} />
          ) : settings.game === 'decode' ? (
            <RobotPreview spec={spec} size={fit} caption={false} />
          ) : (
            <ChainRobotPreview spec={spec} size={fit} caption={false} />
          )}
        </div>
      )}
    </div>
  );
}
