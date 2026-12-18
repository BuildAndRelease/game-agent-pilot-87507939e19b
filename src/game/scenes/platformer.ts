import Phaser from "phaser";
import {
  COIN,
  ENEMY,
  GAME_RULES,
  LEVELS,
  PHYSICS,
  PLAYER,
  TILE,
  TILE_SIZE,
  WORLD_HEIGHT,
  isSolidChar,
  tileAt,
  withTile,
  type EnemyKind,
  type LevelData,
  type LevelTheme,
} from "../domain/level";
import { computeRunScore, type FinishedRunResult } from "../domain/progress";

export type Action = "left" | "right" | "jump";

export interface HudState {
  levelIndex: number;
  levelCount: number;
  levelId: string;
  levelName: string;
  coins: number;
  lives: number;
  maxLives: number;
  timeLeft: number;
  message?: string;
}

export interface PlatformerCallbacks {
  onReady(): void;
  onProgress(hud: HudState): void;
  onFinish(result: FinishedRunResult): void;
}

export interface PlatformerSnapshot {
  state: string;
  levelIndex: number;
  levelId: string;
  levelCount: number;
  lives: number;
  coins: number;
  timeLeft: number;
  stomps: number;
  timeBonusSeconds: number;
  player: { x: number; y: number; vx: number; vy: number; onGround: boolean };
  enemies: Array<{ x: number; y: number; kind: EnemyKind }>;
  coinsRemaining: number;
  flagX: number;
  levelWidth: number;
  lastResult: FinishedRunResult | null;
}

// ---------------------------------------------------------------------------
// Procedural 8-bit textures (original art, generated at runtime with Graphics)
// ---------------------------------------------------------------------------

interface ThemeStyle {
  sky: number;
  top1: number;
  top2: number;
  ground: number;
  groundSpeck: number;
  groundDark: number;
  brick: number;
  brickLight: number;
  brickDark: number;
  hard: number;
  hardLight: number;
  hardDark: number;
  platform: number;
  platformLight: number;
  platformDark: number;
}

const THEME_STYLE: Record<LevelTheme, ThemeStyle> = {
  grass: {
    sky: 0x5c94fc,
    top1: 0x5fd35a,
    top2: 0x2f9e44,
    ground: 0xa2662f,
    groundSpeck: 0x7c4a20,
    groundDark: 0x5c3414,
    brick: 0xc65a2e,
    brickLight: 0xe88750,
    brickDark: 0x5c2b14,
    hard: 0xc9a06a,
    hardLight: 0xefd3a3,
    hardDark: 0x7a5a34,
    platform: 0xb07a3e,
    platformLight: 0xe3b06a,
    platformDark: 0x6b4520,
  },
  cave: {
    sky: 0x0c1230,
    top1: 0x7fb2ff,
    top2: 0x3f5fb0,
    ground: 0x2a3566,
    groundSpeck: 0x1f2850,
    groundDark: 0x141a36,
    brick: 0x3f5fa8,
    brickLight: 0x7fa0ef,
    brickDark: 0x141f44,
    hard: 0x4b4f86,
    hardLight: 0x8087c4,
    hardDark: 0x2a2c55,
    platform: 0x4a6a8a,
    platformLight: 0x86aed0,
    platformDark: 0x263c52,
  },
  castle: {
    sky: 0x1c0d13,
    top1: 0xc9b7d6,
    top2: 0x6d5f80,
    ground: 0x4a4458,
    groundSpeck: 0x3a3548,
    groundDark: 0x282333,
    brick: 0x7a3140,
    brickLight: 0xb85a6a,
    brickDark: 0x34131c,
    hard: 0x6e6678,
    hardLight: 0xa79eb5,
    hardDark: 0x3c3647,
    platform: 0x8a5a3a,
    platformLight: 0xc98f62,
    platformDark: 0x4a2c1a,
  },
};

const HERO_PALETTE: Record<string, number> = {
  c: 0x2bb3c0,
  d: 0x1d7f8c,
  s: 0xffd3a0,
  k: 0x1d2233,
  b: 0x3d6df2,
  l: 0x7ea2ff,
  w: 0xfff4d6,
  y: 0xf4c542,
  r: 0xd94b3d,
};

const HERO_IDLE = [
  "...cccccc...",
  "..cccccccc..",
  "..ddsssskk..",
  "..dsssssss..",
  "...ssssss...",
  "..bbbbbbbb..",
  ".sbbbbbbbbs.",
  "..bbbbbbbb..",
  "..yyyyyyyy..",
  "..bbbbbbbb..",
  "..bbb..bbb..",
  "..bbb..bbb..",
  "..kkk..kkk..",
  ".kkkk..kkkk.",
];

const HERO_RUN1 = [
  "...cccccc...",
  "..cccccccc..",
  "..ddsssskk..",
  "..dsssssss..",
  "...ssssss...",
  "..bbbbbbbb..",
  "s.bbbbbbbb.s",
  "..bbbbbbbb..",
  "..yyyyyyyy..",
  "..bbbbbbbb..",
  "..bbbb.bbb..",
  ".bbb...bbb..",
  ".kkk....kkk.",
  "kkkk.....kkk",
];

const HERO_RUN2 = [
  "...cccccc...",
  "..cccccccc..",
  "..ddsssskk..",
  "..dsssssss..",
  "...ssssss...",
  "..bbbbbbbb..",
  "..bbbbbbbb..",
  "..bbbbbbbb..",
  "..yyyyyyyy..",
  "..bbbbbbbb..",
  "..bbb.bbbb..",
  "..bbb...bbb.",
  "..kkk...kkk.",
  ".kkkk...kkkk",
];

const HERO_JUMP = [
  "...cccccc...",
  "s.cccccccc.s",
  "s.ddsssskk.s",
  "..dsssssss..",
  "...ssssss...",
  "..bbbbbbbb..",
  "..bbbbbbbb..",
  "..bbbbbbbb..",
  "..yyyyyyyy..",
  "..bbbbbbbb..",
  ".bbb....bbb.",
  ".kkk....kkk.",
  "kkkk....kkkk",
  "............",
];

const WALKER_ART = [
  "....mmmm....",
  "...mmmmmm...",
  "..mmwwwwmm..",
  "..mmwkwwmm..",
  "..mmmmmmmm..",
  ".mmmmmmmmmm.",
  "mmmmmmmmmmmm",
  "mmdmmmmmmdmm",
  ".mmmmmmmmmm.",
  "..mmmmmmmm..",
  "..oo....oo..",
  ".ooo....ooo.",
];

const WALKER_ART_2 = [
  "....mmmm....",
  "...mmmmmm...",
  "..mmwwwwmm..",
  "..mmwkwwmm..",
  "..mmmmmmmm..",
  ".mmmmmmmmmm.",
  "mmmmmmmmmmmm",
  "mmdmmmmmmdmm",
  ".mmmmmmmmmm.",
  "..mmmmmmmm..",
  "...oo..oo...",
  "..ooo..ooo..",
];

