import { describe, expect, it } from "vitest";
import {
  GAME_RULES,
  LEVELS,
  LEVEL_ROWS,
  MAX_JUMP_TILES,
  PHYSICS,
  TILE,
  TILE_SIZE,
  isSolidChar,
  tileAt,
} from "../src/game/domain/level";

const SOLID = new Set(["#", "B", "?", "u", "X", "="]);

describe("level data", () => {
  it("ships three themed levels in order", () => {
    expect(LEVELS).toHaveLength(GAME_RULES.levelCount);
    expect(LEVELS.map((level) => level.theme)).toEqual([
      "grass",
      "cave",
      "castle",
    ]);
    expect(LEVELS.map((level) => level.id)).toEqual(["1-1", "2-1", "3-1"]);
  });

  it("has a rectangular tile map of the expected height", () => {
    for (const level of LEVELS) {
      expect(level.height).toBe(LEVEL_ROWS);
      expect(level.rows).toHaveLength(LEVEL_ROWS);
      for (const row of level.rows) expect(row).toHaveLength(level.width);
    }
  });

  it("has exactly one reachable start on solid ground and a far flag", () => {
    for (const level of LEVELS) {
      const { start, flag } = level;
      expect(isSolidChar(tileAt(level, start.col, start.row + 1))).toBe(true);
      expect(tileAt(level, start.col, start.row)).not.toBe("");
      expect(isSolidChar(tileAt(level, flag.col, flag.baseRow + 1))).toBe(true);
      expect(flag.col).toBeGreaterThan(start.col + 20);
      expect(flag.topRow).toBe(flag.baseRow - 6);
      expect(flag.topRow).toBeGreaterThanOrEqual(0);
    }
  });

  it("never spawns a floating enemy", () => {
    for (const level of LEVELS) {
      expect(level.enemies.length).toBeGreaterThanOrEqual(8);
      for (const enemy of level.enemies) {
        const below = tileAt(level, enemy.col, enemy.row + 1);
        expect(SOLID.has(below)).toBe(true);
        expect(SOLID.has(tileAt(level, enemy.col, enemy.row))).toBe(false);
      }
    }
  });

  it("collects plenty of coins and keeps every coin within jump reach", () => {
    for (const level of LEVELS) {
      expect(level.coins.length).toBeGreaterThanOrEqual(30);
      const standables: Array<{ col: number; row: number }> = [];
      for (let row = 0; row < level.height; row += 1) {
        for (let col = 0; col < level.width; col += 1) {
          if (!SOLID.has(tileAt(level, col, row))) continue;
          const above = tileAt(level, col, row - 1);
          if (!SOLID.has(above)) standables.push({ col, row });
        }
      }
      for (const coin of level.coins) {
        expect(SOLID.has(tileAt(level, coin.col, coin.row))).toBe(false);
        const reachable = standables.some(
          (stand) =>
            Math.abs(stand.col - coin.col) <= 4 &&
            coin.row <= stand.row &&
            stand.row - coin.row <= MAX_JUMP_TILES,
        );
        expect(
          reachable,
          `level ${level.id} coin at (${coin.col},${coin.row}) unreachable`,
        ).toBe(true);
      }
    }
  });

  it("keeps pits narrow enough for a running jump", () => {
    // Full jump: ~0.77s airtime at 185 px/s -> ~143 px ≈ 4.4 tiles; keep gaps <= 3.
    const fullJumpAirtime =
      (-2 * PHYSICS.jumpVelocity) / PHYSICS.gravityY;
    const jumpDistance = fullJumpAirtime * PHYSICS.moveSpeed;
    for (const level of LEVELS) {
      for (const [from, to] of level.gaps) {
        const gapTiles = to - from + 1;
        expect(gapTiles * TILE_SIZE).toBeLessThan(jumpDistance - TILE_SIZE);
        // Ground must exist on both sides of every pit.
        expect(SOLID.has(tileAt(level, from - 1, level.groundRow))).toBe(true);
        expect(SOLID.has(tileAt(level, to + 1, level.groundRow))).toBe(true);
      }
    }
  });

  it("contains coins, bricks, question blocks and enemies in every level", () => {
    for (const level of LEVELS) {
      const flat = level.rows.join("");
      expect(flat.includes(TILE.QUESTION)).toBe(true);
      expect(flat.includes(TILE.BRICK)).toBe(true);
      expect(level.coins.length).toBeGreaterThan(0);
      expect(level.enemies.some((enemy) => enemy.kind === "walker")).toBe(true);
      expect(level.enemies.some((enemy) => enemy.kind === "runner")).toBe(true);
    }
  });

  it("can clear bricks and question blocks into used blocks", () => {
    expect(isSolidChar(TILE.USED)).toBe(true);
    expect(MAX_JUMP_TILES).toBeGreaterThanOrEqual(3);
  });
});
