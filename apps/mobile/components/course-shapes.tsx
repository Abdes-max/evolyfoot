import { courseColors, courseShapes, type TacticalDiagram, type TokenPose } from "@evolyfoot/domain";
import { Circle, Line, Path } from "react-native-svg";

// Matériel d'un parcours de motricité ou de coordination (échelle, cerceaux, haies), sous les joueurs -- comme le web
// (apps/web/src/app/course-shapes.tsx).
export function CourseShapes({ diagram }: { diagram: TacticalDiagram }) {
  return (
    <>
      {courseShapes(diagram.course).map((shape, index) =>
        shape.kind === "ring" ? (
          <Circle cx={shape.x} cy={shape.y} fill="none" key={index} r={shape.r} stroke={courseColors.ring} strokeWidth={2.4} />
        ) : (
          <Line
            key={index}
            stroke={courseColors[shape.tone]}
            strokeLinecap={shape.tone === "hurdle" ? "round" : "butt"}
            strokeWidth={shape.tone === "hurdle" ? 5 : 2.4}
            x1={shape.x1}
            x2={shape.x2}
            y1={shape.y1}
            y2={shape.y2}
          />
        ),
      )}
    </>
  );
}

// Pointe tournée du côté où regarde le joueur : distingue la course avant, arrière et latérale.
export function LookMark({ pose }: { pose: TokenPose }) {
  return pose.look === null ? null : <Path d="M12 -6 L20 0 L12 6 Z" fill="#ffffff" transform={`rotate(${pose.look})`} />;
}