const WALKER_SQUASH = [
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "..mmmmmmmm..",
  ".mmmmmmmmmm.",
  ".oo.oooo.oo.",
];

const RUNNER_ART = [
  "............",
  ".r..r..r..r.",
  ".rrrrrrrrrr.",
  ".rrryrrryrr.",
  ".rrrrrrrrrr.",
  "rrrrrrrrrrrr",
  "rrdrrrrrrrdr",
  ".rrrrrrrrrr.",
  "..rrrrrrrr..",
  "..kk....kk..",
  ".kkk....kkk.",
  "............",
];

const RUNNER_ART_2 = [
  "............",
  ".r..r..r..r.",
  ".rrrrrrrrrr.",
  ".rrryrrryrr.",
  ".rrrrrrrrrr.",
  "rrrrrrrrrrrr",
  "rrdrrrrrrrdr",
  ".rrrrrrrrrr.",
  "..rrrrrrrr..",
  "...kk..kk...",
  "..kkk..kkk..",
  "............",
];

const RUNNER_SQUASH = [
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "............",
  "..rrrrrrrr..",
  ".rrrrrrrrrr.",
  ".kk.rrrr.kk.",
];

const COIN_ART_FULL = [
  "..oooo..",
  ".oyyyyo.",
  "oyywwyyo",
  "oyywwyyo",
  "oyywwyyo",
  "oyywwyyo",
  ".oyyyyo.",
  "..oooo..",
];

const COIN_ART_MID = [
  "...oo...",
  "..oyyo..",
  "..oyyo..",
  "..owyo..",
  "..owyo..",
  "..oyyo..",
  "..oyyo..",
  "...oo...",
];

const COIN_ART_THIN = [
  "...oo...",
  "...yo...",
  "...wo...",
  "...wo...",
  "...wo...",
  "...wo...",
  "...yo...",
  "...oo...",
];

const QUESTION_MARK = [
  ".XXXX.",
  "XX..XX",
  "....XX",
  "...XX.",
  "..XX..",
  "......",
  "..XX..",
  "..XX..",
];

function pixelArtTexture(
  scene: Phaser.Scene,
  key: string,
  art: readonly string[],
  palette: Record<string, number>,
  scale = 2,
) {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const width = Math.max(...art.map((line) => line.length));
  for (let y = 0; y < art.length; y += 1) {
    const line = art[y];
    for (let x = 0; x < line.length; x += 1) {
      const color = palette[line[x]];
      if (color === undefined) continue;
      g.fillStyle(color, 1);
      g.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  g.generateTexture(key, width * scale, art.length * scale);
  g.destroy();
}

function tileTexture(
  scene: Phaser.Scene,
  key: string,
  size: number,
  draw: (
    px: (x: number, y: number, w: number, h: number, color: number) => void,
  ) => void,
) {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const scale = size / 16;
  const px = (x: number, y: number, w: number, h: number, color: number) => {
    g.fillStyle(color, 1);
    g.fillRect(x * scale, y * scale, w * scale, h * scale);
  };
  draw(px);
  g.generateTexture(key, size, size);
  g.destroy();
}

function createTileTextures(scene: Phaser.Scene, theme: LevelTheme) {
  const s = THEME_STYLE[theme];
  const t = TILE_SIZE;

  tileTexture(scene, `ground-top-${theme}`, t, (px) => {
    px(0, 0, 16, 16, s.ground);
    px(0, 0, 16, 2, s.top1);
    px(0, 2, 16, 1, s.top2);
    px(0, 3, 16, 1, s.groundDark);
    for (const [x, y] of [
      [3, 6],
      [10, 8],
      [6, 11],
      [12, 13],
      [1, 10],
    ] as const) {
      px(x, y, 2, 1, s.groundSpeck);
    }
    px(0, 15, 16, 1, s.groundDark);
  });

  tileTexture(scene, `ground-fill-${theme}`, t, (px) => {
    px(0, 0, 16, 16, s.ground);
    px(0, 0, 16, 1, s.groundDark);
    px(0, 5, 16, 1, s.groundDark);
    px(0, 10, 16, 1, s.groundDark);
    for (const [x, y] of [
      [2, 2],
      [9, 3],
      [5, 7],
      [12, 7],
      [3, 12],
      [11, 12],
    ] as const) {
      px(x, y, 2, 1, s.groundSpeck);
    }
  });

  tileTexture(scene, `brick-${theme}`, t, (px) => {
    px(0, 0, 16, 16, s.brickDark);
    for (const [x, y, w] of [
      [1, 1, 6],
      [8, 1, 7],
      [1, 5, 6],
      [8, 5, 7],
      [1, 9, 6],
      [8, 9, 7],
      [1, 13, 6],
      [8, 13, 7],
    ] as const) {
      px(x, y, w, 3, s.brick);
      px(x, y, w, 1, s.brickLight);
    }
  });

  tileTexture(scene, `hard-${theme}`, t, (px) => {
    px(0, 0, 16, 16, s.hardDark);
    px(1, 1, 14, 14, s.hard);
    px(1, 1, 14, 2, s.hardLight);
    px(1, 1, 2, 14, s.hardLight);
    px(6, 6, 4, 4, s.hardLight);
    px(7, 7, 2, 2, s.hard);
  });

  tileTexture(scene, `platform-${theme}`, t, (px) => {
    px(0, 0, 16, 16, s.platformDark);
    px(0, 0, 16, 3, s.platformLight);
    px(0, 3, 16, 8, s.platform);
    px(0, 11, 16, 2, s.platformDark);
    px(2, 5, 1, 4, s.platformDark);
    px(8, 5, 1, 4, s.platformDark);
    px(13, 5, 1, 4, s.platformDark);
  });
}

function createSharedTileTextures(scene: Phaser.Scene) {
  const t = TILE_SIZE;
  tileTexture(scene, "question", t, (px) => {
    px(0, 0, 16, 16, 0x8a5a12);
    px(1, 1, 14, 14, 0xf2b632);
    px(1, 1, 14, 1, 0xffe07a);
    px(1, 1, 1, 14, 0xffe07a);
    px(2, 13, 12, 2, 0xc98a1c);
    for (const [x, y] of [
      [2, 2],
      [13, 2],
      [2, 12],
      [13, 12],
    ] as const) {
      px(x, y, 1, 1, 0x6b3f08);
    }
    for (let row = 0; row < QUESTION_MARK.length; row += 1) {
      const line = QUESTION_MARK[row];
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] === "X") px(5 + col, 4 + row, 1, 1, 0x6b3f08);
      }
    }
  });

  tileTexture(scene, "used", t, (px) => {
    px(0, 0, 16, 16, 0x5f5140);
    px(1, 1, 14, 14, 0x9c8a6a);
    px(1, 1, 14, 2, 0xb8a784);
    px(2, 2, 1, 1, 0x5f5140);
    px(13, 2, 1, 1, 0x5f5140);
    px(2, 13, 1, 1, 0x5f5140);
    px(13, 13, 1, 1, 0x5f5140);
  });
}

