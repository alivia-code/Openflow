import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function verifyStoryboardNavigation(binary, base, cookies, projectId, readDraft) {
  const profile = await mkdtemp(resolve(".cache/storyboard-navigation-"));
  const browser = spawn(binary, ["--no-sandbox", "--disable-gpu", "--disable-background-networking", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const closed = new Promise(resolve => browser.once("close", resolve));
  let socket;
  try {
    const devtools = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chromium startup timed out")), 10_000);
      browser.once("error", error => { clearTimeout(timer); reject(error); });
      browser.stderr.setEncoding("utf8").on("data", chunk => {
        const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(chunk)?.[1];
        if (port) { clearTimeout(timer); resolve(`http://127.0.0.1:${port}`); }
      });
    });
    const targets = await (await fetch(devtools + "/json/list")).json();
    socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
    await once(socket, "open");
    let sequence = 0;
    async function send(method, params = {}) {
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error(`${method} timed out`)), 10_000);
        function finish(error, result) {
          clearTimeout(timer);
          socket.removeEventListener("message", receive);
          if (error) reject(error); else resolve(result);
        }
        function receive(event) {
          const message = JSON.parse(event.data);
          if (message.id === id) finish(message.error && new Error(message.error.message), message.result);
        }
        socket.addEventListener("message", receive);
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async function evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      assert.ok(!result.exceptionDetails, result.exceptionDetails?.text);
      return result.result.value;
    }
    async function until(check, message) {
      for (let attempt = 0; attempt < 120; attempt++) {
        if (await check()) return;
        await delay(100);
      }
      assert.fail(message);
    }
    await send("Network.setCookies", { cookies: cookies.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { url: base, name: pair.slice(0, separator), value: pair.slice(separator + 1) };
    }) });
    const path = `/studio/project/${projectId}`;
    await send("Page.navigate", { url: base + path + "/storyboard" });
    await until(() => evaluate("Boolean(document.querySelector('textarea') && Object.hasOwn(document.querySelector('textarea'), 'value'))"), "Editor did not hydrate");
    const narration = "Save this narration before leaving the storyboard.";
    await evaluate(`(() => {
      window.originalFetch = window.fetch;
      window.fetch = (input, init) => init?.method === 'PATCH' && String(input).includes('/storyboard/draft')
        ? Promise.resolve(new Response('{}', {status: 503})) : window.originalFetch(input, init);
      const textarea = document.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(narration)});
      textarea.dispatchEvent(new Event('input', {bubbles: true}));
      document.querySelector('.steps a[href$="/generate"]').click();
    })()`);
    await until(() => evaluate("document.body.textContent.includes('Save failed')"), "Pending save failure was not shown");
    assert.equal(await evaluate("location.pathname"), path + "/storyboard");
    assert.equal(await evaluate("document.querySelector('textarea').value"), narration);
    await evaluate(`window.fetch = window.originalFetch; document.querySelector('.steps a[href$="/generate"]').click()`);
    await until(() => evaluate(`location.pathname === ${JSON.stringify(path + "/generate")}`), "Editor did not continue after saving");
    assert.equal((await readDraft()).content.scenes[0].narration, narration);
    await until(() => evaluate("Boolean(document.querySelector('.steps a[href$=\"/storyboard\"]'))"), "Generate did not load");
    await evaluate(`document.querySelector('.steps a[href$="/storyboard"]').click()`);
    await until(() => evaluate("Boolean(document.querySelector('textarea') && Object.hasOwn(document.querySelector('textarea'), 'value'))"), "Editor did not reopen");
    assert.equal(await evaluate("document.querySelector('textarea').value"), narration, "Reopened editor should show the last saved narration");
    const backNarration = "Save this narration when using browser Back.";
    await evaluate("document.querySelector('textarea').focus(); document.querySelector('textarea').select()");
    await send("Input.insertText", { text: backNarration });
    await until(() => evaluate("document.body.textContent.includes('Unsaved changes')"), "The editor did not register the second edit");
    await evaluate("history.back()");
    await until(() => evaluate(`location.pathname === ${JSON.stringify(path + "/generate")}`), "Browser Back did not return to Generate");
    await until(async () => (await readDraft()).content.scenes[0].narration === backNarration, "Browser Back discarded the pending edit");

    await until(() => evaluate("Boolean(document.querySelector('.steps a[href$=\"/storyboard\"]'))"), "Generate did not reopen");
    await evaluate(`document.querySelector('.steps a[href$="/storyboard"]').click()`);
    await until(() => evaluate(`document.querySelector('textarea')?.value === ${JSON.stringify(backNarration)}`), "Saved narration did not reopen");
    const recovery = "Keep this narration when the browser Back save fails.";
    await evaluate(`window.fetch = (input, init) => {
      if (init?.method === 'PATCH' && String(input).includes('/storyboard/draft')) {
        window.backSaveFailed = true;
        return Promise.resolve(new Response('{}', {status: 503}));
      }
      return window.originalFetch(input, init);
    }; document.querySelector('textarea').focus(); document.querySelector('textarea').select()`);
    await send("Input.insertText", { text: recovery });
    await until(() => evaluate("document.body.textContent.includes('Unsaved changes')"), "The editor did not register the recovery edit");
    await evaluate("history.back()");
    await until(() => evaluate(`window.backSaveFailed && location.pathname === ${JSON.stringify(path + "/generate")}`), "Browser Back did not try to save");
    await evaluate(`window.fetch = window.originalFetch; document.querySelector('.steps a[href$="/storyboard"]').click()`);
    await until(() => evaluate(`document.querySelector('textarea')?.value === ${JSON.stringify(recovery)}`), "The unsaved narration was not recovered on return");
    console.log("Chromium verified saves before navigation, retry after a failed save, and draft recovery after a failed Browser Back save.");
  } finally {
    socket?.close();
    if (browser.exitCode === null) browser.kill();
    await closed;
  }
}
