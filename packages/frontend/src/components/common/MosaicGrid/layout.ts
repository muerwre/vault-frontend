export interface MosaicCell {
  index: number;
  /** fractions of the block */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MosaicLayout {
  /** width / height of the whole block */
  ratio: number;
  cells: MosaicCell[];
}

type Tree =
  | { kind: 'leaf'; index: number }
  | { kind: 'row' | 'column'; children: Tree[]; limit?: [number, number] };

// shape a block of a few pictures should come close to, unless asked wider;
// wider blocks are only made shorter, never cropped taller
const TARGET_RATIO = 1.6;
const DEFAULT_MIN_RATIO = 1;

// a lone picture is cropped only when extremely tall or wide
const SINGLE_MIN_RATIO = 0.5;
const SINGLE_MAX_RATIO = 3;

// up to this count every nesting is tried; more are split into groups of at
// most GROUP_SIZE unless asked otherwise, each arranged on its own and stacked
export const MAX_ARRANGED = 5;
const GROUP_SIZE = 4;

const CROP_WEIGHT = 2;
const SMALL_CELL_WEIGHT = 0.6;
// a block shorter than its target counts this much more than a taller one
const SHORT_WEIGHT = 2;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const leaf = (index: number): Tree => ({ kind: 'leaf', index });
const column = (...children: Tree[]): Tree => ({ kind: 'column', children });

const treeRatio = (tree: Tree, ratios: number[]): number => {
  if (tree.kind === 'leaf') {
    return ratios[tree.index];
  }

  const inner = tree.children.map((child) => treeRatio(child, ratios));
  const ratio =
    tree.kind === 'row'
      ? inner.reduce((sum, it) => sum + it, 0)
      : 1 / inner.reduce((sum, it) => sum + 1 / it, 0);

  return tree.limit ? clamp(ratio, tree.limit[0], tree.limit[1]) : ratio;
};

const treeCrop = (tree: Tree, ratios: number[]): number => {
  if (tree.kind === 'leaf') {
    return 0;
  }

  const own = tree.limit
    ? Math.abs(
        Math.log(
          treeRatio({ ...tree, limit: undefined }, ratios) /
            treeRatio(tree, ratios),
        ),
      )
    : 0;

  return tree.children.reduce(
    (sum, child) => sum + treeCrop(child, ratios),
    own,
  );
};

const place = (
  tree: Tree,
  ratios: number[],
  x: number,
  y: number,
  width: number,
  height: number,
  cells: MosaicCell[],
) => {
  if (tree.kind === 'leaf') {
    cells.push({ index: tree.index, x, y, width, height });
    return;
  }

  const inner = tree.children.map((child) => treeRatio(child, ratios));

  if (tree.kind === 'row') {
    const total = inner.reduce((sum, it) => sum + it, 0);
    let offset = x;

    tree.children.forEach((child, i) => {
      const share = (width * inner[i]) / total;
      place(child, ratios, offset, y, share, height, cells);
      offset += share;
    });

    return;
  }

  const total = inner.reduce((sum, it) => sum + 1 / it, 0);
  let offset = y;

  tree.children.forEach((child, i) => {
    const share = height / inner[i] / total;
    place(child, ratios, x, offset, width, share, cells);
    offset += share;
  });
};

/** Ways to cut [from, to) into two or more consecutive parts. */
const cuts = (from: number, to: number): [number, number][][] => {
  const result: [number, number][][] = [];

  const walk = (start: number, parts: [number, number][]) => {
    if (start === to) {
      if (parts.length > 1) result.push(parts);
      return;
    }

    for (let end = start + 1; end <= to; end++) {
      walk(end, [...parts, [start, end]]);
    }
  };

  walk(from, []);
  return result;
};

const nestings = (from: number, to: number, kind: 'row' | 'column'): Tree[] => {
  const inner = kind === 'row' ? 'column' : 'row';

  return cuts(from, to).flatMap((parts) =>
    parts
      .reduce<Tree[][]>(
        (combos, [start, end]) => {
          const options =
            end - start === 1 ? [leaf(start)] : nestings(start, end, inner);
          return combos.flatMap((combo) =>
            options.map((option) => [...combo, option]),
          );
        },
        [[]],
      )
      .map((children) => ({ kind, children })),
  );
};

const arrangements = (count: number): Tree[] => [
  ...nestings(0, count, 'row'),
  ...nestings(0, count, 'column'),
];

const layoutOf = (tree: Tree, ratios: number[], ratio: number) => {
  const cells: MosaicCell[] = [];
  place(tree, ratios, 0, 0, 1, 1, cells);
  cells.sort((a, b) => a.index - b.index);

  return { ratio, cells };
};

const score = (tree: Tree, ratios: number[], minRatio: number) => {
  const target = Math.max(TARGET_RATIO, minRatio);
  const natural = treeRatio(tree, ratios);
  const ratio = Math.max(natural, minRatio);
  const { cells } = layoutOf(tree, ratios, ratio);

  // how much smaller than an even share the smallest cell is
  const smallest = Math.min(...cells.map((it) => it.width * it.height));
  const small = Math.max(0, Math.log(1 / (smallest * ratios.length)));

  const shape =
    ratio > target
      ? SHORT_WEIGHT * Math.log(ratio / target)
      : Math.log(target / ratio);

  const cost =
    shape +
    CROP_WEIGHT *
      (Math.abs(Math.log(natural / ratio)) + treeCrop(tree, ratios)) +
    SMALL_CELL_WEIGHT * small;

  return { cost, ratio };
};

const shift = (tree: Tree, offset: number): Tree =>
  tree.kind === 'leaf'
    ? leaf(tree.index + offset)
    : { ...tree, children: tree.children.map((it) => shift(it, offset)) };

const arrange = (ratios: number[], minRatio: number) => {
  const candidates = arrangements(ratios.length);
  let best = candidates[0];
  let bestScore = score(best, ratios, minRatio);

  candidates.slice(1).forEach((tree) => {
    const current = score(tree, ratios, minRatio);

    if (current.cost < bestScore.cost) {
      best = tree;
      bestScore = current;
    }
  });

  return { tree: best, ratio: bestScore.ratio };
};

const groupSizes = (count: number, groupSize: number) => {
  const groups = Math.ceil(count / groupSize);
  return Array.from(
    { length: groups },
    (_, i) => Math.floor(count / groups) + (i < count % groups ? 1 : 0),
  );
};

/**
 * Lays out pictures by their width / height ratios, keeping order. Each block
 * (or group, for many pictures) is at least `minRatio` wide for its height.
 * Every nesting of a group is tried, so keep `groupSize` at 6 or less.
 */
export const getMosaicLayout = (
  ratios: number[],
  minRatio = DEFAULT_MIN_RATIO,
  groupSize = GROUP_SIZE,
): MosaicLayout => {
  if (ratios.length === 0) {
    return { ratio: 1, cells: [] };
  }

  if (ratios.length === 1) {
    return {
      ratio: clamp(ratios[0], SINGLE_MIN_RATIO, SINGLE_MAX_RATIO),
      cells: [{ index: 0, x: 0, y: 0, width: 1, height: 1 }],
    };
  }

  if (ratios.length <= MAX_ARRANGED) {
    const { tree, ratio } = arrange(ratios, minRatio);
    return layoutOf(tree, ratios, ratio);
  }

  let offset = 0;
  const groups = groupSizes(ratios.length, groupSize).map((size): Tree => {
    const { tree } = arrange(ratios.slice(offset, offset + size), minRatio);
    const group = shift(tree, offset);
    offset += size;

    return group.kind === 'leaf'
      ? group
      : { ...group, limit: [minRatio, Infinity] };
  });

  const tree = column(...groups);
  return layoutOf(tree, ratios, treeRatio(tree, ratios));
};