function createFlagTextures(scene: Phaser.Scene) {
  if (!scene.textures.exists("flag-pole")) {
    const height = 6 * TILE_SIZE;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xcfd3e0, 1);
    g.fillRect(2, 10, 4, height - 10);
    g.fillStyle(0xffffff, 1);
    g.fillRect(2, 10, 1, height - 10);
    g.fillStyle(0x7c8194, 1);
    g.fillRect(5, 10, 1, height - 10);
    g.fillStyle(0xf4c542, 1);
    g.fillCircle(4, 8, 6);
    g.fillStyle(0xfff4d6, 1);
    g.fillCircle(2.5, 6.5, 2);
    g.generateTexture("flag-pole", 8, height);
    g.destroy();
  }
  if (!scene.textures.exists("flag-cloth")) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xe84a4a, 1);
    g.fillTriangle(0, 0, 28, 12, 0, 24);
    g.fillStyle(0xffe07a, 1);
    g.fillRect(4, 10, 8, 4);
    g.fillStyle(0xb62f2f, 1);
    g.fillRect(0, 22, 28, 2);
    g.generateTexture("flag-cloth", 28, 24);
    g.destroy();
  }
}

function createBackgroundTextures(scene: Phaser.Scene) {
  const tex = (key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) => {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  };

  tex("bg-clouds", 192, 64, (g) => {
    g.fillStyle(0xffffff, 0.92);
    g.fillCircle(36, 40, 18);
    g.fillCircle(58, 32, 22);
    g.fillCircle(84, 42, 16);
    g.fillRect(22, 42, 76, 16);
    g.fillCircle(140, 46, 14);
    g.fillCircle(158, 38, 18);
    g.fillCircle(176, 48, 12);
    g.fillRect(132, 48, 52, 10);
  });

  tex("bg-hills-grass", 128, 144, (g) => {
    g.fillStyle(0x3d8f4a, 1);
    g.fillCircle(92, 144, 98);
    g.fillStyle(0x4fae58, 1);
    g.fillCircle(26, 148, 66);
    g.fillStyle(0x6cc76a, 1);
    g.fillCircle(26, 122, 12);
    g.fillCircle(92, 90, 14);
  });

  tex("bg-rocks-cave", 128, 192, (g) => {
    g.fillStyle(0x141c3f, 1);
    g.fillRect(8, 76, 30, 116);
    g.fillRect(84, 48, 34, 144);
    g.fillTriangle(8, 76, 38, 76, 23, 44);
    g.fillTriangle(84, 48, 118, 48, 101, 16);
    g.fillStyle(0x1d2a5a, 1);
    g.fillRect(46, 112, 22, 80);
    g.fillTriangle(46, 112, 68, 112, 57, 88);
    g.fillStyle(0x27376f, 1);
    g.fillRect(86, 60, 6, 132);
    g.fillRect(12, 88, 5, 104);
  });

  tex("bg-crystals-cave", 160, 96, (g) => {
    g.fillStyle(0x3fd0e0, 0.55);
    g.fillTriangle(18, 96, 34, 96, 26, 56);
    g.fillTriangle(70, 96, 84, 96, 77, 68);
    g.fillStyle(0x9a6bff, 0.5);
    g.fillTriangle(118, 96, 136, 96, 127, 48);
    g.fillTriangle(48, 96, 58, 96, 53, 76);
    g.fillStyle(0x3fd0e0, 0.35);
    g.fillCircle(98, 84, 6);
  });

  tex("bg-wall-castle", 128, 64, (g) => {
    g.fillStyle(0x2a1820, 1);
    g.fillRect(0, 0, 128, 64);
    g.fillStyle(0x1d1016, 1);
    for (let row = 0; row < 4; row += 1) {
      g.fillRect(0, row * 16 + 15, 128, 1);
      const offset = row % 2 === 0 ? 0 : 16;
      for (let x = offset; x < 128; x += 32) {
        g.fillRect(x, row * 16, 1, 15);
      }
    }
    g.fillStyle(0x38212b, 0.8);
    for (const [x, y] of [
      [8, 3],
      [48, 20],
      [88, 5],
      [24, 36],
      [104, 52],
    ] as const) {
      g.fillRect(x, y, 14, 10);
    }
  });

  tex("bg-pillars-castle", 160, 176, (g) => {
    g.fillStyle(0x3a2430, 1);
    for (const x of [10, 86]) {
      g.fillRect(x, 26, 26, 150);
      g.fillRect(x - 6, 14, 38, 14);
      g.fillRect(x - 6, 162, 38, 14);
    }
    g.fillStyle(0x4a3040, 1);
    for (const x of [10, 86]) {
      g.fillRect(x + 3, 30, 4, 130);
      g.fillRect(x - 4, 16, 6, 10);
    }
    g.fillStyle(0xe84a4a, 0.85);
    g.fillRect(56, 34, 12, 26);
    g.fillRect(118, 34, 12, 26);
  });
}

function createAllTextures(scene: Phaser.Scene) {
  pixelArtTexture(scene, "hero-idle", HERO_IDLE, HERO_PALETTE);
  pixelArtTexture(scene, "hero-run1", HERO_RUN1, HERO_PALETTE);
  pixelArtTexture(scene, "hero-run2", HERO_RUN2, HERO_PALETTE);
  pixelArtTexture(scene, "hero-jump", HERO_JUMP, HERO_PALETTE);

  const walkerPalette = { m: 0x9b5de5, d: 0x5a2d91, w: 0xfff4d6, k: 0x1d2233, o: 0xff9f43 };
  pixelArtTexture(scene, "enemy-walker-1", WALKER_ART, walkerPalette);
  pixelArtTexture(scene, "enemy-walker-2", WALKER_ART_2, walkerPalette);
  pixelArtTexture(scene, "enemy-walker-squash", WALKER_SQUASH, walkerPalette);

  const runnerPalette = { r: 0xe85d4a, d: 0x8f2d22, y: 0xffe066, k: 0x2a1a1a };
  pixelArtTexture(scene, "enemy-runner-1", RUNNER_ART, runnerPalette);
  pixelArtTexture(scene, "enemy-runner-2", RUNNER_ART_2, runnerPalette);
  pixelArtTexture(scene, "enemy-runner-squash", RUNNER_SQUASH, runnerPalette);

  const coinPalette = { y: 0xffd93b, o: 0xd99a1e, w: 0xfff6c2 };
  pixelArtTexture(scene, "coin-1", COIN_ART_FULL, coinPalette);
  pixelArtTexture(scene, "coin-2", COIN_ART_MID, coinPalette);
  pixelArtTexture(scene, "coin-3", COIN_ART_THIN, coinPalette);

  for (const theme of ["grass", "cave", "castle"] as const) {
    createTileTextures(scene, theme);
  }
  createSharedTileTextures(scene);
  createFlagTextures(scene);
  createBackgroundTextures(scene);
}

