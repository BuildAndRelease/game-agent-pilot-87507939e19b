/**
 * Pure data + pure helpers describing the three side-scrolling levels
 * (grassland -> underground cavern -> castle) and the shared physics tuning.
 *
 * Nothing in this module imports Phaser, so the level layout, spawn points and
 * jump envelope can be validated by unit tests.
 */

export const TILE_SIZE = 32;
export const LEVEL_ROWS = 15;
export const GROUND_ROW = 13;
export const WORLD_HEIGHT = LEVEL_ROWS * TILE_SIZE;

export const TILE = {
  EMPTY: ".",
  GROUND: "#",
  BRICK: "B",
  QUESTION: "?",
  USED: "u",
  HARD: "X",
  PLATFORM: "=",
  COIN: "C",
  ENEMY: "E",
  RUNNER: "K",
} as const;

export type TileChar = (typeof TILE)[keyof typeof TILE];
export type LevelTheme = "grass" | "cave" | "castle";
export type EnemyKind = "walker" | "runner";

export const SOLID_TILES: ReadonlySet<string> = new Set<string>([
  TILE.GROUND,
  TILE.BRICK,
  TILE.QUESTION,
  TILE.USED,
  TILE.HARD,
  TILE.PLATFORM,
]);

export const BREAKABLE_TILES: ReadonlySet<string> = new Set<string>([
  TILE.BRICK,
  TILE.QUESTION,
]);

export function isSolidChar(ch: string): boolean {
  return SOLID_TILES.has(ch);
}

/** Shared movement / combat tuning. Units are pixels, seconds and milliseconds. */
export const PHYSICS = {
  gravityY: 1500,
  moveSpeed: 185,
  accelGround: 1500,
  accelAir: 1100,
  dragGround: 1600,
  dragAir: 260,
  jumpVelocity: -580,
  jumpCutVelocity: -290,
  maxFallSpeed: 760,
  coyoteMs: 90,
  jumpBufferMs: 110,
  stompBounce: -390,
  stompBounceHeld: -520,
  spawnInvulnMs: 1400,
} as const;

/** Full jump height in pixels: 580^2 / (2 * 1500) ≈ 112 px ≈ 3.5 tiles. */
export const MAX_JUMP_HEIGHT =
  (PHYSICS.jumpVelocity * PHYSICS.jumpVelocity) / (2 * PHYSICS.gravityY);
export const MAX_JUMP_TILES = Math.floor(MAX_JUMP_HEIGHT / TILE_SIZE);

export const GAME_RULES = {
  startingLives: 3,
  levelTimeSeconds: 99,
  levelCount: 3,
} as const;

export const PLAYER = {
  width: 24,
  height: 28,
  bodyWidth: 18,
  bodyHeight: 26,
  stompTolerance: 14,
} as const;

export const COIN = {
  size: 16,
  pickupRadius: 18,
} as const;

export const ENEMY = {
  walker: { width: 24, height: 24, speed: 46, label: "慢慢怪" },
  runner: { width: 24, height: 24, speed: 84, label: "冲冲怪" },
} as const;

export type PlatformTile = "ground" | "brick" | "question" | "hard" | "platform";

export interface PlatformSpec {
  x: number;
  y: number;
  w: number;
  rows?: number;
  tile: PlatformTile;
}

export interface EnemySpec {
  x: number;
  y?: number;
  kind?: EnemyKind;
}

export interface LevelSpec {
  id: string;
  name: string;
  theme: LevelTheme;
  width: number;
  groundRow: number;
  gaps: Array<[number, number]>;
  platforms: PlatformSpec[];
  coins: Array<[number, number]>;
  enemies: EnemySpec[];
  startCol: number;
  flagCol: number;
  ceilingRows?: number;
}

export interface TilePoint {
  col: number;
  row: number;
}

export interface EnemySpawn extends TilePoint {
  kind: EnemyKind;
}

export interface CoinSpawn extends TilePoint {}

export interface FlagInfo {
  col: number;
  baseRow: number;
  topRow: number;
}

