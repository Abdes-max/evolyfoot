import { courseShapes, type TacticalDiagram, type TokenPose } from "@evolyfoot/domain";

// Matériel d'un parcours de motricité ou de coordination (échelle, cerceaux, haies), sous les joueurs.
export function CourseShapes({ diagram }: { diagram: TacticalDiagram }) {
  return courseShapes(diagram.course).map((shape, index) =>
    shape.kind === "ring" ? (
      <circle className="course-ring" cx={shape.x} cy={shape.y} key={index} r={shape.r} />
    ) : (
      <line className={`course-line ${shape.tone}`} key={index} x1={shape.x1} x2={shape.x2} y1={shape.y1} y2={shape.y2} />
    ),
  );
}

// Pointe tournée du côté où regarde le joueur : distingue la course avant, arrière et latérale.
export function LookMark({ pose }: { pose: TokenPose }) {
  return pose.look === null ? null : <path className="course-look" d="M12 -6 L20 0 L12 6 Z" transform={`rotate(${pose.look})`} />;
}
