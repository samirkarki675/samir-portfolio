"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CELL,
  H,
  Cell,
  GamePiece,
  Poly,
  cellsAt,
  center,
  generatePuzzle,
  hexBoard,
  isUp,
  key,
  neighbors,
  occupiedKeys,
  pieceShape,
  transform,
  verts,
} from "@/lib/triangle-puzzle";

/* Felt colours tuned to the landing page palette (accent yellow / mint / violet) */
const PALETTE = [
  { fill: "#e8f04a", stroke: "#a3ab16", stitch: "rgba(9,9,11,0.5)" },
  { fill: "#4af0b8", stroke: "#1da57a", stitch: "rgba(9,9,11,0.5)" },
  { fill: "#9d6bff", stroke: "#6a3fd0", stitch: "rgba(9,9,11,0.5)" },
  { fill: "#ff7a6b", stroke: "#c4463a", stitch: "rgba(9,9,11,0.5)" },
  { fill: "#5a9bff", stroke: "#2d63c2", stitch: "rgba(9,9,11,0.5)" },
  { fill: "#c8c8d8", stroke: "#8e8e9e", stitch: "rgba(9,9,11,0.5)" },
];

const SHADOW = "drop-shadow(0 3px 3px rgba(0,0,0,0.55))";

const pts = (poly: Poly) => poly.map((v) => v.join(",")).join(" ");

function shrink(poly: Poly, k = 0.72) {
  const cx = poly.reduce((t, v) => t + v[0], 0) / 3;
  const cy = poly.reduce((t, v) => t + v[1], 0) / 3;
  return poly
    .map(([x, y]) => `${cx + (x - cx) * k},${cy + (y - cy) * k}`)
    .join(" ");
}

/** One stitched felt triangle. */
function Felt({
  poly,
  color,
}: {
  poly: Poly;
  color: (typeof PALETTE)[number];
}) {
  return (
    <g>
      <polygon
        points={pts(poly)}
        fill={color.fill}
        stroke={color.stroke}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <polygon
        points={shrink(poly)}
        fill="none"
        stroke={color.stitch}
        strokeWidth={1.5}
        strokeDasharray="4 3"
        strokeLinecap="round"
      />
    </g>
  );
}

function Stat({ n, label }: { n: string | number; label: string }) {
  return (
    <div className="bg-[var(--steel)] px-6 py-5">
      <div className="fd text-[40px] leading-none tracking-[1px]">{n}</div>
      <div className="fm mt-1 text-[10px] uppercase tracking-[2px] text-[var(--silver)]">
        {label}
      </div>
    </div>
  );
}

type Preview = { anchor: Cell; cells: Cell[]; valid: boolean };

