import type { CSSProperties } from "react";

/**
 * Decorative "finish line" backdrop for the homepage hero.
 * Pure CSS (see `.marra-hero-*` in globals.css): faint track lanes, a crimson
 * finish line, a slow ambient glow and a race of five stick athletes (drawn
 * separately, the MARRA logo itself is untouched). Each has its own pace, so
 * places change on the way; only the winner celebrates, the rest catch their
 * breath with hands on knees. One of them is an "agent" in a dark suit,
 * shades and a red tie. Server-rendered, zero JS, transform/opacity animation
 * only, hidden from assistive tech; under `prefers-reduced-motion: reduce`
 * the athletes simply stand at the finish.
 */

type Runner = {
  /** how far behind the winner this runner crosses the line */
  delay: string;
  /** track position at 22% and 38% of the cycle (sets the pace, overtakes) */
  cp1: string;
  cp2: string;
  /** vertical offset from the lane, px */
  y: number;
  opacity: number;
  /** where the runner pulls up after the line, px */
  stop: number;
  tone: "accent" | "ink" | "agent";
  winner?: boolean;
};

// Two races take turns (every other 9 s). Race 1: the agent leads most of the
// way and MARRA red closes late to win. Race 2: red leads, the agent wins.
const RACE_RED: Runner[] = [
  { delay: "0s", cp1: "-78%", cp2: "-42%", y: 0, opacity: 0.95, stop: 14, tone: "accent", winner: true },
  { delay: "0.3s", cp1: "-62%", cp2: "-24%", y: 12, opacity: 1, stop: -26, tone: "agent" },
  { delay: "0.55s", cp1: "-66%", cp2: "-36%", y: -10, opacity: 0.7, stop: -56, tone: "ink" },
  { delay: "0.8s", cp1: "-58%", cp2: "-38%", y: 22, opacity: 0.5, stop: -86, tone: "ink" },
  { delay: "1.05s", cp1: "-80%", cp2: "-48%", y: 6, opacity: 0.4, stop: -116, tone: "ink" },
];

const RACE_AGENT: Runner[] = [
  { delay: "0s", cp1: "-80%", cp2: "-44%", y: 12, opacity: 1, stop: 14, tone: "agent", winner: true },
  { delay: "0.3s", cp1: "-60%", cp2: "-22%", y: 0, opacity: 0.95, stop: -26, tone: "accent" },
  { delay: "0.55s", cp1: "-58%", cp2: "-40%", y: 22, opacity: 0.5, stop: -56, tone: "ink" },
  { delay: "0.8s", cp1: "-70%", cp2: "-36%", y: -10, opacity: 0.7, stop: -86, tone: "ink" },
  { delay: "1.05s", cp1: "-76%", cp2: "-46%", y: 6, opacity: 0.4, stop: -116, tone: "ink" },
];

const RACES = [
  { id: "red", offset: "0s", runners: RACE_RED },
  { id: "agent", offset: "9s", runners: RACE_AGENT },
];

const RUN_TORSO = "27,14 17,27";
const WIN_TORSO = "20,15 20,29";
const RUN_A = ["26,16 32,21 36,15", "25,16 16,17 14,24", "17,27 27,28 26,37", "17,27 12,37 5,45"];
const RUN_B = ["26,16 30,23 36,23", "25,16 17,15 13,20", "17,27 26,31 32,38", "17,27 10,32 6,26"];
const WIN = ["20,17 13,12 11,3", "20,17 27,12 29,3", "20,29 15,38 13,46", "20,29 25,38 27,46"];
const LOSE_TORSO = "27,22 14,26";
const LOSE = ["26,23 27,30 25,34", "24,23 23,29 21,33", "14,26 23,35 22,46", "14,26 9,36 7,46"];
const TIE: Record<string, string> = {
  [RUN_TORSO]: "27.5,15.5 25.5,19.5",
  [WIN_TORSO]: "20,16.5 20,21",
  [LOSE_TORSO]: "25,24.5 22,25.5",
};

/** One pose; the agent gets a dark suit outlined in ink, shades and a tie. */
function Pose({
  torso,
  limbs,
  head,
  agent,
}: {
  torso: string;
  limbs: string[];
  head: { cx: number; cy: number };
  agent: boolean;
}) {
  return (
    <>
      {agent ? (
        <g strokeWidth={7}>
          <polyline points={torso} strokeWidth={9} />
          {limbs.map((l) => (
            <polyline key={l} points={l} />
          ))}
        </g>
      ) : null}
      <g className={agent ? "marra-suit" : undefined}>
        <polyline points={torso} strokeWidth={7} />
        {limbs.map((l) => (
          <polyline key={l} points={l} />
        ))}
      </g>
      <circle cx={head.cx} cy={head.cy} r="4.6" fill="currentColor" stroke="none" />
      {agent ? (
        <>
          <rect
            className="marra-shades"
            x={head.cx - 1}
            y={head.cy - 1.8}
            width="6.5"
            height="2.6"
            rx="1"
            stroke="none"
          />
          <polyline
            className="marra-tie"
            points={TIE[torso]}
            strokeWidth={1.8}
          />
        </>
      ) : null}
    </>
  );
}

export function HeroBackdrop() {
  return (
    <div className="marra-hero-backdrop" aria-hidden="true">
      <div className="marra-hero-glow" />
      <div className="marra-hero-lanes" />
      <div className="marra-hero-finish" />
      <div className="marra-hero-track">
        {RACES.map((race) => (
          <div key={race.id} className={`marra-hero-race marra-hero-race--${race.id}`}>
          {race.runners.map((r) => {
            const agent = r.tone === "agent";
            return (
              <div
                key={r.tone + r.delay}
                className={`marra-hero-runner marra-hero-runner--${r.tone}`}
                style={
                  {
                    "--runner-delay": r.delay,
                    "--race-offset": race.offset,
                    "--runner-y": `${r.y}px`,
                    "--runner-opacity": r.opacity,
                    "--cp1": r.cp1,
                    "--cp2": r.cp2,
                    "--runner-stop-lg": `${r.stop}px`,
                    "--runner-stop-sm": `${r.stop * 0.6}px`,
                  } as CSSProperties
                }
              >
                <svg
                  className="marra-hero-athlete"
                  viewBox="0 0 40 48"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Sprinter: forward lean, knee drive, bent arms pumping */}
                  <g className="marra-pose marra-pose--run">
                    <g className="marra-stride marra-stride--a">
                      <Pose torso={RUN_TORSO} limbs={RUN_A} head={{ cx: 30, cy: 8 }} agent={agent} />
                    </g>
                    <g className="marra-stride marra-stride--b">
                      <Pose torso={RUN_TORSO} limbs={RUN_B} head={{ cx: 30, cy: 8 }} agent={agent} />
                    </g>
                  </g>
                  {r.winner ? (
                    <g className="marra-pose marra-pose--win">
                      <Pose torso={WIN_TORSO} limbs={WIN} head={{ cx: 20, cy: 9 }} agent={agent} />
                    </g>
                  ) : (
                    <g className="marra-pose marra-pose--lose">
                      <Pose torso={LOSE_TORSO} limbs={LOSE} head={{ cx: 32, cy: 22 }} agent={agent} />
                    </g>
                  )}
                </svg>
              </div>
            );
          })}
          </div>
        ))}
      </div>
    </div>
  );
}