// ---------------------------------------------------------------------------
// Tiny synthesised sound effects (WebAudio, best-effort, never blocks play)
// ---------------------------------------------------------------------------

type SoundName = "jump" | "coin" | "stomp" | "bump" | "die" | "clear";

class BlipAudio {
  private ctx: AudioContext | null = null;

  unlock() {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  play(name: SoundName) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    try {
      const tones: Record<SoundName, [number, number, OscillatorType]> = {
        jump: [430, 0.1, "triangle"],
        coin: [988, 0.09, "square"],
        stomp: [180, 0.1, "triangle"],
        bump: [130, 0.07, "triangle"],
        die: [220, 0.38, "sawtooth"],
        clear: [660, 0.35, "square"],
      };
      const [freq, dur, type] = tones[name];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (name === "jump") osc.frequency.linearRampToValueAtTime(freq * 1.7, now + dur);
      if (name === "coin") osc.frequency.linearRampToValueAtTime(freq * 1.5, now + dur);
      if (name === "die") osc.frequency.linearRampToValueAtTime(freq * 0.35, now + dur);
      if (name === "clear") osc.frequency.linearRampToValueAtTime(freq * 1.6, now + dur);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch {
      // Sound is optional polish; gameplay must never depend on it.
    }
  }

  dispose() {
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}

const KEY_ACTIONS: Record<string, Action> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Space: "jump",
  ArrowUp: "jump",
  KeyW: "jump",
  KeyJ: "jump",
};

const COIN_FRAMES = ["coin-1", "coin-2", "coin-3", "coin-2"] as const;

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

class PlatformerScene extends Phaser.Scene {
  private state: "ready" | "playing" | "dying" | "clearing" | "over" = "ready";
  private levelIndex = 0;
  private level: LevelData = LEVELS[0];
  private liveLevel: LevelData = LEVELS[0];
  private lives: number = GAME_RULES.startingLives;
  private coins = 0;
  private timeBonusSeconds = 0;
  private remainingMs = GAME_RULES.levelTimeSeconds * 1000;
  private startedAt = 0;
  private lastHudKey = "";
  private currentMessage = "";
  private timers: Phaser.Time.TimerEvent[] = [];
  private detachers: Array<() => void> = [];

  private player!: Phaser.Physics.Arcade.Sprite;
  private solidGroup!: Phaser.Physics.Arcade.StaticGroup;
  private enemyGroup!: Phaser.Physics.Arcade.Group;
  private tileSprites = new Map<string, Phaser.Physics.Arcade.Image>();
  private enemyPool: Phaser.Physics.Arcade.Sprite[] = [];
  private coinPool: Phaser.GameObjects.Image[] = [];
  private popPool: Phaser.GameObjects.Image[] = [];
  private flagCloth?: Phaser.GameObjects.Image;
  private bgLayers: Phaser.GameObjects.TileSprite[] = [];

  private inputState: Record<Action, boolean> = {
    left: false,
    right: false,
    jump: false,
  };
  private prevJump = false;
  private jumpBufferedAt = -1e9;
  private lastGroundedAt = -1e9;
  private spawnInvulnUntil = 0;
  private stomps = 0;
  private lastResult: FinishedRunResult | null = null;
  private readonly audio = new BlipAudio();

  constructor(private readonly callbacks: PlatformerCallbacks) {
    super("platformer");
  }

  create() {
    createAllTextures(this);
    this.solidGroup = this.physics.add.staticGroup();
    this.enemyGroup = this.physics.add.group();

    this.player = this.physics.add.sprite(0, 0, "hero-idle");
    this.player.setDepth(6);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(PLAYER.bodyWidth, PLAYER.bodyHeight, false);
    body.setOffset(3, 2);
    this.player.setCollideWorldBounds(true);
    this.player.setMaxVelocity(520, 900);

    this.physics.add.collider(
      this.player,
      this.solidGroup,
      this.handlePlayerTile as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this,
    );
    this.physics.add.collider(this.enemyGroup, this.solidGroup);
    this.physics.add.overlap(
      this.player,
      this.enemyGroup,
      this.handlePlayerEnemy as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this,
    );
    this.physics.world.setBoundsCollision(true, true, true, false);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    this.bindKeyboard();

    this.startLevel(true);
    this.callbacks.onReady();
  }

  begin() {
    this.cancelTimers();
    this.lives = GAME_RULES.startingLives;
    this.coins = 0;
    this.timeBonusSeconds = 0;
    this.stomps = 0;
    this.lastResult = null;
    this.levelIndex = 0;
    this.startedAt = performance.now();
    this.prevJump = false;
    this.jumpBufferedAt = -1e9;
    this.resetInputs();
    this.startLevel(false);
  }

  // -- public input API (keyboard, virtual buttons and automation) ----------

  unlockAudio() {
    this.audio.unlock();
  }

  setInput(action: Action, pressed: boolean) {
    if (this.state === "over") {
      this.inputState[action] = false;
      return;
    }
    this.inputState[action] = pressed;
  }

  resetInputs() {
    this.inputState.left = false;
    this.inputState.right = false;
    this.inputState.jump = false;
    this.prevJump = false;
  }

  // -- automation / test inspection -----------------------------------------

  snapshot(): PlatformerSnapshot {
    const body = this.player?.body as Phaser.Physics.Arcade.Body | undefined;
    const enemies: PlatformerSnapshot["enemies"] = [];
    for (const enemy of this.enemyPool) {
      if (!enemy.active || enemy.getData("stomped")) continue;
      const eb = enemy.body as Phaser.Physics.Arcade.Body;
      if (!eb?.enable) continue;
      enemies.push({
        x: enemy.x,
        y: enemy.y,
        kind: enemy.getData("kind") as EnemyKind,
      });
    }
    return {
      state: this.state,
      levelIndex: this.levelIndex,
      levelId: this.level.id,
      levelCount: LEVELS.length,
      lives: this.lives,
      coins: this.coins,
      timeLeft: Math.ceil(this.remainingMs / 1000),
      stomps: this.stomps,
      timeBonusSeconds: this.timeBonusSeconds,
      player: {
        x: this.player?.x ?? 0,
        y: this.player?.y ?? 0,
        vx: body?.velocity.x ?? 0,
        vy: body?.velocity.y ?? 0,
        onGround: Boolean(body?.blocked.down),
      },
      enemies,
      coinsRemaining: this.coinPool.filter((coin) => coin.active).length,
      flagX: this.level.flag.col * TILE_SIZE + TILE_SIZE / 2,
      levelWidth: this.level.width * TILE_SIZE,
      lastResult: this.lastResult,
    };
  }

