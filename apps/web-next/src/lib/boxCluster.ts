// the cluster is a jittered grid: each layout picks random cells, and each box sits at a
// random spot inside its cell, so spacing varies but boxes never overlap
export const boxClusterGrids = {
  wide: { cols: 7, rows: 3, count: 16 },
  medium: { cols: 4, rows: 3, count: 10 },
  small: { cols: 2, rows: 4, count: 7 },
} as const;

export type BoxClusterGrid = keyof typeof boxClusterGrids;

export type ClusterSlot = {
  col: number;
  row: number;
  // 0..1 position inside the cell
  x: number;
  y: number;
};

export type ClusterBox = {
  label: string;
  // extra depth when raised (1 = one more box depth)
  lift: number;
  // missing when the box is hidden in that layout
  slots: Partial<Record<BoxClusterGrid, ClusterSlot>>;
};

const hashSeed = (value: string) => {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
};

// mulberry32: deterministic so server and client render identical boxes
const seededRandom = (seed: string) => {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase() + value.slice(1);

// `soon` is null for the permanent ("Also visit") divider: those items never open soon.
export function boxClusterLabels(heading: string, cheer: string, soon: string | null) {
  const title = capitalize(heading);
  return [
    '↓',
    `${title} ↓`,
    capitalize(cheer),
    '↓↓↓',
    ...(soon ? [`↓ ${capitalize(soon)}`] : []),
    `↓↓ ${title}`,
    '↓',
  ];
}

type ClusterGrids = Record<
  BoxClusterGrid,
  {
    cols: number;
    rows: number;
    count: number;
    clear?: { cols: readonly number[]; rows: readonly number[] };
  }
>;

export function boxClusterLayout(labels: string[], seed: string) {
  return clusterLayout(labels, seed, boxClusterGrids);
}

// About page (Dries 2026-12-21): the divider boxes spread over the whole hero, with the cells
// under the centred title and text left empty (clear = inclusive [first, last] col/row). The
// clear block is most of the height since the copy got longer (2026-12-22); phones get a band
// of boxes above the text instead, like the privacy page.
export const aboutBoxGrids = {
  wide: { cols: 8, rows: 8, count: 18, clear: { cols: [2, 5], rows: [2, 5] } },
  medium: { cols: 5, rows: 8, count: 13, clear: { cols: [1, 3], rows: [2, 5] } },
  small: { cols: 2, rows: 3, count: 5 },
} as const;

export const aboutBoxLabels = [
  'Art',
  'Craft ↓',
  'Temples',
  'Gardens',
  'Music',
  'Galleries',
  'Museums',
  '今日の京都',
  'Artists',
  'Craftspeople',
  'History',
  'Start now!',
  'Ceramics',
  'Textiles',
  'Design',
  'Photography',
];

// Privacy page (Dries 2026-12-21): same boxes, but the text runs long, so the whole middle
// column stays clear and the boxes fill the side columns; phones get a band above the text.
export const privacyBoxGrids = {
  wide: { cols: 8, rows: 10, count: 14, clear: { cols: [2, 5], rows: [0, 9] } },
  medium: { cols: 6, rows: 10, count: 10, clear: { cols: [1, 4], rows: [0, 9] } },
  small: { cols: 2, rows: 3, count: 5 },
} as const;

export const privacyBoxLabels = [
  'Privacy',
  'Your data',
  'Cookies',
  'Opt out',
  '個人情報',
  'No ads',
  'Unsubscribe',
  'Delete ↓',
  'Analytics',
  'Your browser',
  'APPI',
  'Ask us',
];

// About on phones (Dries 2026-12-23): a second band of boxes under the text, only shown there
// (the wide and medium grids are unused: the band is hidden above 560px).
export const aboutBelowBoxGrids = {
  wide: { cols: 2, rows: 3, count: 5 },
  medium: { cols: 2, rows: 3, count: 5 },
  small: { cols: 2, rows: 3, count: 5 },
} as const;

export const staticPageBoxes = {
  about: { grids: aboutBoxGrids, labels: aboutBoxLabels },
  aboutBelow: {
    grids: aboutBelowBoxGrids,
    labels: [...aboutBoxLabels.slice(9), ...aboutBoxLabels.slice(0, 9)],
  },
  privacy: { grids: privacyBoxGrids, labels: privacyBoxLabels },
} as const;

export type StaticPageBoxes = keyof typeof staticPageBoxes;

export function aboutBoxLayout(
  labels: readonly string[],
  seed: string,
  page: StaticPageBoxes = 'about',
) {
  return clusterLayout(labels, seed, staticPageBoxes[page].grids);
}

function clusterLayout(labels: readonly string[], seed: string, grids: ClusterGrids) {
  const random = seededRandom(seed);
  const round = (value: number) => Number(value.toFixed(3));
  const boxes = Array.from({ length: grids.wide.count }, (_, index): ClusterBox => ({
    label: labels[index % labels.length],
    lift: round(0.8 + random() * 1.2),
    slots: {},
  }));
  for (const [name, grid] of Object.entries(grids) as [
    BoxClusterGrid,
    ClusterGrids[BoxClusterGrid],
  ][]) {
    const inClear = (col: number, row: number) =>
      grid.clear !== undefined &&
      col >= grid.clear.cols[0] &&
      col <= grid.clear.cols[1] &&
      row >= grid.clear.rows[0] &&
      row <= grid.clear.rows[1];
    const cells = Array.from({ length: grid.cols * grid.rows }, (_, cell) => cell).filter(
      (cell) => !inClear(cell % grid.cols, Math.floor(cell / grid.cols)),
    );
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    // around a clear middle, deal the shuffled cells out one quadrant at a time so every side
    // of the text gets boxes (a plain shuffle can leave a whole corner empty)
    const picked = grid.clear ? dealByQuadrant(cells, grid.cols, grid.rows) : cells;
    picked.slice(0, grid.count).forEach((cell, index) => {
      boxes[index].slots[name] = {
        col: cell % grid.cols,
        row: Math.floor(cell / grid.cols),
        x: round(random()),
        y: round(random()),
      };
    });
  }
  return boxes;
}

function dealByQuadrant(cells: number[], cols: number, rows: number) {
  const quadrants: number[][] = [[], [], [], []];
  for (const cell of cells) {
    const right = cell % cols >= cols / 2 ? 1 : 0;
    const bottom = Math.floor(cell / cols) >= rows / 2 ? 2 : 0;
    quadrants[right + bottom].push(cell);
  }
  const dealt: number[] = [];
  for (let i = 0; dealt.length < cells.length; i++) {
    for (const quadrant of quadrants) if (i < quadrant.length) dealt.push(quadrant[i]);
  }
  return dealt;
}

// ms the box rests at either end before moving again; the move itself is a CSS transition
export const boxClusterHold = (random: () => number = Math.random) => 700 + random() * 1800;
