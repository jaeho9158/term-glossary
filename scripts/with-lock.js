// 사용: node scripts/with-lock.js <명령...>
// 전체를 훑는 무거운 스크립트(site-cleanup, 인덱스·사이트맵 재생성, 테스트)가 동시에 돌며 파일을 덮어쓰거나
// 메모리가 모자라 죽는 일을 막는다. 워크트리가 달라도 같은 잠금 파일을 쓰므로 한 번에 하나만 돈다.
// 자식 프로세스에는 힙 상한 8GB를 준다. shortcut: 잠금은 대기 폴링(2초), 큐 순서는 보장하지 않는다.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const LOCK = path.join(os.tmpdir(), "glossary-build.lock");
const cmd = process.argv.slice(2);
if (!cmd.length) { console.error("사용: node scripts/with-lock.js <명령...>"); process.exit(2); }

function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } }

async function acquire() {
  for (let waited = false; ; ) {
    try { fs.writeFileSync(LOCK, String(process.pid), { flag: "wx" }); return; } catch (e) { if (e.code !== "EEXIST") throw e; }
    let owner = NaN;
    try { owner = Number(fs.readFileSync(LOCK, "utf8")); } catch (e) { continue; }
    if (!alive(owner)) { try { fs.unlinkSync(LOCK); } catch (e) { /* 다른 쪽이 먼저 지움 */ } continue; }
    if (!waited) { console.error(`다른 작업(pid ${owner})이 도는 중이라 기다린다`); waited = true; }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

(async () => {
  await acquire();
  const release = () => { try { if (Number(fs.readFileSync(LOCK, "utf8")) === process.pid) fs.unlinkSync(LOCK); } catch (e) { /* 이미 없음 */ } };
  process.on("exit", release);
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130));
  const env = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --max-old-space-size=8192`.trim() };
  const child = spawn(cmd[0], cmd.slice(1), { stdio: "inherit", env });
  child.on("exit", (code) => process.exit(code === null ? 1 : code));
})();