export interface LevelData {
  id: string;
  name: string;
  theme: LevelTheme;
  width: number;
  height: number;
  groundRow: number;
  rows: string[];
  start: TilePoint;
  flag: FlagInfo;
  coins: CoinSpawn[];
  enemies: EnemySpawn[];
  gaps: Array<[number, number]>;
}

const PLATFORM_CHAR: Record<PlatformTile, string> = {
  ground: TILE.GROUND,
  brick: TILE.BRICK,
  question: TILE.QUESTION,
  hard: TILE.HARD,
  platform: TILE.PLATFORM,
};

/** Helper: a horizontal run of coin tiles starting at (x, y). */
export function coinRow(x: number, y: number, count: number): Array<[number, number]> {
  return Array.from({ length: count }, (_, i) => [x + i, y] as [number, number]);
}

function charAt(grid: string[][], col: number, row: number): string {
  if (row < 0 || row >= grid.length || col < 0 || col >= grid[0].length) return TILE.EMPTY;
  return grid[row][col];
}

export function buildLevel(spec: LevelSpec): LevelData {
  const height = LEVEL_ROWS;
  const grid: string[][] = Array.from({ length: height }, () =>
    new Array<string>(spec.width).fill(TILE.EMPTY),
  );
  const inGap = (col: number) =>
    spec.gaps.some(([from, to]) => col >= from && col <= to);

  for (let col = 0; col < spec.width; col += 1) {
    if (inGap(col)) continue;
    for (let row = spec.groundRow; row < height; row += 1) {
      grid[row][col] = TILE.GROUND;
    }
  }

  const ceilingRows = spec.ceilingRows ?? 0;
  for (let row = 0; row < ceilingRows; row += 1) {
    for (let col = 0; col < spec.width; col += 1) {
      grid[row][col] = TILE.HARD;
    }
  }

  for (const platform of spec.platforms) {
    const ch = PLATFORM_CHAR[platform.tile];
    const rows = platform.rows ?? 1;
    for (let dx = 0; dx < platform.w; dx += 1) {
      for (let dy = 0; dy < rows; dy += 1) {
        const col = platform.x + dx;
        const row = platform.y + dy;
        if (col < 0 || col >= spec.width || row < 0 || row >= height) {
          throw new Error(`关卡 ${spec.id} 平台越界 (${col},${row})`);
        }
        if (grid[row][col] !== TILE.EMPTY) {
          throw new Error(`关卡 ${spec.id} 平台重叠 (${col},${row})`);
        }
        grid[row][col] = ch;
      }
    }
  }

  const coins: CoinSpawn[] = [];
  for (const [col, row] of spec.coins) {
    if (col < 0 || col >= spec.width || row < 0 || row >= height) {
      throw new Error(`关卡 ${spec.id} 金币越界 (${col},${row})`);
    }
    if (grid[row][col] !== TILE.EMPTY) {
      throw new Error(`关卡 ${spec.id} 金币位置被占用 (${col},${row})`);
    }
    grid[row][col] = TILE.COIN;
    coins.push({ col, row });
  }

  const enemies: EnemySpawn[] = [];
  for (const enemy of spec.enemies) {
    const row = enemy.y ?? spec.groundRow - 1;
    const col = enemy.x;
    const kind: EnemyKind = enemy.kind ?? "walker";
    if (col < 0 || col >= spec.width || row < 0 || row >= height) {
      throw new Error(`关卡 ${spec.id} 敌人越界 (${col},${row})`);
    }
    if (grid[row][col] !== TILE.EMPTY) {
      throw new Error(`关卡 ${spec.id} 敌人位置被占用 (${col},${row})`);
    }
    if (!isSolidChar(charAt(grid, col, row + 1))) {
      throw new Error(`关卡 ${spec.id} 敌人悬空 (${col},${row})`);
    }
    grid[row][col] = kind === "runner" ? TILE.RUNNER : TILE.ENEMY;
    enemies.push({ col, row, kind });
  }

  const startRow = spec.groundRow - 1;
  if (!isSolidChar(charAt(grid, spec.startCol, startRow + 1))) {
    throw new Error(`关卡 ${spec.id} 起点下方没有地面`);
  }
  if (grid[startRow][spec.startCol] !== TILE.EMPTY) {
    throw new Error(`关卡 ${spec.id} 起点被占用`);
  }
  if (!isSolidChar(charAt(grid, spec.flagCol, startRow + 1))) {
    throw new Error(`关卡 ${spec.id} 旗杆下方没有地面`);
  }
  if (spec.flagCol <= spec.startCol + 8) {
    throw new Error(`关卡 ${spec.id} 旗杆距离起点太近`);
  }

  const rows = grid.map((line) => line.join(""));
  return {
    id: spec.id,
    name: spec.name,
    theme: spec.theme,
    width: spec.width,
    height,
    groundRow: spec.groundRow,
    rows,
    start: { col: spec.startCol, row: startRow },
    flag: { col: spec.flagCol, baseRow: startRow, topRow: startRow - 6 },
    coins,
    enemies,
    gaps: spec.gaps,
  };
}