  warpTo(col: number) {
    if (this.state !== "playing") return;
    const safeCol = Phaser.Math.Clamp(Math.round(col), 1, this.level.width - 2);
    const x = safeCol * TILE_SIZE + TILE_SIZE / 2;
    const y = this.level.groundRow * TILE_SIZE - PLAYER.height / 2;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.reset(x, y);
    body.setVelocity(0, 0);
    this.lastGroundedAt = this.time.now;
    this.jumpBufferedAt = -1e9;
  }

  warpToGoal() {
    this.warpTo(this.level.flag.col - 2);
  }

  setTimeLeft(seconds: number) {
    if (this.state !== "playing") return;
    this.remainingMs = Phaser.Math.Clamp(
      Math.round(seconds * 1000),
      0,
      GAME_RULES.levelTimeSeconds * 1000,
    );
  }

  // -- level lifecycle -------------------------------------------------------

  private startLevel(preview: boolean) {
    this.cancelTimers();
    this.clearLevelObjects();

    this.level = LEVELS[this.levelIndex];
    this.liveLevel = { ...this.level };
    this.remainingMs = GAME_RULES.levelTimeSeconds * 1000;

    this.physics.world.setBounds(
      0,
      0,
      this.level.width * TILE_SIZE,
      WORLD_HEIGHT + 320,
    );
    this.buildTiles();
    this.buildCoins();
    this.buildEnemies();
    this.buildFlag();
    this.buildBackground();
    this.applyCamera();

    const startX = this.level.start.col * TILE_SIZE + TILE_SIZE / 2;
    const startY =
      (this.level.start.row + 1) * TILE_SIZE - PLAYER.height / 2;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.setAllowGravity(true);
    this.player.setAlpha(1).clearTint().setVisible(true).setFlipX(false);
    this.player.setPosition(startX, startY);
    body.reset(startX, startY);
    body.setVelocity(0, 0);

    this.lastGroundedAt = -1e9;
    this.jumpBufferedAt = -1e9;
    this.prevJump = false;
    this.spawnInvulnUntil = this.time.now + PHYSICS.spawnInvulnMs;
    this.state = preview ? "ready" : "playing";
    this.currentMessage = preview ? "" : `${this.level.id} ${this.level.name}`;
    this.emitHud();
  }

  private clearLevelObjects() {
    this.cancelTimers();
    for (const tile of this.tileSprites.values()) {
      this.tweens.killTweensOf(tile);
    }
    this.tileSprites.clear();
    this.solidGroup.clear(true, true);
    for (const enemy of this.enemyPool) this.releaseEnemy(enemy);
    for (const coin of this.coinPool) {
      this.tweens.killTweensOf(coin);
      coin.setActive(false).setVisible(false);
    }
    for (const pop of this.popPool) {
      this.tweens.killTweensOf(pop);
      pop.setActive(false).setVisible(false);
    }
    this.flagCloth?.destroy();
    this.flagCloth = undefined;
    for (const layer of this.bgLayers) layer.destroy();
    this.bgLayers = [];
  }

  private buildTiles() {
    for (let row = 0; row < this.level.height; row += 1) {
      const line = this.liveLevel.rows[row];
      for (let col = 0; col < this.level.width; col += 1) {
        const ch = line[col];
        if (!isSolidChar(ch)) continue;
        const tex = this.tileTextureFor(col, row, ch);
        const img = this.solidGroup.create(
          col * TILE_SIZE + TILE_SIZE / 2,
          row * TILE_SIZE + TILE_SIZE / 2,
          tex,
        ) as Phaser.Physics.Arcade.Image;
        img.setDepth(0);
        this.tileSprites.set(`${col},${row}`, img);
      }
    }
  }

  private tileTextureFor(col: number, row: number, ch: string): string {
    const theme = this.level.theme;
    switch (ch) {
      case TILE.GROUND: {
        const above = tileAt(this.liveLevel, col, row - 1);
        return isSolidChar(above) ? `ground-fill-${theme}` : `ground-top-${theme}`;
      }
      case TILE.BRICK:
        return `brick-${theme}`;
      case TILE.QUESTION:
        return "question";
      case TILE.USED:
        return "used";
      case TILE.HARD:
        return `hard-${theme}`;
      case TILE.PLATFORM:
        return `platform-${theme}`;
      default:
        return `hard-${theme}`;
    }
  }

  private buildCoins() {
    this.level.coins.forEach((spawn, index) => {
      let coin = this.coinPool.find((item) => !item.active);
      if (!coin) {
        coin = this.add.image(0, 0, "coin-1").setDepth(5);
        this.coinPool.push(coin);
      }
      this.tweens.killTweensOf(coin);
      const x = spawn.col * TILE_SIZE + TILE_SIZE / 2;
      const y = spawn.row * TILE_SIZE + TILE_SIZE / 2;
      coin
        .setActive(true)
        .setVisible(true)
        .setAlpha(1)
        .setTexture("coin-1")
        .setPosition(x, y)
        .setData("baseY", y)
        .setData("phase", index % 4);
    });
  }

  private buildEnemies() {
    for (const spawn of this.level.enemies) {
      const kind = spawn.kind;
      const speed = ENEMY[kind].speed;
      let sprite = this.enemyPool.find(
        (item) => !item.active || item.getData("stomped"),
      );
      if (!sprite) {
        sprite = this.enemyGroup.create(
          0,
          0,
          `enemy-${kind}-1`,
        ) as Phaser.Physics.Arcade.Sprite;
        this.enemyPool.push(sprite);
      }
      this.tweens.killTweensOf(sprite);
      sprite.setTexture(`enemy-${kind}-1`);
      const x = spawn.col * TILE_SIZE + TILE_SIZE / 2;
      const y = spawn.row * TILE_SIZE + TILE_SIZE - ENEMY[kind].height / 2;
      sprite.enableBody(true, x, y, true, true);
      const body = sprite.body as Phaser.Physics.Arcade.Body;
      body.setSize(20, 22, false);
      body.setOffset(2, 2);
      body.setAllowGravity(true);
      sprite.setCollideWorldBounds(true);
      sprite.setAlpha(1).setDepth(5);
      sprite.setData("kind", kind);
      sprite.setData("speed", speed);
      sprite.setData("dir", spawn.col % 2 === 0 ? 1 : -1);
      sprite.setData("stomped", false);
      sprite.setData("frame", 1);
      sprite.setData("animAt", 0);
      sprite.setVelocity(0, 0);
    }
  }

