export interface IntroBeat {
  id: string;
  duration: number;
  title: string;
  caption: string;
}

export const INTRO_BEATS: IntroBeat[] = [
  {
    id: "opening",
    duration: 4.2,
    title: "PROJECT REVOLVER",
    caption: "The last dry night before the yards went quiet.",
  },
  {
    id: "attack",
    duration: 4.4,
    title: "REVOLVER ATTACK",
    caption: "A walking gun-frame drops from the smoke and opens fire.",
  },
  {
    id: "shot",
    duration: 4.2,
    title: "SHOT DOWN",
    caption: "You take the round. The basin goes dark.",
  },
  {
    id: "presumed",
    duration: 3.4,
    title: "PRESUMED DEAD",
    caption: "Salvage crews mark the body and move on.",
  },
  {
    id: "table",
    duration: 2.8,
    title: "OPERATING TABLE",
    caption: "Something in the chassis refuses to stay dead.",
  },
];

export function introDuration(): number {
  return INTRO_BEATS.reduce((sum, beat) => sum + beat.duration, 0);
}

export function beatAt(elapsed: number): { index: number; beat: IntroBeat; local: number } {
  let t = elapsed;
  for (let i = 0; i < INTRO_BEATS.length; i += 1) {
    const beat = INTRO_BEATS[i]!;
    if (t <= beat.duration) return { index: i, beat, local: t };
    t -= beat.duration;
  }
  const last = INTRO_BEATS[INTRO_BEATS.length - 1]!;
  return { index: INTRO_BEATS.length - 1, beat: last, local: last.duration };
}