export function tileAt(level: LevelData, col: number, row: number): string {
  if (row < 0 || row >= level.height) return TILE.EMPTY;
  if (col < 0 || col >= level.width) return TILE.HARD;
  return level.rows[row][col] ?? TILE.EMPTY;
}

export function isSolidAt(level: LevelData, col: number, row: number): boolean {
  return isSolidChar(tileAt(level, col, row));
}

/** Returns a new rows array with a single tile replaced (levels stay immutable). */
export function withTile(level: LevelData, col: number, row: number, ch: string): string[] {
  if (row < 0 || row >= level.height || col < 0 || col >= level.width) {
    return level.rows;
  }
  const line = level.rows[row];
  const next = line.slice(0, col) + ch + line.slice(col + 1);
  if (next === line) return level.rows;
  const rows = level.rows.slice();
  rows[row] = next;
  return rows;
}

const LEVEL_1_SPEC: LevelSpec = {
  id: "1-1",
  name: "青翠草原",
  theme: "grass",
  width: 150,
  groundRow: GROUND_ROW,
  startCol: 3,
  flagCol: 143,
  gaps: [
    [26, 28],
    [50, 52],
    [78, 79],
    [104, 106],
    [124, 125],
  ],
  platforms: [
    { x: 8, y: 10, w: 1, tile: "brick" },
    { x: 9, y: 10, w: 1, tile: "question" },
    { x: 10, y: 10, w: 1, tile: "brick" },
    { x: 11, y: 10, w: 1, tile: "question" },
    { x: 15, y: 10, w: 3, tile: "hard" },
    { x: 18, y: 10, w: 2, tile: "hard" },
    { x: 20, y: 7, w: 4, tile: "brick" },
    { x: 31, y: 10, w: 1, tile: "question" },
    { x: 32, y: 10, w: 1, tile: "brick" },
    { x: 40, y: 12, w: 1, tile: "hard" },
    { x: 41, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 42, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 43, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 46, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 47, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 48, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 49, y: 12, w: 1, tile: "hard" },
    { x: 56, y: 10, w: 1, tile: "brick" },
    { x: 57, y: 10, w: 1, tile: "question" },
    { x: 58, y: 10, w: 1, tile: "brick" },
    { x: 59, y: 10, w: 1, tile: "brick" },
    { x: 64, y: 10, w: 4, tile: "platform" },
    { x: 82, y: 10, w: 1, tile: "brick" },
    { x: 83, y: 10, w: 1, tile: "question" },
    { x: 84, y: 10, w: 1, tile: "brick" },
    { x: 85, y: 10, w: 1, tile: "question" },
    { x: 86, y: 10, w: 1, tile: "brick" },
    { x: 92, y: 10, w: 2, tile: "hard" },
    { x: 95, y: 7, w: 4, tile: "platform" },
    { x: 110, y: 10, w: 1, tile: "brick" },
    { x: 111, y: 10, w: 1, tile: "question" },
    { x: 112, y: 10, w: 1, tile: "brick" },
    { x: 118, y: 12, w: 1, tile: "hard" },
    { x: 119, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 120, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 130, y: 12, w: 1, tile: "hard" },
    { x: 131, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 132, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 133, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 134, y: 8, w: 1, rows: 5, tile: "hard" },
  ],
  coins: [
    [5, 12],
    [6, 12],
    ...coinRow(8, 9, 4),
    ...coinRow(15, 9, 3),
    [19, 9],
    ...coinRow(20, 6, 4),
    ...coinRow(26, 11, 3),
    [27, 10],
    [31, 9],
    [32, 9],
    ...coinRow(36, 12, 3),
    [43, 8],
    [46, 8],
    ...coinRow(50, 11, 3),
    ...coinRow(56, 9, 4),
    [64, 9],
    [67, 9],
    [65, 8],
    [66, 8],
    [78, 11],
    [79, 11],
    [78, 10],
    [79, 10],
    [82, 9],
    [84, 9],
    [86, 9],
    [92, 9],
    [93, 9],
    [94, 7],
    ...coinRow(95, 6, 4),
    ...coinRow(104, 11, 2),
    [106, 10],
    ...coinRow(110, 9, 3),
    [120, 9],
    ...coinRow(124, 11, 2),
    [124, 10],
    [125, 10],
    [134, 7],
    ...coinRow(138, 12, 3),
  ],
  enemies: [
    { x: 17, kind: "walker" },
    { x: 24, kind: "walker" },
    { x: 34, kind: "walker" },
    { x: 60, kind: "walker" },
    { x: 65, y: 9, kind: "runner" },
    { x: 70, kind: "walker" },
    { x: 85, kind: "walker" },
    { x: 90, kind: "runner" },
    { x: 100, kind: "walker" },
    { x: 114, kind: "walker" },
    { x: 128, kind: "walker" },
    { x: 136, kind: "runner" },
  ],
};

