// One picture on the stage of the image view, with what the analysis draws over it. The open one slides in from the
// side it is called from while the one before slides out. The thumbnail stands in until the picture is painted over it.
import { CSSProperties, MouseEvent, useEffect, useRef, useState } from "react";

import { log, since } from "./log";
import type { WebShot } from "./main";
import { sourceOf } from "./strip";

// The graphs stand at the bottom corners of the whole stage, at one size whatever the window's and as high as each other.
const DIAGRAM_WIDTH = 240;
const WAVE_WIDTH = Math.round((((DIAGRAM_WIDTH * 937) / 836) * 2130) / 1150); // their pictures are 836×937 and 2130×1150

export interface Drawn {
  heat?: ImageData;
  diagram?: ImageData;
  wave?: ImageData;
}

function Pixels({ image, style, className }: { image: ImageData; style?: CSSProperties; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current!;
    target.width = image.width;
    target.height = image.height;
    target.getContext("2d")!.putImageData(image, 0, 0);
  }, [image]);
  return <canvas ref={canvas} style={style} className={className} />;
}

const GAP = 2; // the picture stays this far from the edges of its room

export function Slide(props: {
  shot: WebShot;
  drawn: Drawn;
  move: string; // "in-next", "out-previous" and so on, or nothing when it does not move
  load: boolean; // the picture's own file may be read
  onArrived?(): void;
  onReady?(source: string): void; // the open picture is shown in full
  onClick?(event: MouseEvent<HTMLDivElement>): void;
}) {
  const { shot, drawn, move, load, onArrived, onReady, onClick } = props;
  const source = sourceOf(shot);
  const [ready, setReady] = useState(false);
  // Once begun, reading goes on.
  const [reading, setReading] = useState(load);
  if (load && !reading) setReading(true);
  // For the console: the open picture's file being asked for, and read.
  const asked = useRef(0);
  useEffect(() => {
    if (!reading || !onReady) return;
    asked.current = performance.now();
    log("picture asked for");
  }, [reading]);
  const decoded = (image: HTMLImageElement) => {
    const read = performance.now();
    const cached = (performance.getEntriesByName(image.src).slice(-1)[0] as PerformanceResourceTiming | undefined)?.transferSize === 0;
    if (onReady) log(`picture read in ${since(asked.current)} ms${cached ? " (browser cache)" : ""}`);
    image
      .decode()
      .catch(() => undefined)
      .then(() => {
        if (onReady) log(`picture decoded in ${since(read)} ms`);
        setReady(true);
      });
  };
  const open = !!onReady;
  useEffect(() => {
    if (ready) onReady?.(source);
  }, [ready, open]);
  return (
    <div className={`view__slide ${move && `view__slide--${move}`}`} onAnimationEnd={(event) => event.target === event.currentTarget && onArrived?.()}>
      <div className="view__frame" style={{ aspectRatio: `${shot.width} / ${shot.height}`, width: `min(100cqw - ${2 * GAP}px, (100cqh - ${2 * GAP}px) * ${shot.width / shot.height})` }} onClick={onClick}>
        {/* The thumbnail stays underneath: taken away, there is a frame in which the picture is not painted yet. */}
        <img className="view__image" src={`thumb/${shot.id}`} alt="" />
        {reading && (
          <img
            className={`view__image view__original ${ready ? "is-ready" : ""} ${drawn.heat ? "is-hidden" : ""}`}
            src={source}
            alt=""
            onLoad={(event) => decoded(event.currentTarget)}
          />
        )}
        {drawn.heat && <Pixels className="view__fill" image={drawn.heat} />}
      </div>
      {drawn.diagram && <Pixels className="view__graph view__graph--diagram" image={drawn.diagram} style={{ width: DIAGRAM_WIDTH }} />}
      {drawn.wave && <Pixels className="view__graph view__graph--wave" image={drawn.wave} style={{ width: WAVE_WIDTH }} />}
    </div>
  );
}
