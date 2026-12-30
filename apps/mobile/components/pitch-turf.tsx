import { diagramTurf, pitchColors, pitchPaths, pitchView } from "@evolyfoot/domain";
import { Path, Rect } from "react-native-svg";

// Pelouse des compositions : damier clair, lignes blanches et buts (tracés communs au web et à l'appli).
export function PitchTurf() {
  return (
    <>
      <Rect fill={pitchColors.surround} height={pitchView.height} width={pitchView.width} />
      <Path d={pitchPaths.turf} fill={pitchColors.dark} />
      <Path d={pitchPaths.tiles} fill={pitchColors.light} />
      <Path d={pitchPaths.goals} fill="#ffffff" fillOpacity={0.22} stroke={pitchColors.line} strokeLinejoin="round" strokeWidth={2.2} />
      <Path d={pitchPaths.lines} fill="none" stroke={pitchColors.line} strokeLinejoin="round" strokeOpacity={0.9} strokeWidth={1.8} />
      <Path d={pitchPaths.spots} fill={pitchColors.line} />
    </>
  );
}

// Même pelouse, vue de dessus, sous les schémas d'exercices.
export function DiagramTurf({ diagram }: { diagram: { width: number; height: number } }) {
  const { frame, tiles } = diagramTurf(diagram);
  return (
    <>
      <Rect {...frame} fill={pitchColors.dark} />
      <Path d={tiles} fill={pitchColors.light} />
      <Rect {...frame} fill="none" stroke={pitchColors.line} strokeWidth={2} />
    </>
  );
}