const LEVEL_2_SPEC: LevelSpec = {
  id: "2-1",
  name: "幽暗地穴",
  theme: "cave",
  width: 160,
  groundRow: GROUND_ROW,
  startCol: 3,
  flagCol: 153,
  ceilingRows: 1,
  gaps: [
    [18, 20],
    [34, 36],
    [58, 60],
    [74, 76],
    [90, 92],
    [118, 120],
    [134, 135],
    [144, 145],
  ],
  platforms: [
    { x: 8, y: 10, w: 1, tile: "brick" },
    { x: 9, y: 10, w: 1, tile: "question" },
    { x: 10, y: 10, w: 1, tile: "brick" },
    { x: 11, y: 10, w: 1, tile: "question" },
    { x: 13, y: 10, w: 3, tile: "hard" },
    { x: 26, y: 10, w: 5, tile: "hard" },
    { x: 28, y: 7, w: 3, tile: "platform" },
    { x: 35, y: 11, w: 1, tile: "platform" },
    { x: 44, y: 10, w: 1, tile: "question" },
    { x: 45, y: 10, w: 1, tile: "brick" },
    { x: 46, y: 10, w: 1, tile: "brick" },
    { x: 50, y: 10, w: 4, tile: "platform" },
    { x: 52, y: 7, w: 3, tile: "platform" },
    { x: 65, y: 10, w: 1, tile: "question" },
    { x: 66, y: 10, w: 1, tile: "question" },
    { x: 67, y: 10, w: 1, tile: "brick" },
    { x: 83, y: 10, w: 1, tile: "brick" },
    { x: 84, y: 10, w: 1, tile: "question" },
    { x: 85, y: 10, w: 1, tile: "brick" },
    { x: 86, y: 10, w: 1, tile: "brick" },
    { x: 100, y: 12, w: 1, tile: "hard" },
    { x: 101, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 102, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 103, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 106, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 107, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 108, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 109, y: 12, w: 1, tile: "hard" },
    { x: 112, y: 10, w: 3, tile: "platform" },
    { x: 119, y: 11, w: 1, tile: "platform" },
    { x: 124, y: 10, w: 1, tile: "brick" },
    { x: 125, y: 10, w: 1, tile: "question" },
    { x: 126, y: 10, w: 1, tile: "brick" },
    { x: 127, y: 10, w: 1, tile: "question" },
    { x: 138, y: 10, w: 3, tile: "platform" },
  ],
  coins: [
    [4, 12],
    [5, 12],
    ...coinRow(8, 9, 4),
    ...coinRow(13, 9, 3),
    [18, 11],
    [19, 10],
    [20, 11],
    ...coinRow(26, 9, 5),
    ...coinRow(28, 6, 3),
    [34, 11],
    [35, 10],
    [36, 11],
    ...coinRow(44, 9, 3),
    ...coinRow(50, 9, 4),
    ...coinRow(52, 6, 3),
    [58, 11],
    [59, 10],
    [60, 11],
    ...coinRow(65, 9, 3),
    [68, 12],
    [69, 12],
    [74, 11],
    [75, 10],
    [76, 11],
    ...coinRow(83, 9, 4),
    [90, 11],
    [91, 10],
    [92, 11],
    ...coinRow(96, 12, 3),
    [103, 8],
    [106, 8],
    ...coinRow(112, 9, 3),
    [118, 11],
    [119, 10],
    [120, 11],
    ...coinRow(124, 9, 4),
    [134, 11],
    [135, 11],
    [134, 10],
    [138, 9],
    [140, 9],
    [144, 11],
    [145, 11],
    [144, 10],
    [148, 12],
    [149, 12],
  ],
  enemies: [
    { x: 10, kind: "walker" },
    { x: 24, kind: "runner" },
    { x: 31, kind: "walker" },
    { x: 40, kind: "walker" },
    { x: 48, kind: "runner" },
    { x: 54, kind: "walker" },
    { x: 64, kind: "walker" },
    { x: 70, kind: "runner" },
    { x: 82, kind: "walker" },
    { x: 88, kind: "runner" },
    { x: 95, kind: "walker" },
    { x: 110, kind: "runner" },
    { x: 116, kind: "walker" },
    { x: 128, kind: "runner" },
    { x: 139, y: 9, kind: "runner" },
    { x: 141, kind: "walker" },
    { x: 150, kind: "runner" },
  ],
};