const fmt = (s: number) =>
  `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function TrianglePuzzle() {
  const [size, setSize] = useState(2);
  const [pieces, setPieces] = useState<GamePiece[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [dragId, setDragId] = useState<number | null>(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [dragScale, setDragScale] = useState(1);
  const [preview, setPreview] = useState<Preview | null>(null);

  const boardRef = useRef<SVGSVGElement>(null);
  const grab = useRef({ x: 0, y: 0 });
  const piecesRef = useRef(pieces);
  piecesRef.current = pieces;

  // ---- board geometry ----
  const board = useMemo(() => hexBoard(size), [size]);
  const boardSet = useMemo(
    () => new Set(board.map((c) => key(c.r, c.c))),
    [board],
  );

  const view = useMemo(() => {
    const pad = 24;
    const minX = Math.min(...board.map((c) => (c.c * CELL) / 2));
    const maxX = Math.max(...board.map((c) => ((c.c + 2) * CELL) / 2));
    const minY = Math.min(...board.map((c) => c.r)) * H * CELL;
    const maxY = (Math.max(...board.map((c) => c.r)) + 1) * H * CELL;
    return {
      x: minX - pad,
      y: minY - pad,
      w: maxX - minX + pad * 2,
      h: maxY - minY + pad * 2,
    };
  }, [board]);

  const outline = useMemo(() => {
    const out: [number, number, number, number][] = [];
    for (const { r, c } of board) {
      const v = verts(r, c);
      neighbors(r, c).forEach((n, i) => {
        if (boardSet.has(key(n.r, n.c))) return;
        const a = v[i];
        const b = v[(i + 1) % 3];
        out.push([a[0], a[1], b[0], b[1]]);
      });
    }
    return out;
  }, [board, boardSet]);

  // ---- game lifecycle ----
  const newGame = useCallback((n: number) => {
    setPieces(generatePuzzle(n));
    setMoves(0);
    setSeconds(0);
  }, []);

  useEffect(() => {
    newGame(size);
  }, [size, newGame]);

  const solved = pieces.length > 0 && pieces.every((p) => p.placed);

  useEffect(() => {
    if (solved || pieces.length === 0) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [solved, pieces.length]);

  // ---- snapping preview ----
  const computePreview = useCallback(
    (piece: GamePiece, cx: number, cy: number): Preview | null => {
      const svg = boardRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      const scale = rect.width / view.w;
      const shape = pieceShape(piece);

      const sx = view.x + (cx - grab.current.x - rect.left) / scale;
      const sy = view.y + (cy - grab.current.y - rect.top) / scale;
      const rx = sx - (shape.centroid.x - shape.refCenter.x);
      const ry = sy - (shape.centroid.y - shape.refCenter.y);

      let best: Cell | null = null;
      let bd = Infinity;
      for (const c of board) {
        if (isUp(c.r, c.c) !== piece.refUp) continue;
        const ce = center(c.r, c.c);
        const d = Math.hypot(ce.x - rx, ce.y - ry);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      if (!best || bd > CELL * 0.75) return null;

      const cells = cellsAt(piece, best.r, best.c);
      const taken = occupiedKeys(piecesRef.current, piece.id);
      const valid = cells.every(
        (c) => boardSet.has(key(c.r, c.c)) && !taken.has(key(c.r, c.c)),
      );
      return { anchor: best, cells, valid };
    },
    [board, boardSet, view],
  );

  // ---- drag & drop ----
  const startDrag = (
    e: React.PointerEvent,
    piece: GamePiece,
    fromBoard: boolean,
  ) => {
    e.preventDefault();
    const rect = boardRef.current?.getBoundingClientRect();
    const scale = rect ? rect.width / view.w : 1;

    if (fromBoard && piece.placed && rect) {
      const shape = pieceShape(piece);
      const ref = center(piece.placed.r, piece.placed.c);
      const cxu = ref.x + (shape.centroid.x - shape.refCenter.x);
      const cyu = ref.y + (shape.centroid.y - shape.refCenter.y);
      grab.current = {
        x: e.clientX - (rect.left + (cxu - view.x) * scale),
        y: e.clientY - (rect.top + (cyu - view.y) * scale),
      };
    } else {
      grab.current = { x: 0, y: 0 };
    }

    setPieces((ps) =>
      ps.map((p) => (p.id === piece.id ? { ...p, placed: null } : p)),
    );
    setDragScale(scale);
    setPointer({ x: e.clientX, y: e.clientY });
    setPreview(null);
    setDragId(piece.id);
  };

  useEffect(() => {
    if (dragId === null) return;

    const move = (e: PointerEvent) => {
      setPointer({ x: e.clientX, y: e.clientY });
      const p = piecesRef.current.find((x) => x.id === dragId);
      if (p) setPreview(computePreview(p, e.clientX, e.clientY));
    };

    const end = (e: PointerEvent, drop: boolean) => {
      const p = piecesRef.current.find((x) => x.id === dragId);
      const pv = drop && p ? computePreview(p, e.clientX, e.clientY) : null;
      if (pv?.valid) {
        setPieces((ps) =>
          ps.map((q) => (q.id === dragId ? { ...q, placed: pv.anchor } : q)),
        );
        setMoves((m) => m + 1);
      }
      setDragId(null);
      setPreview(null);
    };

    const up = (e: PointerEvent) => end(e, true);
    const cancel = (e: PointerEvent) => end(e, false);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [dragId, computePreview]);

  const apply = useCallback((id: number, kind: "rotate" | "flip") => {
    setPieces((ps) =>
      ps.map((p) => (p.id === id ? { ...p, ...transform(p, kind) } : p)),
    );
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dragId === null) return;
      const k = e.key.toLowerCase();
      if (k === "r") apply(dragId, "rotate");
      if (k === "f") apply(dragId, "flip");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragId, apply]);

  // ---- render ----
  const tray = pieces.filter((p) => !p.placed);
  const placed = pieces.filter((p) => p.placed);
  const dragPiece = pieces.find((p) => p.id === dragId) ?? null;

  return (
    <div className="puz">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@300;400;500&family=DM+Mono:wght@300;400;500&display=swap');

        .puz {
          --ink:#09090b; --smoke:#111113; --steel:#1a1a1e; --mist:#28282f;
          --silver:#8e8e9e; --cloud:#c8c8d8; --white:#efeff5;
          --accent:#e8f04a; --accent2:#4af0b8;
          --fd:'Bebas Neue',sans-serif; --fb:'DM Sans',sans-serif; --fm:'DM Mono',monospace;
          min-height: 100vh;
          color: var(--white);
          font-family: var(--fb);
          background:
            radial-gradient(ellipse 70% 40% at 65% 0%, rgba(232,240,74,.07) 0%, transparent 70%),
            var(--ink);
        }
        .puz .fd { font-family: var(--fd); }
        .puz .fm { font-family: var(--fm); }

        .puz .nav-logo {
          font-family: var(--fd); font-size: 22px; letter-spacing: 4px;
          color: var(--white); text-decoration: none;
        }
        .puz .nav-logo span { color: var(--accent); }
        .puz .nav-back {
          font-family: var(--fm); font-size: 11px; letter-spacing: 2px; text-transform: uppercase;
          color: var(--silver); text-decoration: none; transition: color .2s;
        }
        .puz .nav-back:hover { color: var(--white); }

        .puz .sec-label {
          font-family: var(--fm); font-size: 10px; letter-spacing: 4px; text-transform: uppercase;
          color: var(--accent); margin-bottom: 14px; display: flex; align-items: center; gap: 10px;
        }
        .puz .sec-label::before { content:''; display:block; width:22px; height:1px; background: var(--accent); }
        .puz .sec-h2 {
          font-family: var(--fd); font-size: clamp(52px, 6vw, 88px);
          letter-spacing: 2px; line-height: .93;
        }
        .puz .sec-h2 .dim { color: var(--mist); }

        .puz .btn-primary {
          background: var(--accent); color: var(--ink);
          font-family: var(--fm); font-size: 11px; font-weight: 500;
          letter-spacing: 2px; text-transform: uppercase;
          padding: 14px 28px; border: none; cursor: pointer;
          transition: background .2s, transform .2s, box-shadow .2s;
        }
        .puz .btn-primary:hover {
          background: var(--accent2); transform: translateY(-3px);
          box-shadow: 0 10px 36px rgba(232,240,74,.22);
        }
        .puz .btn-ghost {
          background: transparent; color: var(--cloud);
          font-family: var(--fm); font-size: 11px; letter-spacing: 2px; text-transform: uppercase;
          padding: 14px 24px; border: 1px solid var(--mist); cursor: pointer;
          transition: border-color .2s, color .2s, transform .2s;
        }
        .puz .btn-ghost:hover { border-color: var(--silver); color: var(--white); transform: translateY(-3px); }
        .puz .btn-ghost.on { border-color: var(--accent); color: var(--accent); }

        .puz .sq-btn {
          width: 34px; height: 34px; border: 1px solid var(--mist); background: transparent;
          color: var(--silver); font-size: 15px; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          transition: background .2s, border-color .2s, color .2s;
        }
        .puz .sq-btn:hover { background: var(--accent); border-color: var(--accent); color: var(--ink); }

        .puz button:focus-visible, .puz a:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

        .puz .board-wrap::before {
          content:''; position:absolute; left:0; right:0; top:0; height:1px;
          background: linear-gradient(90deg, transparent, var(--mist), transparent);
        }
        .puz .corner-a { position:absolute; bottom:-12px; right:-12px; width:100px; height:100px; border:1px solid var(--accent); pointer-events:none; }
        .puz .corner-b { position:absolute; top:-12px; left:-12px; width:60px; height:60px; border:1px solid rgba(255,255,255,.08); pointer-events:none; }

        @keyframes pzPop { from { opacity:0; transform: translateY(12px); } to { opacity:1; transform:none; } }
        .puz .win-card { animation: pzPop .4s ease-out both; }

        @media (max-width: 860px) {
          .puz .pad-x { padding-left: 24px; padding-right: 24px; }
        }
      `}</style>

      {/* Nav */}
      <nav className="pad-x flex items-center justify-between border-b border-[var(--steel)] px-12 py-6">
        <Link href="/" className="nav-logo">
          SAMIR<span>.</span>DEV
        </Link>
        <Link href="/#work" className="nav-back">
          ← Back to work
        </Link>
      </nav>

      <main className="pad-x mx-auto max-w-[1280px] select-none px-12 pb-24 pt-14">
        {/* Header */}
        <div className="mb-10 flex flex-wrap items-end justify-between gap-8">
          <div>
            <p className="sec-label">Project 02</p>
            <h1 className="sec-h2">
              FELT
              <br />
              <span className="dim">TILES</span>
            </h1>
            <p className="mt-5 max-w-[400px] text-[15px] font-light leading-[1.75] text-[var(--silver)]">
              Fill the hexagon with every piece. Drag, rotate, flip — each
              puzzle has a solution.
            </p>
          </div>
          <div className="flex flex-wrap gap-[10px]">
            <button
              onClick={() => setSize(2)}
              className={`btn-ghost ${size === 2 ? "on" : ""}`}
            >
              Small
            </button>
            <button
              onClick={() => setSize(3)}
              className={`btn-ghost ${size === 3 ? "on" : ""}`}
            >
              Large
            </button>
            <button onClick={() => newGame(size)} className="btn-primary">
              New puzzle
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="mb-[2px] grid grid-cols-3 gap-[2px]">
          <Stat n={fmt(seconds)} label="Time" />
          <Stat n={moves} label="Moves" />
          <Stat n={`${placed.length}/${pieces.length}`} label="Placed" />
        </div>

        {/* Board + tray */}
        <div className="grid gap-[2px] lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Board */}
          <div className="board-wrap relative bg-[var(--steel)] p-6 sm:p-10">
            <div className="relative mx-auto w-full max-w-[760px]">
              <svg
                ref={boardRef}
                viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
                className="relative block h-auto w-full touch-none"
                role="img"
                aria-label="Puzzle board"
              >
                {board.map(({ r, c }) => (
                  <polygon
                    key={key(r, c)}
                    points={pts(verts(r, c))}
                    fill="rgba(255,255,255,0.025)"
                    stroke="#34343d"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                ))}

                {outline.map(([x1, y1, x2, y2], i) => (
                  <line
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#8e8e9e"
                    strokeOpacity={0.7}
                    strokeWidth={4}
                    strokeLinecap="round"
                  />
                ))}

                {placed.map((p) => {
                  const color = PALETTE[p.id % PALETTE.length];
                  return (
                    <g
                      key={p.id}
                      onPointerDown={(e) => startDrag(e, p, true)}
                      style={{ cursor: "grab", filter: SHADOW }}
                    >
                      {cellsAt(p, p.placed!.r, p.placed!.c).map(({ r, c }) => (
                        <Felt
                          key={key(r, c)}
                          poly={verts(r, c)}
                          color={color}
                        />
                      ))}
                    </g>
                  );
                })}

                {preview && (
                  <g pointerEvents="none">
                    {preview.cells.map(({ r, c }) => (
                      <polygon
                        key={key(r, c)}
                        points={pts(verts(r, c))}
                        fill={
                          preview.valid
                            ? "rgba(74,240,184,0.4)"
                            : "rgba(255,107,107,0.4)"
                        }
                      />
                    ))}
                  </g>
                )}
              </svg>
            </div>

            {solved && (
              <div className="absolute inset-0 grid place-items-center bg-[rgba(9,9,11,0.85)] p-6 backdrop-blur-sm">
                <div className="win-card relative border border-[var(--mist)] bg-[var(--steel)] px-12 py-10 text-center">
                  <div className="absolute left-0 right-0 top-0 h-[2px] bg-gradient-to-r from-[var(--accent)] to-transparent" />
                  <p className="fm mb-2 text-[10px] uppercase tracking-[4px] text-[var(--accent)]">
                    Complete
                  </p>
                  <p className="fd text-[64px] leading-none tracking-[2px]">
                    SOLVED
                  </p>
                  <p className="fm mt-3 text-[11px] tracking-[1px] text-[var(--silver)]">
                    {fmt(seconds)} · {moves} moves
                  </p>
                  <button
                    onClick={() => newGame(size)}
                    className="btn-primary mt-7"
                  >
                    Play again
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Tray */}
          <aside aria-label="Pieces" className="bg-[var(--steel)] p-6">
            <p className="sec-label">Pieces</p>
            <div className="flex flex-wrap items-end justify-center gap-x-6 gap-y-7 py-2">
              {tray.length === 0 && !solved && (
                <p className="fm text-[11px] tracking-[1px] text-[var(--silver)]">
                  All pieces are on the board.
                </p>
              )}
              {tray.map((p) => {
                const shape = pieceShape(p);
                const pad = 6;
                const w = shape.maxX - shape.minX + pad * 2;
                const h = shape.maxY - shape.minY + pad * 2;
                const color = PALETTE[p.id % PALETTE.length];
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col items-center gap-2 transition-opacity ${dragId === p.id ? "opacity-25" : ""}`}
                  >
                    <svg
                      viewBox={`${shape.minX - pad} ${shape.minY - pad} ${w} ${h}`}
                      width={w * 0.55}
                      height={h * 0.55}
                      className="cursor-grab touch-none"
                      onPointerDown={(e) => startDrag(e, p, false)}
                    >
                      <g style={{ filter: SHADOW }}>
                        {shape.polys.map((poly, i) => (
                          <Felt key={i} poly={poly} color={color} />
                        ))}
                      </g>
                    </svg>
                    <div className="flex gap-[2px]">
                      <button
                        onClick={() => apply(p.id, "rotate")}
                        aria-label="Rotate piece"
                        className="sq-btn"
                      >
                        ↻
                      </button>
                      <button
                        onClick={() => apply(p.id, "flip")}
                        aria-label="Flip piece"
                        className="sq-btn"
                      >
                        ⇋
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>

        <p className="fm mt-6 text-[11px] leading-relaxed tracking-[1px] text-[var(--silver)]">
          Drag a piece onto the board · ↻ rotate · ⇋ flip · press R or F while
          dragging · drag a placed piece to pick it up
        </p>
      </main>

      {/* Floating piece while dragging */}
      {dragPiece &&
        (() => {
          const shape = pieceShape(dragPiece);
          const color = PALETTE[dragPiece.id % PALETTE.length];
          const w = shape.maxX - shape.minX;
          const h = shape.maxY - shape.minY;
          const gx = pointer.x - grab.current.x;
          const gy = pointer.y - grab.current.y;
          return (
            <svg
              className="pointer-events-none fixed z-50 opacity-95"
              style={{
                left: gx - (shape.centroid.x - shape.minX) * dragScale,
                top: gy - (shape.centroid.y - shape.minY) * dragScale,
                filter: "drop-shadow(0 10px 10px rgba(0,0,0,0.6))",
              }}
              width={w * dragScale}
              height={h * dragScale}
              viewBox={`${shape.minX} ${shape.minY} ${w} ${h}`}
            >
              {shape.polys.map((poly, i) => (
                <Felt key={i} poly={poly} color={color} />
              ))}
            </svg>
          );
        })()}
    </div>
  );
}
