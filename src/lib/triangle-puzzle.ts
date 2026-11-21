// Triangle-grid puzzle logic (no React in here).
//
// Grid model: row r, column c. A cell points up when (r + c) is even.
// Cell width = CELL, height = CELL * sqrt(3)/2.
// Neighbours of any cell: left (r, c-1), right (r, c+1),
// and one vertical neighbour (r+1 for up-triangles, r-1 for down-triangles).

export const CELL = 60;
export const H = Math.sqrt(3) / 2;

export type Cell = { r: number; c: number };
export type Poly = [number, number][];

// A piece is stored as offsets from its first ("ref") cell.
// refUp tells us the ref cell's orientation, so a piece can only be
// anchored on board cells with the same orientation.
export type Piece = { id: number; offsets: [number, number][]; refUp: boolean };
export type GamePiece = Piece & { placed: Cell | null };

export const key = (r: number, c: number) => `${r},${c}`;
export const isUp = (r: number, c: number) => (((r + c) % 2) + 2) % 2 === 0;

export function neighbors(r: number, c: number): Cell[] {
  return [
    { r: isUp(r, c) ? r + 1 : r - 1, c }, // shares edge 0 (v0 -> v1)
    { r, c: c + 1 }, // edge 1 (v1 -> v2)
    { r, c: c - 1 }, // edge 2 (v2 -> v0)
  ];
}

/** Regular hexagon made of 6 * n^2 triangles. */
export function hexBoard(n: number): Cell[] {
  const cells: Cell[] = [];
  for (let r = 0; r < 2 * n; r++) {
    const k = r < n ? r : 2 * n - 1 - r;
    const width = 2 * n + 1 + 2 * k;
    for (let i = 0; i < width; i++) cells.push({ r, c: -k + i });
  }
  return cells;
}

export function verts(r: number, c: number, s = CELL): Poly {
  const h = s * H;
  const x0 = (c * s) / 2;
  const x1 = ((c + 2) * s) / 2;
  const xm = ((c + 1) * s) / 2;
  return isUp(r, c)
    ? [[x0, (r + 1) * h], [x1, (r + 1) * h], [xm, r * h]]
    : [[x0, r * h], [x1, r * h], [xm, (r + 1) * h]];
}

export function center(r: number, c: number, s = CELL) {
  const h = s * H;
  return { x: ((c + 1) * s) / 2, y: r * h + (isUp(r, c) ? (2 * h) / 3 : h / 3) };
}

export const cellsAt = (p: Piece, r: number, c: number): Cell[] =>
  p.offsets.map(([dr, dc]) => ({ r: r + dr, c: c + dc }));

const localAnchor = (p: Piece): Cell => ({ r: 0, c: p.refUp ? 0 : 1 });

function fromCells(id: number, cells: Cell[]): Piece {
  const s = [...cells].sort((a, b) => a.r - b.r || a.c - b.c);
  const ref = s[0];
  return {
    id,
    refUp: isUp(ref.r, ref.c),
    offsets: s.map((x) => [x.r - ref.r, x.c - ref.c] as [number, number]),
  };
}

/** Rotate 60 degrees or mirror a piece. Pivot is a lattice vertex at (0.5, 0). */
export function transform(p: Piece, kind: "rotate" | "flip"): Piece {
  const a = localAnchor(p);
  const px = 0.5;
  const cells = cellsAt(p, a.r, a.c).map(({ r, c }) => {
    const { x, y } = center(r, c, 1);
    let nx: number;
    let ny: number;
    if (kind === "flip") {
      nx = 2 * px - x;
      ny = y;
    } else {
      const dx = x - px;
      nx = px + dx * 0.5 - y * H;
      ny = dx * H + y * 0.5;
    }
    return { r: Math.floor(ny / H), c: Math.round(2 * nx) - 1 };
  });
  return fromCells(p.id, cells);
}

/** Geometry for drawing a piece on its own (local coordinates). */
export function pieceShape(p: Piece, s = CELL) {
  const a = localAnchor(p);
  const cells = cellsAt(p, a.r, a.c);
  const polys = cells.map(({ r, c }) => verts(r, c, s));
  const pts = polys.flat();
  const xs = pts.map((v) => v[0]);
  const ys = pts.map((v) => v[1]);
  const cs = cells.map(({ r, c }) => center(r, c, s));
  return {
    polys,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
    centroid: {
      x: cs.reduce((t, v) => t + v.x, 0) / cs.length,
      y: cs.reduce((t, v) => t + v.y, 0) / cs.length,
    },
    refCenter: center(a.r, a.c, s),
  };
}

export function occupiedKeys(pieces: GamePiece[], ignoreId: number) {
  const set = new Set<string>();
  for (const p of pieces) {
    if (!p.placed || p.id === ignoreId) continue;
    for (const c of cellsAt(p, p.placed.r, p.placed.c)) set.add(key(c.r, c.c));
  }
  return set;
}

const rand = (n: number) => Math.floor(Math.random() * n);

/**
 * Builds a puzzle that is always solvable: randomly split the board
 * into connected groups, then scramble each group's rotation/flip.
 */
export function generatePuzzle(n: number): GamePiece[] {
  const board = hexBoard(n);
  const inBoard = new Set(board.map((c) => key(c.r, c.c)));
  const owner = new Map<string, number>();
  const groups: Cell[][] = [];

  const free = (c: Cell) => inBoard.has(key(c.r, c.c)) && !owner.has(key(c.r, c.c));
  const freeDegree = (c: Cell) => neighbors(c.r, c.c).filter(free).length;

  for (;;) {
    const open = board.filter(free);
    if (!open.length) break;

    // Start from the most boxed-in cell so we leave fewer orphans.
    const minDeg = Math.min(...open.map(freeDegree));
    const pool = open.filter((c) => freeDegree(c) === minDeg);
    const start = pool[rand(pool.length)];

    const target = 3 + rand(3); // 3-5 triangles
    const g = [start];
    owner.set(key(start.r, start.c), groups.length);
    while (g.length < target) {
      const frontier = g.flatMap((c) => neighbors(c.r, c.c)).filter(free);
      if (!frontier.length) break;
      const next = frontier[rand(frontier.length)];
      g.push(next);
      owner.set(key(next.r, next.c), groups.length);
    }
    groups.push(g);
  }

  // Merge any tiny leftovers into a neighbouring group.
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.length === 0 || g.length >= 3) continue;
    const adj = g
      .flatMap((c) => neighbors(c.r, c.c))
      .map((c) => owner.get(key(c.r, c.c)))
      .find((j) => j !== undefined && j !== i);
    if (adj === undefined) continue;
    for (const c of g) owner.set(key(c.r, c.c), adj);
    groups[adj].push(...g);
    groups[i] = [];
  }

  const pieces: GamePiece[] = groups
    .filter((g) => g.length > 0)
    .map((g, i) => {
      let p = fromCells(i, g);
      for (let k = rand(6); k > 0; k--) p = transform(p, "rotate");
      if (Math.random() < 0.5) p = transform(p, "flip");
      return { ...p, placed: null };
    });

  // Shuffle tray order.
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return pieces;
}