  private buildFlag() {
    const flag = this.level.flag;
    const fx = flag.col * TILE_SIZE + TILE_SIZE / 2;
    const topY = flag.topRow * TILE_SIZE;
    const bottomY = (flag.baseRow + 1) * TILE_SIZE;
    this.add.image(fx, (topY + bottomY) / 2, "flag-pole").setDepth(4);
    this.flagCloth = this.add
      .image(fx + 2, topY + 28, "flag-cloth")
      .setOrigin(0, 0.5)
      .setDepth(4);
  }

  private buildBackground() {
    const theme = this.level.theme;
    const width = this.level.width * TILE_SIZE + 256;
    const addLayer = (
      key: string,
      y: number,
      h: number,
      scroll: number,
      depth: number,
    ) => {
      const layer = this.add
        .tileSprite(0, y, width, h, key)
        .setOrigin(0, 0)
        .setScrollFactor(scroll, 0)
        .setDepth(depth);
      this.bgLayers.push(layer);
    };
    if (theme === "grass") {
      addLayer("bg-clouds", 40, 64, 0.1, -30);
      addLayer("bg-hills-grass", WORLD_HEIGHT - 144, 144, 0.3, -20);
    } else if (theme === "cave") {
      addLayer("bg-rocks-cave", WORLD_HEIGHT - 192, 192, 0.3, -20);
      addLayer("bg-crystals-cave", WORLD_HEIGHT - 96, 96, 0.55, -19);
    } else {
      addLayer("bg-wall-castle", 0, WORLD_HEIGHT, 0.25, -21);
      addLayer("bg-pillars-castle", WORLD_HEIGHT - 176, 176, 0.5, -20);
    }
  }

  private applyCamera() {
    const cam = this.cameras.main;
    const width = this.scale.width;
    const height = this.scale.height;
    const aspect = width / Math.max(1, height);
    // Pick how many tiles are visible horizontally so the hero stays readable
    // on portrait phones while wide screens stay panoramic.
    const targetCols = aspect < 0.75 ? 11 : aspect < 1.2 ? 15 : 28;
    const zoom = Phaser.Math.Clamp(width / (TILE_SIZE * targetCols), 0.85, 3);
    // Keep the ground lane above the footer / virtual pad overlays and inside
    // the HUD-safe area, letting the sky absorb any extra vertical space.
    const safeBottom = Math.min(150, Math.round(height * 0.18));
    const bottomY = height - safeBottom;
    const viewHeight = height / zoom;
    const scrollY = WORLD_HEIGHT - bottomY / zoom;
    cam.setZoom(zoom);
    cam.setBackgroundColor(THEME_STYLE[this.level.theme].sky);
    cam.setBounds(
      0,
      scrollY,
      this.level.width * TILE_SIZE,
      viewHeight,
    );
    if (this.player) cam.startFollow(this.player, true, 0.16, 0.2);
  }

  private handleResize() {
    if (this.level) this.applyCamera();
  }

  // -- helpers ---------------------------------------------------------------

  private schedule(delay: number, fn: () => void) {
    const timer = this.time.delayedCall(delay, () => {
      this.timers = this.timers.filter((item) => item !== timer);
      fn();
    });
    this.timers.push(timer);
  }

  private cancelTimers() {
    for (const timer of this.timers) timer.remove(false);
    this.timers = [];
  }

  private isSolidCell(col: number, row: number): boolean {
    return isSolidChar(tileAt(this.liveLevel, col, row));
  }

  private addCoins(count: number) {
    this.coins += count;
  }

  private emitHud(message?: string) {
    if (message !== undefined) this.currentMessage = message;
    const timeLeft = Math.ceil(this.remainingMs / 1000);
    const key = `${this.levelIndex}|${this.coins}|${this.lives}|${timeLeft}|${this.currentMessage}|${this.state === "ready"}`;
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.callbacks.onProgress({
      levelIndex: this.levelIndex,
      levelCount: LEVELS.length,
      levelId: this.level.id,
      levelName: this.level.name,
      coins: this.coins,
      lives: this.lives,
      maxLives: GAME_RULES.startingLives,
      timeLeft,
      message: this.currentMessage,
    });
  }

  private popCoin(x: number, y: number) {
    let pop = this.popPool.find((item) => !item.active);
    if (!pop) {
      pop = this.add.image(0, 0, "coin-1").setDepth(8);
      this.popPool.push(pop);
    }
    this.tweens.killTweensOf(pop);
    pop
      .setActive(true)
      .setVisible(true)
      .setAlpha(1)
      .setScale(0.8)
      .setPosition(x, y);
    this.tweens.add({
      targets: pop,
      y: y - 26,
      alpha: 0,
      duration: 300,
      ease: "Quad.easeOut",
      onComplete: () => {
        pop?.setActive(false).setVisible(false);
      },
    });
  }

  private releaseEnemy(enemy: Phaser.Physics.Arcade.Sprite) {
    this.tweens.killTweensOf(enemy);
    const body = enemy.body as Phaser.Physics.Arcade.Body | null;
    if (body?.enable) {
      enemy.disableBody(true, true);
    } else {
      enemy.setActive(false).setVisible(false);
    }
    enemy.setData("stomped", false);
  }

  // -- input -----------------------------------------------------------------

  private bindKeyboard() {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = KEY_ACTIONS[event.code];
      if (!action) return;
      if (
        event.code === "Space" ||
        event.code === "ArrowUp" ||
        event.code === "ArrowLeft" ||
        event.code === "ArrowRight"
      ) {
        event.preventDefault();
      }
      if (event.repeat) return;
      this.audio.unlock();
      this.setInput(action, true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const action = KEY_ACTIONS[event.code];
      if (!action) return;
      this.setInput(action, false);
    };
    const onBlur = () => this.resetInputs();
    const onVisibility = () => {
      if (document.hidden) this.resetInputs();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    this.detachers.push(() => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    });
  }

  private handleShutdown() {
    this.cancelTimers();
    this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
    for (const detach of this.detachers) detach();
    this.detachers = [];
    this.audio.dispose();
  }

  // -- collisions ------------------------------------------------------------

  private handlePlayerTile = (object1: unknown, object2: unknown) => {
    if (this.state !== "playing") return;
    const tile = object2 as Phaser.Physics.Arcade.Image;
    if (!tile?.body) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.up && !body.touching.up) return;
    const col = Math.round((tile.x - TILE_SIZE / 2) / TILE_SIZE);
    const row = Math.round((tile.y - TILE_SIZE / 2) / TILE_SIZE);
    this.bumpTile(col, row);
  };

  private bumpTile(col: number, row: number) {
    const ch = tileAt(this.liveLevel, col, row);
    if (ch !== TILE.QUESTION && ch !== TILE.BRICK) return;
    const tile = this.tileSprites.get(`${col},${row}`);
    if (!tile) return;
    const rows = withTile(this.liveLevel, col, row, TILE.USED);
    this.liveLevel = { ...this.liveLevel, rows };
    tile.setTexture("used");
    this.tweens.add({
      targets: tile,
      y: tile.y - 7,
      duration: 70,
      yoyo: true,
      ease: "Quad.easeOut",
    });
    this.addCoins(1);
    this.popCoin(col * TILE_SIZE + TILE_SIZE / 2, row * TILE_SIZE + 8);
    this.audio.play("bump");
    this.audio.play("coin");
  }