const LEVEL_3_SPEC: LevelSpec = {
  id: "3-1",
  name: "赤红城堡",
  theme: "castle",
  width: 160,
  groundRow: GROUND_ROW,
  startCol: 3,
  flagCol: 153,
  gaps: [
    [14, 16],
    [29, 31],
    [44, 46],
    [61, 63],
    [76, 78],
    [91, 93],
    [108, 110],
    [123, 125],
    [138, 140],
  ],
  platforms: [
    { x: 7, y: 10, w: 1, tile: "brick" },
    { x: 8, y: 10, w: 1, tile: "question" },
    { x: 9, y: 10, w: 1, tile: "brick" },
    { x: 20, y: 10, w: 3, tile: "hard" },
    { x: 23, y: 7, w: 3, tile: "platform" },
    { x: 26, y: 10, w: 1, tile: "question" },
    { x: 34, y: 10, w: 4, tile: "platform" },
    { x: 37, y: 7, w: 2, tile: "platform" },
    { x: 48, y: 10, w: 1, tile: "question" },
    { x: 49, y: 10, w: 1, tile: "brick" },
    { x: 50, y: 10, w: 1, tile: "question" },
    { x: 52, y: 12, w: 1, tile: "hard" },
    { x: 53, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 54, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 55, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 57, y: 9, w: 1, rows: 4, tile: "hard" },
    { x: 58, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 59, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 62, y: 11, w: 1, tile: "platform" },
    { x: 66, y: 10, w: 3, tile: "hard" },
    { x: 71, y: 10, w: 1, tile: "brick" },
    { x: 72, y: 10, w: 1, tile: "question" },
    { x: 73, y: 10, w: 1, tile: "brick" },
    { x: 80, y: 10, w: 4, tile: "platform" },
    { x: 83, y: 7, w: 2, tile: "platform" },
    { x: 86, y: 10, w: 1, tile: "question" },
    { x: 92, y: 11, w: 1, tile: "platform" },
    { x: 96, y: 10, w: 1, tile: "brick" },
    { x: 97, y: 10, w: 1, tile: "brick" },
    { x: 98, y: 10, w: 1, tile: "question" },
    { x: 99, y: 10, w: 1, tile: "brick" },
    { x: 100, y: 10, w: 1, tile: "brick" },
    { x: 103, y: 10, w: 3, tile: "hard" },
    { x: 109, y: 11, w: 1, tile: "platform" },
    { x: 112, y: 10, w: 1, tile: "question" },
    { x: 113, y: 10, w: 1, tile: "brick" },
    { x: 114, y: 10, w: 1, tile: "brick" },
    { x: 118, y: 12, w: 1, tile: "hard" },
    { x: 119, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 120, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 124, y: 11, w: 1, tile: "platform" },
    { x: 128, y: 10, w: 4, tile: "platform" },
    { x: 131, y: 7, w: 2, tile: "platform" },
    { x: 135, y: 10, w: 1, tile: "question" },
    { x: 139, y: 11, w: 1, tile: "platform" },
    { x: 143, y: 10, w: 1, tile: "brick" },
    { x: 144, y: 10, w: 1, tile: "question" },
    { x: 145, y: 10, w: 1, tile: "brick" },
    { x: 146, y: 12, w: 1, tile: "hard" },
    { x: 147, y: 11, w: 1, rows: 2, tile: "hard" },
    { x: 148, y: 10, w: 1, rows: 3, tile: "hard" },
    { x: 149, y: 9, w: 1, rows: 4, tile: "hard" },
  ],
  coins: [
    [4, 12],
    [5, 12],
    ...coinRow(7, 9, 3),
    [14, 11],
    [15, 10],
    [16, 11],
    ...coinRow(20, 9, 3),
    ...coinRow(23, 6, 3),
    [26, 9],
    [29, 11],
    [30, 10],
    [31, 11],
    ...coinRow(34, 9, 4),
    [37, 6],
    [38, 6],
    ...coinRow(48, 9, 3),
    [55, 8],
    [57, 8],
    [61, 11],
    [62, 10],
    [63, 11],
    [66, 9],
    [68, 9],
    ...coinRow(71, 9, 3),
    [76, 11],
    [77, 10],
    [78, 11],
    ...coinRow(80, 9, 4),
    [83, 6],
    [84, 6],
    [86, 9],
    [91, 11],
    [92, 10],
    [93, 11],
    ...coinRow(96, 9, 5),
    ...coinRow(103, 9, 3),
    [108, 11],
    [109, 10],
    [110, 11],
    ...coinRow(112, 9, 3),
    [120, 9],
    [123, 11],
    [124, 10],
    [125, 11],
    ...coinRow(128, 9, 4),
    [131, 6],
    [132, 6],
    [135, 9],
    [138, 11],
    [139, 10],
    [140, 11],
    ...coinRow(143, 9, 3),
    [149, 8],
    [151, 12],
  ],
  enemies: [
    { x: 10, kind: "walker" },
    { x: 20, kind: "runner" },
    { x: 25, kind: "walker" },
    { x: 35, kind: "runner" },
    { x: 40, kind: "walker" },
    { x: 50, kind: "walker" },
    { x: 60, kind: "runner" },
    { x: 66, kind: "walker" },
    { x: 67, y: 9, kind: "walker" },
    { x: 72, kind: "runner" },
    { x: 81, kind: "walker" },
    { x: 88, kind: "runner" },
    { x: 97, kind: "walker" },
    { x: 105, kind: "runner" },
    { x: 113, kind: "walker" },
    { x: 116, kind: "runner" },
    { x: 130, kind: "walker" },
    { x: 135, kind: "runner" },
    { x: 145, kind: "walker" },
    { x: 152, kind: "runner" },
  ],
};

export const LEVEL_SPECS: readonly LevelSpec[] = [
  LEVEL_1_SPEC,
  LEVEL_2_SPEC,
  LEVEL_3_SPEC,
];

export const LEVELS: readonly LevelData[] = LEVEL_SPECS.map(buildLevel);
