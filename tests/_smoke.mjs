import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const DIST = path.resolve("dist");
const ORIGIN = "http://game.local";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const browser = await puppeteer.launch({
  executablePath:
    "/opt/game-agent/browsers/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell",
  headless: "shell",
  pipe: true,
  protocolTimeout: 30000,
  timeout: 30000,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-zygote"],
});

const viewport = process.argv[2] === "desktop"
  ? { width: 1280, height: 720, deviceScaleFactor: 1 }
  : { width: 390, height: 844, deviceScaleFactor: 2 };
const tag = process.argv[2] || "mobile";
const screenshots = process.argv.includes("--shots");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
  if (!ok) failures += 1;
}

try {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("PAGEERROR", e.message);
  });
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !m.text().includes("favicon") &&
      !m.text().includes("AudioContext") &&
      !m.text().includes("404 (Not Found)")
    ) {
      errors.push(m.text());
      console.log("CONSOLE", m.text());
    }
  });
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.origin !== ORIGIN) return void req.abort();
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const file = path.join(DIST, rel);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return void req.respond({ status: 404, body: "not found" });
    }
    req.respond({
      status: 200,
      contentType: MIME[path.extname(file)] || "application/octet-stream",
      body: fs.readFileSync(file),
    });
  });

  const snap = () => page.evaluate(() => window.__platformer?.snapshot() ?? null);
  async function waitSnap(pred, timeout = 8000, label = "state") {
    const deadline = Date.now() + timeout;
    let last = null;
    while (Date.now() < deadline) {
      last = await snap();
      if (last && pred(last)) return last;
      await sleep(35);
    }
    throw new Error(`${label} timed out: ${JSON.stringify(last)}`);
  }

  await page.goto(`${ORIGIN}/?preview=1`, { waitUntil: "networkidle0", timeout: 30000 });
  await page.waitForSelector("#entry-view:not([hidden])", { timeout: 15000 });
  check("entry screen first", true, await page.evaluate(() => document.querySelector("#activity-title")?.textContent));
  await page.click("#guest-button");
  await page.waitForSelector("#game canvas", { visible: true, timeout: 20000 });
  await page.waitForFunction(() => window.__platformer && !document.querySelector("#start-game").disabled, { timeout: 20000 });
  await sleep(300);

  const rects = await page.evaluate(() => {
    const c = document.querySelector("#game canvas").getBoundingClientRect();
    const v = document.querySelector("#game-view").getBoundingClientRect();
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    return {
      vp: [innerWidth, innerHeight],
      view: box("#game-view"),
      canvas: box("#game canvas"),
      padLeft: box(".pad-group"),
      jump: box(".pad-jump"),
      status: box("#game-status"),
      save: box("#save-status"),
      scrollW: document.documentElement.scrollWidth,
    };
  });
  const overlaps = (a, b) =>
    Boolean(a && b && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y);
  const textBlock = (status, save) => {
    if (!status || !save) return status;
    const x = Math.min(status.x, save.x);
    const y = Math.min(status.y, save.y);
    return { x, y, w: Math.max(status.right, save.right) - x, h: Math.max(status.bottom, save.bottom) - y, right: Math.max(status.right, save.right), bottom: Math.max(status.bottom, save.bottom) };
  };
  check(
    "canvas fills viewport",
    rects.canvas.x === 0 && rects.canvas.y === 0 && rects.canvas.w === rects.vp[0] && rects.canvas.h === rects.vp[1],
    JSON.stringify(rects.canvas) + " vp " + JSON.stringify(rects.vp),
  );
  check(
    "status text does not overlap virtual pad buttons",
    !overlaps(textBlock(rects.status, rects.save), rects.padLeft) && !overlaps(textBlock(rects.status, rects.save), rects.jump),
    `status=${JSON.stringify(rects.status)} save=${JSON.stringify(rects.save)} padLeft=${JSON.stringify(rects.padLeft)} jump=${JSON.stringify(rects.jump)}`,
  );
  check("no horizontal overflow", rects.scrollW <= rects.vp[0], `${rects.scrollW} <= ${rects.vp[0]}`);

  await page.click("#start-game");
  const started = await waitSnap((s) => s.state === "playing" && s.levelIndex === 0, 5000, "start");
  check("start playing level 1-1", started.levelId === "1-1" && started.lives === 3 && started.timeLeft === 99, JSON.stringify({ id: started.levelId, lives: started.lives, time: started.timeLeft }));
  if (screenshots) await page.screenshot({ path: `/tmp/${tag}-play.png` });

  // Real keyboard jump
  await page.keyboard.down("Space");
  const jumping = await waitSnap((s) => s.state === "playing" && s.player.vy < -100 && s.player.y < started.player.y - 16, 4000, "jump");
  await page.keyboard.up("Space");
  check("keyboard jump lifts hero", jumping.player.vy < -100, JSON.stringify(jumping.player));
  // Release early -> jump cut should cap upward speed
  const landed = await waitSnap((s) => s.state === "playing" && s.player.onGround, 4000, "land");
  check("hero lands after jump", landed.player.onGround, JSON.stringify(landed.player));

  // Real keyboard run collecting coins
  await page.keyboard.down("ArrowRight");
  const moved = await waitSnap((s) => s.coins >= 2 || s.state !== "playing", 8000, "coins");
  await page.keyboard.up("ArrowRight");
  check("keyboard run collects coins", moved.coins >= 2 && moved.state === "playing", `coins=${moved.coins} x=${moved.player.x.toFixed(1)}`);

  // Blur resets keys
  await page.keyboard.down("ArrowRight");
  await sleep(80);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await sleep(140);
  const afterBlur = await snap();
  check("blur resets held input", Math.abs(afterBlur.player.vx) < 5, `vx=${afterBlur.player.vx}`);
  await page.keyboard.up("ArrowRight");

  // Question block bump adds a coin
  const coinsBeforeBump = (await snap()).coins;
  await page.evaluate(() => window.__platformer.warpTo(9));
  await sleep(120);
  await page.evaluate(() => window.__platformer.setInput("jump", true));
  await sleep(420);
  await page.evaluate(() => window.__platformer.setInput("jump", false));
  const bumped = await waitSnap((s) => s.coins > coinsBeforeBump && s.player.onGround && s.state === "playing", 4000, "block bump");
  check("jumping into question block yields a coin", bumped.coins === coinsBeforeBump + 1, `coins=${bumped.coins}`);

  // Stomp autopilot: hover near the enemy, jump when it closes in, steer
  // onto it while descending, and retry on landing until a stomp registers.
  const pick = (s) => s.enemies.reduce((b, e) => (!b || Math.abs(e.x - s.player.x) < Math.abs(b.x - s.player.x) ? e : b), null);
  const stompNearest = async (before) => {
    const target = pick(before);
    if (!target) return false;
    await page.evaluate((col) => window.__platformer.warpTo(col), Math.max(2, Math.floor(target.x / 32) - 4));
    await sleep(100);
    let jump = false;
    let lastKey = "";
    const hold = async (j, dir) => {
      const key = `${j}|${dir}`;
      if (key === lastKey) return;
      lastKey = key;
      await page.evaluate(({ j, dir }) => {
        window.__platformer.setInput("jump", j);
        window.__platformer.setInput("right", dir === "right");
        window.__platformer.setInput("left", dir === "left");
      }, { j, dir });
    };
    const deadline = Date.now() + 9000;
    while (Date.now() < deadline) {
      const s = await snap();
      if (!s || s.state !== "playing") break;
      if (s.stomps > before.stomps) { await hold(false, "none"); return true; }
      const e = pick(s);
      if (!e) break;
      const dx = e.x - s.player.x;
      const abs = Math.abs(dx);
      let dir = "none";
      if (s.player.onGround) {
        if (abs <= 44) {
          if (jump) {
            // release for one tick so the next press is a fresh edge
            jump = false;
          } else {
            jump = true;
          }
        } else {
          jump = false;
          dir = abs > 56 ? (dx > 0 ? "right" : "left") : "none";
        }
      } else {
        const vxTarget = Math.max(-185, Math.min(185, dx * 16));
        const err = vxTarget - s.player.vx;
        dir = err > 25 ? "right" : err < -25 ? "left" : "none";
        jump = s.player.vy <= 0;
      }
      await hold(jump, dir);
      await sleep(16);
    }
    await hold(false, "none");
    return false;
  };
  const beforeStomp = await snap();
  const stomped = await stompNearest(beforeStomp);
  check("stomping enemy from above", stomped, JSON.stringify({ stomps: (await snap()).stomps, state: (await snap()).state }));
  const afterStomp = await waitSnap((s) => s.state === "playing" && s.player.onGround, 5000, "post-stomp");
  check("enemy removed after stomp", afterStomp.enemies.length < beforeStomp.enemies.length && afterStomp.lives === 3, `enemies=${afterStomp.enemies.length} lives=${afterStomp.lives}`);

  // Pit death -> loses one life and restarts current level
  await page.evaluate(() => window.__platformer.warpTo(27));
  const dyingPit = await waitSnap((s) => s.state === "dying" && s.lives === 2, 5000, "pit dying");
  check("falling into pit costs a life", dyingPit.lives === 2, `lives=${dyingPit.lives}`);
  const afterPit = await waitSnap((s) => s.state === "playing" && s.lives === 2, 5000, "pit restart");
  check(
    "pit death restarts current level at start",
    afterPit.levelIndex === 0 && Math.abs(afterPit.player.x - (3 * 32 + 16)) < 24 && afterPit.timeLeft === 99,
    JSON.stringify({ level: afterPit.levelIndex, x: afterPit.player.x, time: afterPit.timeLeft }),
  );

  // Enemy collision death after spawn invulnerability expires
  await sleep(1600);
  let enemyDied = false;
  const enemyDeadline = Date.now() + 5000;
  while (Date.now() < enemyDeadline) {
    const s = await snap();
    if (s.state !== "playing") break;
    const e = pick(s);
    if (!e) break;
    await page.evaluate((col) => window.__platformer.warpTo(col), Math.floor(e.x / 32));
    await sleep(90);
    const after = await snap();
    if (after.state === "dying" && after.lives === 1) { enemyDied = true; break; }
  }
  check("touching enemy costs a life", enemyDied, JSON.stringify({ state: (await snap()).state, lives: (await snap()).lives }));
  const afterEnemy = await waitSnap((s) => s.state === "playing" && s.lives === 1, 5000, "enemy restart");
  check("enemy death restarts level with remaining lives", afterEnemy.levelIndex === 0 && afterEnemy.lives === 1, `level=${afterEnemy.levelIndex} lives=${afterEnemy.lives}`);

  // Timeout -> last life lost -> game over settlement
  await sleep(1600);
  const beforeTimeout = await snap();
  await page.evaluate(() => window.__platformer.setTimeLeft(0.05));
  await waitSnap((s) => s.state === "dying" && s.lives === 0, 4000, "timeout dying");
  const over = await waitSnap((s) => s.state === "over" && Boolean(s.lastResult), 5000, "timeout over");
  const failScore = over.coins * 10 + over.timeBonusSeconds * 5;
  check(
    "timeout on last life settles as game over without clear bonus",
    over.lastResult.cleared === false && over.lastResult.lives === 0 && over.lastResult.score === failScore,
    JSON.stringify(over.lastResult) + ` expected=${failScore}`,
  );
  await sleep(200);
  const failUi = await page.evaluate(() => ({
    status: document.querySelector("#game-status").innerText,
    save: document.querySelector("#save-status").innerText,
    best: document.querySelector("#best-score").textContent,
    runs: document.querySelector("#completed-runs").textContent,
    btn: document.querySelector("#start-game").innerText,
    disabled: document.querySelector("#start-game").disabled,
    lives: document.querySelector("#round-lives").textContent,
  }));
  check(
    "game over shows settlement and re-enables start",
    failUi.status.includes("冒险结束") &&
      failUi.status.includes(String(over.lastResult.score)) &&
      failUi.save.includes("不保存") &&
      Number(failUi.best) === over.lastResult.score &&
      failUi.runs.trim() === "0 局" &&
      failUi.btn === "再来一局" &&
      failUi.disabled === false,
    JSON.stringify(failUi),
  );
  const endRects = await page.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    return { padLeft: box(".pad-group"), jump: box(".pad-jump"), status: box("#game-status"), save: box("#save-status") };
  });
  check(
    "settlement text stays clear of virtual pad buttons",
    !overlaps(textBlock(endRects.status, endRects.save), endRects.padLeft) &&
      !overlaps(textBlock(endRects.status, endRects.save), endRects.jump),
    JSON.stringify(endRects),
  );
  if (screenshots) await page.screenshot({ path: `/tmp/${tag}-gameover.png` });

  // Restart from settlement
  await page.click("#start-game");
  const restart = await waitSnap((s) => s.state === "playing" && s.levelIndex === 0 && s.timeLeft >= 98, 5000, "restart");
  check("restart begins a fresh run", restart.coins === 0 && restart.lives === 3 && restart.stomps === 0, JSON.stringify({ coins: restart.coins, lives: restart.lives }));

  // Clear all three levels and check scoring / HUD
  for (let level = 0; level < 3; level += 1) {
    await waitSnap((s) => s.levelIndex === level && s.state === "playing", 5000, `level ${level} playing`);
    if (screenshots) await page.screenshot({ path: `/tmp/${tag}-level${level}.png` });
    await page.evaluate(() => {
      window.__platformer.warpToGoal();
      window.__platformer.setInput("right", true);
    });
    await waitSnap((s) => s.state === "clearing" || s.levelIndex !== level || s.state === "over", 6000, `level ${level} clear`);
    await page.evaluate(() => window.__platformer.setInput("right", false));
  }
  const cleared = await waitSnap((s) => s.state === "over" && Boolean(s.lastResult), 8000, "cleared over");
  const expectedClearScore = cleared.coins * 10 + cleared.timeBonusSeconds * 5 + 500;
  check(
    "clearing three levels scores coins + time bonus + clear bonus",
    cleared.lastResult.cleared === true && cleared.lastResult.lives === 3 && cleared.lastResult.score === expectedClearScore && cleared.timeBonusSeconds > 200,
    JSON.stringify(cleared.lastResult) + ` coins=${cleared.coins} bonusSeconds=${cleared.timeBonusSeconds} expected=${expectedClearScore}`,
  );
  await sleep(200);
  const clearUi = await page.evaluate(() => ({
    status: document.querySelector("#game-status").innerText,
    save: document.querySelector("#save-status").innerText,
    best: document.querySelector("#best-score").textContent,
    runs: document.querySelector("#completed-runs").textContent,
    btn: document.querySelector("#start-game").innerText,
    disabled: document.querySelector("#start-game").disabled,
    level: document.querySelector("#round-level").textContent,
  }));
  check(
    "clear settlement updates HUD and keeps guest local only",
    clearUi.status.includes("通关成功") &&
      clearUi.status.includes(String(cleared.lastResult.score)) &&
      clearUi.save.includes("不保存") &&
      Number(clearUi.best) === cleared.lastResult.score &&
      clearUi.runs.trim() === "1 局" &&
      clearUi.btn === "再来一局" &&
      clearUi.disabled === false,
    JSON.stringify(clearUi),
  );
  if (screenshots) await page.screenshot({ path: `/tmp/${tag}-cleared.png` });

  check("no page errors or console errors", errors.length === 0, errors.join(" | "));
  console.log(failures === 0 ? "SMOKE OK" : `SMOKE FAILURES ${failures}`);
} finally {
  await browser.close();
}
process.exitCode = failures === 0 ? 0 : 1;
