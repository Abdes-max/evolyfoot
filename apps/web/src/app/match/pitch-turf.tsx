import { diagramTurf, pitchColors, pitchPaths, pitchView } from "@evolyfoot/domain";

// Pelouse des compositions : damier clair, lignes blanches et buts (tracés communs au web et à l'appli).
export function PitchTurf() {
  return (
    <>
      <rect fill={pitchColors.surround} height={pitchView.height} rx="14" width={pitchView.width} />
      <path d={pitchPaths.turf} fill={pitchColors.dark} />
      <path d={pitchPaths.tiles} fill={pitchColors.light} />
      <path d={pitchPaths.goals} fill="#ffffff" fillOpacity="0.22" stroke={pitchColors.line} strokeLinejoin="round" strokeWidth="2.2" />
      <path d={pitchPaths.lines} fill="none" stroke={pitchColors.line} strokeLinejoin="round" strokeOpacity="0.9" strokeWidth="1.8" />
      <path d={pitchPaths.spots} fill={pitchColors.line} />
    </>
  );
}

// Même pelouse, vue de dessus, sous les schémas d'exercices.
export function DiagramTurf({ diagram }: { diagram: { width: number; height: number } }) {
  const { frame, tiles } = diagramTurf(diagram);
  return (
    <>
      <rect {...frame} fill={pitchColors.dark} />
      <path d={tiles} fill={pitchColors.light} />
      <rect {...frame} fill="none" stroke={pitchColors.line} strokeWidth="2" />
    </>
  );
}
