import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { subprocessEnv } from "../src/infrastructure/subprocess-env.mjs";

test("media subprocesses receive runtime paths without application credentials", () => {
  const source = {
    ...process.env,
    Gemini_Api_Key: "test-only",
    ELEVENLABS_API_KEY: "test-only",
    BETTER_AUTH_SECRET: "test-only",
    MONGODB_URI: "test-only",
    STITCH_API_KEY: "test-only",
    NODE_OPTIONS: "test-only",
    OPENFLOW_ALIGNMENT_TEXT: "test-only",
  };
  assert.deepEqual(subprocessEnv({ Path: "search-path", SystemRoot: "windows-root", TMP: undefined }), {
    Path: "search-path", SystemRoot: "windows-root", NODE_ENV: "production",
  });
  const child = execFileSync(process.execPath, ["-p", "JSON.stringify(Object.keys(process.env))"], {
    env: subprocessEnv(source), encoding: "utf8", windowsHide: true,
  });
  const names = JSON.parse(child).map(name => name.toUpperCase());
  for (const name of ["GEMINI_API_KEY", "ELEVENLABS_API_KEY", "BETTER_AUTH_SECRET", "MONGODB_URI",
    "STITCH_API_KEY", "NODE_OPTIONS", "OPENFLOW_ALIGNMENT_TEXT"]) {
    assert.ok(!names.includes(name), `${name} reached a media subprocess`);
  }
});
