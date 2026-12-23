export interface IntroBeat {
  id: string;
  duration: number;
  title: string;
  caption: string;
}

export const INTRO_BEATS: IntroBeat[] = [
  {
    id: "hydro",
    duration: 4.2,
    title: "CHAMBER-6",
    caption: 'Basin Sector 4: "Revolver Hydro-Grid reports 99.8% purity."',
  },
  {
    id: "turn",
    duration: 4.0,
    title: "THE TURN",
    caption: "The Hydro-Grid goes quiet. Sector 4 starts to rot.",
  },
  {
    id: "enforcer",
    duration: 4.0,
    title: "REVOLVER ENFORCER",
    caption: "A Revolver Enforcer puts you down in the yards.",
  },
  {
    id: "chamber",
    duration: 4.4,
    title: "SCRAP SWEEP",
    caption: "Blood-readout's flat. Tag 'em Chamber-6. Leave 'em for the scrap sweep.",
  },
  {
    id: "clinic",
    duration: 3.0,
    title: "CLINIC 9",
    caption: "Dr. Iona Voss opens the graft compatibility terminal.",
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
