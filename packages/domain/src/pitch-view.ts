import { pitchSize, type PitchPoint } from "./match";

// Terrain des compositions, dessiné de la même façon sur le web et dans l'appli : pelouse claire en damier, lignes
// blanches et légère perspective (l'attaque, en haut, est un peu plus loin). Les joueurs restent enregistrés dans le
// repère à plat de `pitchSize` ; seul l'affichage passe par `projectPitch`.
export const pitchView = { width: 340, height: 484 } as const;
export const pitchColors = { surround: "#2c7037", light: "#3c9549", dark: "#33833f", line: "#ffffff" } as const;

const nearWidth = 316;
const top = 26;
const depth = 426;
// 0 : vu de dessus ; plus grand : le fond du terrain se resserre davantage.
const tilt = 0.24;

export function projectPitch({ x, y }: PitchPoint): PitchPoint {
  const away = 1 - y / pitchSize.height;
  const scale = 1 / (1 + tilt * away);
  return {
    x: pitchView.width / 2 + (x / pitchSize.width - 0.5) * nearWidth * scale,
    y: top + (1 - away * (1 + tilt) * scale) * depth,
  };
}

// Inverse de `projectPitch` : l'endroit du terrain sous le doigt.
export function unprojectPitch(point: PitchPoint): PitchPoint {
  const rise = 1 - (point.y - top) / depth;
  const away = rise / (1 + tilt - tilt * rise);
  return {
    x: (((point.x - pitchView.width / 2) * (1 + tilt * away)) / nearWidth + 0.5) * pitchSize.width,
    y: (1 - away) * pitchSize.height,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

function path(points: ReadonlyArray<readonly [number, number]>, closed = true): string {
  const projected = points.map(([x, y]) => projectPitch({ x, y })).map((point) => `${round(point.x)} ${round(point.y)}`);
  return `M${projected.join("L")}${closed ? "Z" : ""}`;
}

const box = (x: number, y: number, width: number, height: number) =>
  path([
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ]);

function arc(cx: number, cy: number, radius: number, from = 0, to = 360): ReadonlyArray<readonly [number, number]> {
  return Array.from({ length: 33 }, (_, index) => {
    const angle = ((from + ((to - from) * index) / 32) * Math.PI) / 180;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;
  });
}

const { width, height } = pitchSize;
const columns = 8;
const rows = 12;

function goal(y: number, back: number): string {
  const [left, right] = [projectPitch({ x: 120, y }), projectPitch({ x: 180, y })];
  return `M${round(left.x)} ${round(left.y)}L${round(left.x + 3)} ${round(left.y + back)}L${round(right.x - 3)} ${round(right.y + back)}L${round(right.x)} ${round(right.y)}`;
}

// Tracés SVG prêts à dessiner, dans le repère `pitchView`.
export const pitchPaths = {
  // Pelouse entière, puis les cases claires du damier par-dessus.
  turf: box(0, 0, width, height),
  tiles: Array.from({ length: columns * rows }, (_, index) => [index % columns, Math.floor(index / columns)] as const)
    .filter(([column, row]) => (column + row) % 2 === 0)
    .map(([column, row]) => box((column * width) / columns, (row * height) / rows, width / columns, height / rows))
    .join(""),
  lines: [
    box(0, 0, width, height),
    path(
      [
        [0, height / 2],
        [width, height / 2],
      ],
      false,
    ),
    path(arc(width / 2, height / 2, 42)),
    box(70, 0, 160, 70),
    box(110, 0, 80, 28),
    box(70, height - 70, 160, 70),
    box(110, height - 28, 80, 28),
    path(arc(width / 2, 50, 30, 42, 138), false),
    path(arc(width / 2, height - 50, 30, 222, 318), false),
  ].join(""),
  spots: [path(arc(width / 2, height / 2, 2.4)), path(arc(width / 2, 50, 2.2)), path(arc(width / 2, height - 50, 2.2))].join(""),
  goals: goal(0, -13) + goal(height, 13),
} as const;

// Schémas d'exercices : même pelouse, vue de dessus pour que les distances du schéma restent justes.
export const diagramColors = {
  zone: "#ffffff",
  mark: "#ffffff",
  arrow: "#ffffff",
  press: "#ffd2c8",
  outline: "#ffffff",
  goalkeeperOutline: "#152a22",
  highlight: "#d9ff5c",
} as const;

// Cadre de pelouse d'un schéma et cases claires de son damier.
export function diagramTurf(size: { readonly width: number; readonly height: number }) {
  const frame = { x: 4, y: 4, width: size.width - 8, height: size.height - 8, rx: 3 };
  const across = Math.max(1, Math.round(frame.width / 36));
  const down = Math.max(1, Math.round(frame.height / 36));
  const [tileWidth, tileHeight] = [frame.width / across, frame.height / down];
  const tiles = Array.from({ length: across * down }, (_, index) => [index % across, Math.floor(index / across)] as const)
    .filter(([column, row]) => (column + row) % 2 === 0)
    .map(
      ([column, row]) =>
        `M${round(frame.x + column * tileWidth)} ${round(frame.y + row * tileHeight)}h${round(tileWidth)}v${round(tileHeight)}h${-round(tileWidth)}Z`,
    )
    .join("");
  return { frame, tiles };
}
