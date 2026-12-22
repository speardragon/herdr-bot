import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { installShim, shimScript, windowsShimScripts } from "../src/shim.ts";
import { makeTempHome } from "../../core/test/helpers/temp-home.ts";

test("shim pins HERDR_BOT_HOME and execs node on the CLI entry with all arguments", () => {
  assert.equal(
    shimScript("/usr/local/bin/node", "/repo/cli/src/main.ts", "/home/herdr-bot", { platform: "darwin" }),
    "#!/bin/sh\nexport HERDR_BOT_HOME='/home/herdr-bot'\nexec '/usr/local/bin/node' '/repo/cli/src/main.ts' \"$@\"\n",
  );
});

test("shim single-quote-escapes paths so spaces, $, and embedded quotes survive unmolested", () => {
  const script = shimScript("/Applications/My App.app/Contents/MacOS/node", "/repo/cli/src/main.ts", "/Users/ray/it's mine", { platform: "darwin" });
  assert.match(script, /^#!\/bin\/sh\n/);
  assert.match(script, /export HERDR_BOT_HOME='\/Users\/ray\/it'\\''s mine'\n/);
  assert.match(script, /exec '\/Applications\/My App\.app\/Contents\/MacOS\/node' '\/repo\/cli\/src\/main\.ts' "\$@"\n$/);
});

test("the electronRunAsNode option prefixes the exec line so a compiled CLI can run under Electron-as-node", () => {
  const script = shimScript("/Applications/herdr-bot.app/Contents/MacOS/herdr-bot", "/Applications/herdr-bot.app/Contents/Resources/app/dist/cli/src/main.js", "/home/herdr-bot", { electronRunAsNode: true, platform: "darwin" });
  assert.equal(
    script,
    "#!/bin/sh\nexport HERDR_BOT_HOME='/home/herdr-bot'\nELECTRON_RUN_AS_NODE=1 exec '/Applications/herdr-bot.app/Contents/MacOS/herdr-bot' '/Applications/herdr-bot.app/Contents/Resources/app/dist/cli/src/main.js' \"$@\"\n",
  );
});

test("installShim writes an executable at <home>/bin/herdr-bot", () => {
  const temp = makeTempHome();
  try {
    const path = installShim(temp.home, "/usr/local/bin/node", "/repo/cli/src/main.ts", { platform: "darwin" });
    assert.equal(path, join(temp.home, "bin", "herdr-bot"));
    const contents = readFileSync(path, "utf8");
    assert.match(contents, /exec '\/usr\/local\/bin\/node'/);
    assert.ok(contents.includes(`export HERDR_BOT_HOME='${temp.home}'`));
    if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o111, 0o111);
  } finally {
    temp.cleanup();
  }
});

test("installShim skips the write (and the chmod) when the content would be unchanged", () => {
  const temp = makeTempHome();
  try {
    const path = installShim(temp.home, "/usr/local/bin/node", "/repo/cli/src/main.ts", { platform: "darwin" });
    chmodSync(path, 0o644); // simulate permission drift after the first install
    installShim(temp.home, "/usr/local/bin/node", "/repo/cli/src/main.ts", { platform: "darwin" });
    if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o644, "identical content must not be rewritten (or rechmod'd)");
  } finally {
    temp.cleanup();
  }
});

test("installShim rewrites (and fixes permissions) when the content actually changes", () => {
  const temp = makeTempHome();
  try {
    const path = installShim(temp.home, "/usr/local/bin/node", "/repo/cli/src/main.ts", { platform: "darwin" });
    chmodSync(path, 0o644);
    installShim(temp.home, "/usr/local/bin/node-v2", "/repo/cli/src/main.ts", { platform: "darwin" });
    assert.match(readFileSync(path, "utf8"), /node-v2/);
    if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o111, 0o111);
  } finally {
    temp.cleanup();
  }
});

test("Windows shim uses PowerShell and preserves the native entry point", () => {
  const scripts = windowsShimScripts("C:\\Program Files\\nodejs\\node.exe", "C:\\app\\main.js", "C:\\Users\\ray\\bot's home");
  assert.match(scripts.cmd, /powershell\.exe -NoProfile -ExecutionPolicy Bypass/);
  assert.match(scripts.ps1, /C:\\Users\\ray\\bot''s home/);
  assert.match(scripts.ps1, /@args/);
});

test("installShim writes both Windows launchers", () => {
  const temp = makeTempHome();
  try {
    const path = installShim(temp.home, "C:\\node.exe", "C:\\main.js", { platform: "win32" });
    assert.equal(path, join(temp.home, "bin", "herdr-bot.cmd"));
    assert.match(readFileSync(path, "utf8"), /powershell\.exe/);
    assert.match(readFileSync(join(temp.home, "bin", "herdr-bot.ps1"), "utf8"), /HERDR_BOT_HOME/);
  } finally {
    temp.cleanup();
  }
});
