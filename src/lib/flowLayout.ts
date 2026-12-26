/**
 * Disposition du schéma d'un test (4.3-b) : où dessiner chaque nœud et chaque lien. Calcul
 * d'affichage seulement (pur, testé) : le cœur décide de l'ordre et des renvois, ce module les
 * place sur une grille. Le chemin principal (suites et « si oui ») tient une colonne ; une
 * branche « sinon » qui n'y est pas part dans la colonne de droite.
 */
import type { Flow, FlowStep } from "@/types/ipc";

/**
 * Largeur et hauteur d'un nœud d'étape, écart entre deux rangées et deux colonnes : deux colonnes
 * tiennent, à peine réduites, dans la moitié d'une page de 980 px.
 */
export const NODE_W = 184;
export const NODE_H = 64;
export const ROW_GAP = 36;
export const COL_GAP = 40;
/** Marge autour du schéma, et place du retour d'une boucle à gauche de sa première colonne. */
export const PAD = 20;
const BACK_W = 32;
/** Hauteur des pastilles Départ et Fin. */
export const CAP_H = 30;

export type NodeKind = "start" | "end" | "fail" | "step";

export interface LayoutNode {
  /** `start`, `end`, `fail`, ou l'identifiant de l'étape. */
  id: string;
  kind: NodeKind;
  /** Position de l'étape dans la liste (étapes seulement). */
  index: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutEdge {
  /** Identifiant stable : `source→cible:sorte`. */
  key: string;
  from: string;
  to: string;
  /** « oui », « non », « répète », ou rien. */
  label: "oui" | "non" | "répète" | null;
  /** Étape avant laquelle insérer sur ce lien (`null` : depuis le Départ). */
  after: string | null;
  /** Lien « sinon » d'une condition. */
  otherwise: boolean;
  /** Retour d'une boucle : pas d'insertion dessus. */
  back: boolean;
  /** Points du tracé, du départ à l'arrivée. */
  points: [number, number][];
  /** Milieu, pour le « + » et les valeurs passées. */
  mid: [number, number];
  /** Centre de « oui », « non » ou « répète ». */
  tag: [number, number];
}

export interface Layout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

/** Suite effective de l'étape `index`. */
function following(flow: Flow, index: number): string {
  return flow.steps[index]?.next ?? flow.steps[index + 1]?.id ?? "end";
}

interface RawEdge {
  from: string;
  to: string;
  label: LayoutEdge["label"];
  after: string | null;
  otherwise: boolean;
  back: boolean;
}

/** Liens du schéma, dans l'ordre de la liste. */
function rawEdges(flow: Flow): RawEdge[] {
  const ids = new Set(flow.steps.map((s) => s.id));
  const safe = (target: string): string =>
    target === "end" || target === "fail" || ids.has(target) ? target : "end";
  const edges: RawEdge[] = [
    {
      from: "start",
      to: flow.steps[0]?.id ?? "end",
      label: null,
      after: null,
      otherwise: false,
      back: false,
    },
  ];
  flow.steps.forEach((step: FlowStep, index) => {
    const next = safe(following(flow, index));
    if (step.kind === "condition") {
      edges.push({
        from: step.id,
        to: next,
        label: "oui",
        after: step.id,
        otherwise: false,
        back: false,
      });
      edges.push({
        from: step.id,
        to: safe(step.otherwise ?? next),
        label: "non",
        after: step.id,
        otherwise: true,
        back: false,
      });
      return;
    }
    if (step.kind === "loop") {
      const body = flow.steps[index + 1]?.id ?? "end";
      edges.push({
        from: step.id,
        to: body,
        label: null,
        after: step.id,
        otherwise: false,
        back: false,
      });
      const until = step.until ?? body;
      if (until !== "end" && ids.has(until))
        edges.push({
          from: until,
          to: step.id,
          label: "répète",
          after: null,
          otherwise: false,
          back: true,
        });
      return;
    }
    edges.push({
      from: step.id,
      to: next,
      label: null,
      after: step.id,
      otherwise: false,
      back: false,
    });
  });
  return edges;
}

/**
 * Liens qui reviennent à une étape d'où l'on vient (boucle, « redemander tant que ») : suivis depuis
 * la première étape, ils ne la poussent pas sous celles qui y reviennent.
 */
function returnsOf(flow: Flow, edges: RawEdge[]): ReadonlySet<RawEdge> {
  const returns = new Set(edges.filter((e) => e.back));
  const seen = new Set<string>();
  const open = new Set<string>();
  const follow = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    open.add(id);
    for (const edge of edges) {
      if (edge.from !== id || returns.has(edge)) continue;
      if (open.has(edge.to)) returns.add(edge);
      else follow(edge.to);
    }
    open.delete(id);
  };
  for (const step of flow.steps) follow(step.id);
  return returns;
}