  private handlePlayerEnemy = (_playerObj: unknown, enemyObj: unknown) => {
    if (this.state !== "playing") return;
    const enemy = enemyObj as Phaser.Physics.Arcade.Sprite;
    if (!enemy.active || enemy.getData("stomped")) return;
    const eb = enemy.body as Phaser.Physics.Arcade.Body;
    if (!eb.enable) return;
    const pb = this.player.body as Phaser.Physics.Arcade.Body;
    const stomping = pb.velocity.y > 20 && pb.bottom <= eb.top + 20;
    if (stomping) {
      this.stompEnemy(enemy);
    } else if (this.time.now >= this.spawnInvulnUntil) {
      this.die("enemy");
    }
  };

  private stompEnemy(enemy: Phaser.Physics.Arcade.Sprite) {
    const kind = enemy.getData("kind") as EnemyKind;
    const eb = enemy.body as Phaser.Physics.Arcade.Body;
    enemy.setData("stomped", true);
    eb.enable = false;
    eb.setVelocity(0, 0);
    enemy.setTexture(`enemy-${kind}-squash`);
    enemy.setAlpha(1);
    this.stomps += 1;
    const pb = this.player.body as Phaser.Physics.Arcade.Body;
    pb.velocity.y = this.inputState.jump
      ? PHYSICS.stompBounceHeld
      : PHYSICS.stompBounce;
    this.jumpBufferedAt = -1e9;
    this.audio.play("stomp");
    this.tweens.add({
      targets: enemy,
      alpha: 0,
      duration: 260,
      delay: 140,
      onComplete: () => {
        enemy.setActive(false).setVisible(false);
        enemy.setData("stomped", false);
      },
    });
  }

  // -- per-frame logic -------------------------------------------------------

  update(time: number, _delta: number) {
    const delta = Math.min(Math.max(_delta, 0), 50);
    this.animate(time, delta);
    if (this.state !== "playing") return;

    this.remainingMs = Math.max(0, this.remainingMs - delta);
    if (this.remainingMs <= 0) {
      this.die("timeout");
      this.emitHud();
      return;
    }

    this.updatePlayer(time, delta);
    this.updateEnemies(time);
    if (this.state === "playing") {
      this.updateCoins();
      this.checkFlag();
      if (this.state === "playing" && this.player.y > WORLD_HEIGHT + 48) {
        this.die("pit");
      }
    }
    this.emitHud();
  }

  private animate(time: number, _delta: number) {
    if (!this.player) return;
    if (this.state === "playing" || this.state === "clearing") {
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      let frame = "hero-idle";
      if (this.state === "clearing") {
        frame = "hero-jump";
      } else if (!(body.blocked.down || body.touching.down)) {
        frame = "hero-jump";
      } else if (Math.abs(body.velocity.x) > 24) {
        frame =
          Math.floor(time / 110) % 2 === 0 ? "hero-run1" : "hero-run2";
      }
      if (this.player.texture.key !== frame) this.player.setTexture(frame);
    }

    for (const enemy of this.enemyPool) {
      if (!enemy.active || enemy.getData("stomped")) continue;
      const nextAt = enemy.getData("animAt") as number;
      if (time >= nextAt) {
        const frame = (enemy.getData("frame") as number) === 1 ? 2 : 1;
        enemy.setData("frame", frame);
        enemy.setData("animAt", time + 160);
        const kind = enemy.getData("kind") as EnemyKind;
        enemy.setTexture(`enemy-${kind}-${frame}`);
      }
    }

    for (const coin of this.coinPool) {
      if (!coin.active) continue;
      const phase = coin.getData("phase") as number;
      const baseY = coin.getData("baseY") as number;
      const frame = COIN_FRAMES[Math.floor(time / 110 + phase) % COIN_FRAMES.length];
      if (coin.texture.key !== frame) coin.setTexture(frame);
      coin.y = baseY + Math.sin((time + phase * 320) / 240) * 3;
    }
  }

  private updatePlayer(time: number, delta: number) {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const onGround = body.blocked.down || body.touching.down;
    if (onGround) this.lastGroundedAt = time;

    const dt = delta / 1000;
    const dir =
      (this.inputState.right ? 1 : 0) - (this.inputState.left ? 1 : 0);
    if (dir !== 0) {
      const accel = (onGround ? PHYSICS.accelGround : PHYSICS.accelAir) * dt;
      const next = Phaser.Math.Clamp(
        body.velocity.x + dir * accel,
        -PHYSICS.moveSpeed,
        PHYSICS.moveSpeed,
      );
      body.velocity.x = next;
      this.player.setFlipX(dir < 0);
    } else {
      const drag = (onGround ? PHYSICS.dragGround : PHYSICS.dragAir) * dt;
      if (Math.abs(body.velocity.x) <= drag) body.velocity.x = 0;
      else body.velocity.x -= Math.sign(body.velocity.x) * drag;
    }

    const jumpDown = this.inputState.jump;
    if (jumpDown && !this.prevJump) this.jumpBufferedAt = time;
    this.prevJump = jumpDown;

    const buffered = time - this.jumpBufferedAt <= PHYSICS.jumpBufferMs;
    const coyote = time - this.lastGroundedAt <= PHYSICS.coyoteMs;
    if (buffered && coyote && body.velocity.y >= -1) {
      body.velocity.y = PHYSICS.jumpVelocity;
      this.jumpBufferedAt = -1e9;
      this.lastGroundedAt = -1e9;
      this.audio.play("jump");
    }
    if (!jumpDown && body.velocity.y < PHYSICS.jumpCutVelocity) {
      body.velocity.y = PHYSICS.jumpCutVelocity;
    }
    if (body.velocity.y > PHYSICS.maxFallSpeed) {
      body.velocity.y = PHYSICS.maxFallSpeed;
    }
  }

  private updateEnemies(time: number) {
    for (const enemy of this.enemyPool) {
      if (!enemy.active || enemy.getData("stomped")) continue;
      const eb = enemy.body as Phaser.Physics.Arcade.Body;
      if (!eb.enable) continue;
      let dir = enemy.getData("dir") as number;
      if (eb.blocked.left) dir = 1;
      else if (eb.blocked.right) dir = -1;
      if (eb.blocked.down) {
        const aheadX = enemy.x + dir * 16;
        const feetRow = Math.floor((eb.bottom - 2) / TILE_SIZE);
        const aheadCol = Math.floor(aheadX / TILE_SIZE);
        if (!this.isSolidCell(aheadCol, feetRow + 1)) dir = -dir;
      }
      enemy.setData("dir", dir);
      const speed = enemy.getData("speed") as number;
      enemy.setVelocityX(dir * speed);
      enemy.setFlipX(dir > 0);
      if (enemy.y > WORLD_HEIGHT + 140) this.releaseEnemy(enemy);
    }
    void time;
  }