/**
 * Rangée de chaque étape : sous toutes celles qui y mènent, pour que les deux branches d'une
 * condition se dessinent côte à côte. Une case déjà prise dans sa colonne la pousse plus bas.
 */
function rowsOf(
  flow: Flow,
  edges: RawEdge[],
  column: ReadonlyMap<string, number>,
  taken: Set<string>,
): Map<string, number> {
  const rows = new Map<string, number>();
  const returns = returnsOf(flow, edges);
  const place = (id: string): number => {
    const known = rows.get(id);
    if (known !== undefined) return known;
    let row = 0;
    for (const edge of edges) {
      if (edge.to === id && edge.from !== "start" && !returns.has(edge))
        row = Math.max(row, place(edge.from) + 1);
    }
    row = freeRow(column.get(id) ?? 0, row, taken);
    rows.set(id, row);
    return row;
  };
  for (const step of flow.steps) place(step.id);
  return rows;
}

/** Première rangée libre de la colonne à partir de `row` ; elle est prise. */
function freeRow(col: number, row: number, taken: Set<string>): number {
  let free = row;
  while (taken.has(`${String(col)}:${String(free)}`)) free += 1;
  taken.add(`${String(col)}:${String(free)}`);
  return free;
}

/** Place les nœuds et trace les liens du schéma `flow`. */
export function layoutFlow(flow: Flow): Layout {
  const edges = rawEdges(flow);
  // Colonne de chaque étape : le chemin principal (suites, « si oui ») depuis le Départ en 0 ; une
  // étape atteinte seulement par un « sinon » prend la colonne de droite de sa condition.
  const column = new Map<string, number>();
  const visit = (id: string, col: number): void => {
    if (id === "end" || id === "fail" || column.has(id)) return;
    column.set(id, col);
    for (const edge of edges.filter((e) => e.from === id && !e.back && !e.otherwise))
      visit(edge.to, col);
    for (const edge of edges.filter((e) => e.from === id && e.otherwise)) visit(edge.to, col + 1);
  };
  visit(flow.steps[0]?.id ?? "end", 0);
  // Étapes libres (non atteintes) : colonne de droite.
  const maxCol = Math.max(0, ...column.values());
  for (const step of flow.steps) if (!column.has(step.id)) column.set(step.id, maxCol + 1);

  const taken = new Set<string>();
  const rows = rowsOf(flow, edges, column, taken);
  const margin = PAD + (edges.some((e) => e.back) ? BACK_W : 0);
  const colX = (col: number): number => margin + col * (NODE_W + COL_GAP);
  const rowY = (row: number): number => PAD + CAP_H + ROW_GAP + row * (NODE_H + ROW_GAP);
  const nodes: LayoutNode[] = [
    {
      id: "start",
      kind: "start",
      index: null,
      x: colX(0) + NODE_W / 2 - 56,
      y: PAD,
      w: 112,
      h: CAP_H,
    },
  ];
  flow.steps.forEach((step, i) => {
    nodes.push({
      id: step.id,
      kind: "step",
      index: i,
      x: colX(column.get(step.id) ?? 0),
      y: rowY(rows.get(step.id) ?? i),
      w: NODE_W,
      h: NODE_H,
    });
  });
  // Fins : sous la dernière étape qui y mène ; l'échec dans la colonne la plus à droite.
  let endCol: number | null = null;
  for (const kind of ["end", "fail"] as const) {
    const sources = edges.filter((e) => e.to === kind).map((e) => e.from);
    if (sources.length === 0) continue;
    const cols = sources.map((s) => column.get(s) ?? 0);
    let col = kind === "end" ? Math.min(...cols) : Math.max(...cols);
    if (kind === "end") endCol = col;
    else if (endCol === col) col += 1;
    const below = Math.max(...sources.map((s) => rows.get(s) ?? -1)) + 1;
    nodes.push({
      id: kind,
      kind,
      index: null,
      x: colX(col) + NODE_W / 2 - 64,
      y: rowY(freeRow(col, below, taken)),
      w: 128,
      h: CAP_H,
    });
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  /** « Non » qui longent chaque colonne : le suivant passe un peu plus loin. */
  const beside = new Map<number, number>();
  const laid: LayoutEdge[] = edges.flatMap((edge) => {
    const a = byId.get(edge.from);
    const b = byId.get(edge.to);
    if (!a || !b) return [];
    const points: [number, number][] = [];
    let tag: [number, number] = [0, 0];
    if (edge.back) {
      // Retour de boucle : par la gauche des nœuds.
      const left = Math.min(a.x, b.x) - 26;
      tag = [left, (a.y + a.h / 2 + b.y + b.h / 2) / 2];
      points.push(
        [a.x, a.y + a.h / 2],
        [left, a.y + a.h / 2],
        [left, b.y + b.h / 2],
        [b.x, b.y + b.h / 2],
      );
    } else if (edge.otherwise) {
      const sy = a.y + a.h / 2;
      const tx = b.x + b.w / 2;
      const up = b.y < a.y;
      if (tx > a.x && tx < a.x + a.w) {
        // « Non » vers sa propre colonne (condition qu'on vient d'insérer, étape sautée ou reprise) :
        // par la droite des nœuds, il ne passe ni sur une étape, ni sur le « oui ».
        const others = beside.get(a.x) ?? 0;
        beside.set(a.x, others + 1);
        const right = a.x + a.w + (others % 2 === 0 ? 16 : 26);
        const ty = b.y + b.h / 2;
        tag = [right, sy + (up ? -20 : 20)];
        points.push([a.x + a.w, sy], [right, sy], [right, ty], [b.x + b.w, ty]);
      } else {
        // Vers une autre colonne : il part du côté où elle est, son libellé au-dessus du trait.
        const sx = tx < a.x ? a.x : a.x + a.w;
        tag = [(sx + tx) / 2, sy - 11];
        points.push([sx, sy], [tx, sy], [tx, up ? b.y + b.h : b.y]);
      }
    } else {
      const sx = a.x + a.w / 2;
      const sy = a.y + a.h;
      const tx = b.x + b.w / 2;
      const ty = b.y;
      // « Oui » à droite du trait qui descend.
      tag = [sx + 18, sy + ROW_GAP / 2];
      if (Math.abs(sx - tx) < 1) {
        points.push([sx, sy], [tx, ty]);
      } else {
        const bend = ty - ROW_GAP / 2;
        points.push([sx, sy], [sx, bend], [tx, bend], [tx, ty]);
      }
    }
    const [x1, y1] = points[Math.floor((points.length - 1) / 2)] ?? [0, 0];
    const [x2, y2] = points[Math.floor((points.length - 1) / 2) + 1] ?? [x1, y1];
    return [
      {
        key: `${edge.from}→${edge.to}:${edge.label ?? ""}`,
        from: edge.from,
        to: edge.to,
        label: edge.label,
        after: edge.after,
        otherwise: edge.otherwise,
        back: edge.back,
        points,
        mid: [(x1 + x2) / 2, (y1 + y2) / 2],
        tag,
      },
    ];
  });
  const width = Math.max(...nodes.map((n) => n.x + n.w), ...laid.map((e) => e.tag[0])) + PAD;
  const height = Math.max(...nodes.map((n) => n.y + n.h)) + PAD;
  return { nodes, edges: laid, width, height };
}

/** Chemin SVG d'un lien. */
export function edgePath(edge: LayoutEdge): string {
  return edge.points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${String(x)} ${String(y)}`)
    .join(" ");
}

/** Bornes du zoom du schéma (boutons, pincement et Ctrl+molette). */
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 2;

/**
 * Zoom après un tour de molette avec Ctrl, ou un pincement du pavé tactile (que la WebView
 * transmet ainsi) : proportionnel au déplacement, pour qu'un pincement lent reste fin et qu'un
 * cran de molette (100 px) change d'environ 20 % ; borné, arrondi au centième (gestes Apple, G2).
 * `deltaMode` 1 compte en lignes (environ 16 px), 2 en pages.
 */
export function zoomFromWheel(zoom: number, deltaY: number, deltaMode = 0): number {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const next = zoom * Math.exp(-pixels * 0.002);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 100) / 100));
}