  private updateCoins() {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const cx = (body.left + body.right) / 2;
    const cy = (body.top + body.bottom) / 2;
    for (const coin of this.coinPool) {
      if (!coin.active) continue;
      if (
        Math.abs(coin.x - cx) <= PLAYER.bodyWidth / 2 + COIN.size / 2 + 2 &&
        Math.abs(coin.y - cy) <= PLAYER.bodyHeight / 2 + COIN.size / 2 + 2
      ) {
        coin.setActive(false).setVisible(false);
        this.addCoins(1);
        this.popCoin(coin.x, coin.y - 4);
        this.audio.play("coin");
      }
    }
  }

  private checkFlag() {
    const flagX = this.level.flag.col * TILE_SIZE + TILE_SIZE / 2;
    if (this.player.x + 10 >= flagX) this.startClear();
  }

  // -- death / clear / finish -----------------------------------------------

  private die(reason: "enemy" | "pit" | "timeout") {
    if (this.state !== "playing") return;
    this.state = "dying";
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocityX(0);
    if (reason !== "pit") body.setVelocityY(-340);
    this.lives = Math.max(0, this.lives - 1);
    const reasonText =
      reason === "enemy"
        ? "被敌人碰到了！"
        : reason === "pit"
          ? "掉进坑里了！"
          : "时间耗尽！";
    const tail = this.lives > 0 ? `还剩 ${this.lives} 条命` : "生命耗尽";
    this.emitHud(`${reasonText}${tail}`);
    this.player.setTint(0xff8080);
    this.audio.play("die");
    this.schedule(950, () => {
      if (this.state !== "dying") return;
      if (this.lives <= 0) this.finish(false);
      else this.startLevel(false);
    });
  }

  private startClear() {
    if (this.state !== "playing") return;
    this.state = "clearing";
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const flagX = this.level.flag.col * TILE_SIZE + TILE_SIZE / 2;
    const groundY = (this.level.flag.baseRow + 1) * TILE_SIZE;
    body.reset(flagX - 12, groundY - PLAYER.height / 2);
    body.setVelocity(0, 0);
    const bonus = Math.ceil(this.remainingMs / 1000);
    this.timeBonusSeconds += bonus;
    this.emitHud(`过关！剩余时间奖励 +${bonus} 秒`);
    this.audio.play("clear");
    if (this.flagCloth) {
      this.tweens.add({
        targets: this.flagCloth,
        y: groundY - 16,
        duration: 700,
        ease: "Sine.easeInOut",
      });
    }
    this.player.setFlipX(false);
    this.schedule(1100, () => {
      if (this.state !== "clearing") return;
      if (this.levelIndex + 1 >= LEVELS.length) {
        this.finish(true);
      } else {
        this.levelIndex += 1;
        this.startLevel(false);
      }
    });
  }

  private finish(cleared: boolean) {
    if (this.state === "over") return;
    this.state = "over";
    this.cancelTimers();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    const durationMS = Math.max(0, Math.round(performance.now() - this.startedAt));
    const score = computeRunScore({
      coins: this.coins,
      timeBonusSeconds: this.timeBonusSeconds,
      cleared,
    });
    this.lastResult = {
      score,
      durationMS,
      coins: this.coins,
      cleared,
      lives: this.lives,
    };
    this.emitHud(cleared ? "通关成功！" : "冒险结束");
    this.callbacks.onFinish(this.lastResult);
  }
}

// ---------------------------------------------------------------------------
// Public game wrapper: Phaser.Game + HTML virtual pad + automation hook
// ---------------------------------------------------------------------------

export class PlatformerGame {
  private readonly game: Phaser.Game;
  private readonly scene: PlatformerScene;
  private readonly controls: HTMLDivElement;
  private readonly cleanups: Array<() => void> = [];

  constructor(parent: HTMLElement, callbacks: PlatformerCallbacks) {
    this.scene = new PlatformerScene(callbacks);
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: Math.max(1, parent.clientWidth),
      height: Math.max(1, parent.clientHeight),
      backgroundColor: "#5c94fc",
      scene: [this.scene],
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
      },
      render: { antialias: false, pixelArt: true, roundPixels: true },
      physics: {
        default: "arcade",
        arcade: {
          gravity: { x: 0, y: PHYSICS.gravityY },
          debug: false,
        },
      },
      audio: { noAudio: true },
    });

    this.controls = document.createElement("div");
    this.controls.className = "pad-controls";
    const movePad = document.createElement("div");
    movePad.className = "pad-group";
    const left = this.makeButton("◀", "向左移动", "pad-left", "left");
    const right = this.makeButton("▶", "向右移动", "pad-right", "right");
    const jump = this.makeButton("跳", "跳跃", "pad-jump", "jump");
    movePad.append(left, right);
    this.controls.append(movePad, jump);
    parent.append(this.controls);

    const onBlur = () => {
      for (const button of this.controls.querySelectorAll(".pad-button")) {
        button.classList.remove("is-pressed");
      }
      this.scene.resetInputs();
    };
    window.addEventListener("blur", onBlur);
    this.cleanups.push(() => window.removeEventListener("blur", onBlur));

    (window as unknown as { __platformer?: unknown }).__platformer = {
      snapshot: () => this.scene.snapshot(),
      setInput: (action: Action, pressed: boolean) =>
        this.scene.setInput(action, pressed),
      warpTo: (col: number) => this.scene.warpTo(col),
      warpToGoal: () => this.scene.warpToGoal(),
      setTimeLeft: (seconds: number) => this.scene.setTimeLeft(seconds),
      resetInputs: () => this.scene.resetInputs(),
    };
  }

  private makeButton(
    label: string,
    aria: string,
    className: string,
    action: Action,
  ): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `pad-button ${className}`;
    button.textContent = label;
    button.setAttribute("aria-label", aria);
    const press = (event: PointerEvent) => {
      event.preventDefault();
      button.classList.add("is-pressed");
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is optional.
      }
      this.scene.unlockAudio();
      this.scene.setInput(action, true);
    };
    const release = () => {
      if (!button.classList.contains("is-pressed")) return;
      button.classList.remove("is-pressed");
      this.scene.setInput(action, false);
    };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
    return button;
  }

  begin() {
    this.scene.unlockAudio();
    this.scene.begin();
  }

  destroy() {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    for (const button of this.controls.querySelectorAll(".pad-button")) {
      button.classList.remove("is-pressed");
    }
    this.controls.remove();
    const holder = window as unknown as { __platformer?: unknown };
    delete holder.__platformer;
    this.game.destroy(true);
  }
}
