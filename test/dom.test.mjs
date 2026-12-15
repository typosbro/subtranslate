import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSDOM } from "jsdom";

const contentScript = await readFile(new URL("../content.js", import.meta.url), "utf8");

function makePort() {
  const port = {
    posted: [],
    disconnected: false,
    messageListener: null,
    disconnectListener: null,
    onMessage: {
      addListener(fn) {
        port.messageListener = fn;
      }
    },
    onDisconnect: {
      addListener(fn) {
        port.disconnectListener = fn;
      }
    },
    postMessage(message) {
      port.posted.push(message);
    },
    disconnect() {
      port.disconnected = true;
      if (port.disconnectListener) port.disconnectListener(port);
    },
    send(message) {
      if (port.messageListener) port.messageListener(message);
    }
  };
  return port;
}

function createHarness(html, settings, options = {}) {
  const dom = new JSDOM(html, {
    url: "https://example.com/article",
    pretendToBeVisual: true,
    runScripts: "outside-only"
  });

  const { window } = dom;
  const port = makePort();
  let messageListener = null;
  let uiShadow = null;

  const originalAttachShadow = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function attachShadow(init) {
    const shadow = originalAttachShadow.call(this, init);
    if (this.id === "subtranslate-ui") uiShadow = shadow;
    return shadow;
  };

  // jsdom doesn't implement these layout-dependent APIs.
  Object.defineProperty(window.HTMLElement.prototype, "innerText", {
    configurable: true,
    get() {
      return this.textContent;
    }
  });
  window.Element.prototype.getClientRects = function getClientRects() {
    return [{ width: 100, height: 20 }];
  };
  window.crypto.randomUUID = randomUUID;

  window.browser = {
    storage: {
      local: {
        async get(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          const result = {};
          for (const key of list) result[key] = settings[key];
          return result;
        },
        async set() {},
        async remove() {}
      }
    },
    runtime: {
      onMessage: {
        addListener(fn) {
          messageListener = fn;
        }
      },
      connect() {
        return port;
      },
      sendMessage: options.sendMessage || (async () => ({ ok: true }))
    }
  };

  window.eval(contentScript);

  return {
    dom,
    window,
    port,
    get uiShadow() {
      return uiShadow;
    },
    send(message) {
      assert.ok(messageListener, "content script registered a message listener");
      return messageListener(message);
    }
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("extracts blocks, translates them, and removes translations on stop", async () => {
  const harness = createHarness(
    `<!doctype html>
     <html lang="en">
       <body>
         <nav><p>Navigation should be skipped</p></nav>
         <p data-test="one">Hello <b>world</b></p>
         <pre><code>const notTranslated = true;</code></pre>
         <p data-test="two">This is the second paragraph.</p>
       </body>
     </html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" }
  );

  const started = await harness.send({ type: "toggle" });
  assert.equal(started.active, true);
  assert.equal(started.total, 2);

  await wait(300);

  const request = harness.port.posted.find((message) => message.type === "translateBatch");
  assert.ok(request, "a translation batch was posted");
  assert.equal(request.blocks.length, 2);
  assert.equal(request.model, "hy4-flash");
  assert.equal(request.targetLang, "es");

  for (const block of request.blocks) {
    harness.port.send({
      type: "translation",
      requestId: request.requestId,
      id: block.id,
      text: "ES: " + block.text,
      final: true
    });
  }
  harness.port.send({ type: "batchDone", requestId: request.requestId });

  await wait(50);

  const one = harness.window.document.querySelector('[data-test="one"]');
  const two = harness.window.document.querySelector('[data-test="two"]');
  assert.equal(one.nextElementSibling.className, "llmtr-block");
  assert.equal(one.nextElementSibling.textContent, "ES: Hello world");
  assert.equal(two.nextElementSibling.className, "llmtr-block");
  assert.equal(two.nextElementSibling.textContent, "ES: This is the second paragraph.");

  const translated = await harness.send({ type: "getStatus" });
  assert.equal(translated.translated, 2);
  assert.equal(translated.pending, 0);

  const stopped = await harness.send({ type: "toggle" });
  assert.equal(stopped.active, false);
  assert.equal(harness.window.document.querySelectorAll(".llmtr-block").length, 0);
  assert.equal(harness.port.disconnected, true);

  harness.window.close();
});

test("translates div-based text and skips nested containers", async () => {
  const harness = createHarness(
    `<!doctype html>
     <html lang="en">
       <body>
         <main>
           <div id="leaf">This is a paragraph that is wrapped in a div.</div>
           <div id="short" class="track-name">Adore You</div>
           <div id="outer">Outer text
             <div id="inner">Inner div paragraph text.</div>
           </div>
           <div id="toolbar"><span>Bold</span><button>Play</button></div>
         </main>
       </body>
     </html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" }
  );

  const started = await harness.send({ type: "toggle" });
  assert.equal(started.active, true);
  await wait(300);

  const request = harness.port.posted.find((message) => message.type === "translateBatch");
  assert.ok(request, "a translation batch was posted");
  const texts = request.blocks.map((block) => block.text);

  assert.ok(texts.some((text) => text.includes("wrapped in a div")));
  assert.ok(texts.some((text) => text.includes("Adore You")));
  assert.ok(texts.some((text) => text.includes("Inner div paragraph")));
  assert.ok(!texts.some((text) => text.includes("Outer text")));
  assert.ok(!texts.some((text) => text.includes("Bold")));

  await harness.send({ type: "stop" });
  harness.window.close();
});

test("translates open shadow DOM content and removes it on stop", async () => {
  const harness = createHarness(
    `<!doctype html><html><body><div id="host"></div></body></html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" }
  );

  const host = harness.window.document.getElementById("host");
  const shadow = host.attachShadow({ mode: "open" });
  const paragraph = harness.window.document.createElement("p");
  paragraph.textContent = "This paragraph lives inside a shadow root.";
  shadow.appendChild(paragraph);

  await harness.send({ type: "toggle" });
  await wait(300);

  const request = harness.port.posted.find((message) => message.type === "translateBatch");
  assert.ok(request, "a translation batch was posted");
  assert.ok(request.blocks.some((block) => block.text.includes("shadow root")));

  for (const block of request.blocks) {
    harness.port.send({
      type: "translation",
      requestId: request.requestId,
      id: block.id,
      text: "ES: " + block.text,
      final: true
    });
  }
  harness.port.send({ type: "batchDone", requestId: request.requestId });
  await wait(50);

  const translated = shadow.querySelector(".llmtr-block");
  assert.ok(translated, "translation was inserted into the shadow root");
  assert.match(translated.textContent, /shadow root/);

  await harness.send({ type: "stop" });
  assert.equal(shadow.querySelectorAll(".llmtr-block").length, 0);

  harness.window.close();
});

test("selection button opens the side panel without copy or context menus", async () => {
  const harness = createHarness(
    `<!doctype html><html><body><p data-test="selection">Selectable sentence.</p></body></html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" },
    {
      sendMessage: async () => ({
        ok: true,
        text: "Oración seleccionable.",
        model: "hy4-flash"
      })
    }
  );

  harness.window.Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return {
      left: 100,
      top: 100,
      right: 260,
      bottom: 120,
      width: 160,
      height: 20,
      x: 100,
      y: 100
    };
  };

  const paragraph = harness.window.document.querySelector('[data-test="selection"]');
  const range = harness.window.document.createRange();
  range.selectNodeContents(paragraph);
  const selection = harness.window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  paragraph.dispatchEvent(
    new harness.window.MouseEvent("mouseup", {
      bubbles: true,
      button: 0,
      clientX: 150,
      clientY: 110
    })
  );

  await wait(60);

  const uiHost = harness.window.document.getElementById("subtranslate-ui");
  assert.ok(uiHost, "selection UI host was created");
  assert.ok(harness.uiShadow, "closed shadow root was created");
  const button = harness.uiShadow.querySelector(".selection-button.visible");
  assert.ok(button, "selection button is visible");

  button.click();
  await wait(80);

  const panel = harness.uiShadow.querySelector(".panel.open");
  assert.ok(panel, "translation panel opened");
  const body = panel.querySelector(".text");
  assert.equal(body.textContent, "Oración seleccionable.");

  harness.window.close();
});

test("image translation opens a panel with the vision result", async () => {
  let sentMessage = null;
  const harness = createHarness(
    `<!doctype html><html><body><p>Image page</p></body></html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" },
    {
      sendMessage: async (message) => {
        sentMessage = message;
        return {
          ok: true,
          text: "Texto traducido de la imagen.",
          model: "hy4-flash"
        };
      }
    }
  );

  await harness.send({
    type: "translateImage",
    srcUrl: "https://example.com/chart.png"
  });
  await wait(60);

  assert.ok(sentMessage, "image request was sent to the background");
  assert.equal(sentMessage.type, "translateImage");
  assert.equal(sentMessage.srcUrl, "https://example.com/chart.png");

  const uiHost = harness.window.document.getElementById("subtranslate-ui");
  assert.ok(uiHost, "image UI host was created");
  const panel = harness.uiShadow.querySelector(".panel.open");
  assert.ok(panel, "image panel opened");
  assert.equal(
    panel.querySelector(".text").textContent,
    "Texto traducido de la imagen."
  );
  assert.match(panel.querySelector(".meta").textContent, /hy4-flash/);

  harness.window.close();
});

test("refuses to start without an API key", async () => {
  const harness = createHarness(
    `<!doctype html><html><body><p>Hello world</p></body></html>`,
    { apiKey: "", model: "hy4-flash", targetLang: "es" }
  );

  const status = await harness.send({ type: "toggle" });
  assert.equal(status.active, false);
  assert.match(status.error, /API key/i);
  assert.equal(harness.port.posted.length, 0);

  harness.window.close();
});

test("re-queues a block when an SPA removes the translation node", async () => {
  const harness = createHarness(
    `<!doctype html><html><body><p data-test="one">A paragraph that will be translated.</p></body></html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" }
  );

  await harness.send({ type: "toggle" });
  await wait(300);

  const firstRequest = harness.port.posted.find((message) => message.type === "translateBatch");
  assert.ok(firstRequest);
  for (const block of firstRequest.blocks) {
    harness.port.send({
      type: "translation",
      requestId: firstRequest.requestId,
      id: block.id,
      text: "ES: " + block.text,
      final: true
    });
  }
  harness.port.send({ type: "batchDone", requestId: firstRequest.requestId });
  await wait(80);

  const paragraph = harness.window.document.querySelector('[data-test="one"]');
  const translated = paragraph.nextElementSibling;
  assert.equal(translated.className, "llmtr-block");
  translated.remove();

  await wait(800);

  const requests = harness.port.posted.filter((message) => message.type === "translateBatch");
  assert.ok(requests.length >= 2, "the removed translation was re-requested");
  assert.ok(
    requests[1].blocks.some((block) => block.text.includes("will be translated")),
    "the source block was re-queued"
  );

  await harness.send({ type: "stop" });
  harness.window.close();
});

test("SPA-added blocks are queued by the mutation observer", async () => {
  const harness = createHarness(
    `<!doctype html><html><body><p data-test="first">First paragraph.</p></body></html>`,
    { apiKey: "oc_sk_test", model: "hy4-flash", targetLang: "es" }
  );

  await harness.send({ type: "toggle" });
  await wait(300);

  const firstRequest = harness.port.posted.find((message) => message.type === "translateBatch");
  assert.ok(firstRequest);
  for (const block of firstRequest.blocks) {
    harness.port.send({
      type: "translation",
      requestId: firstRequest.requestId,
      id: block.id,
      text: "ES: " + block.text,
      final: true
    });
  }
  harness.port.send({ type: "batchDone", requestId: firstRequest.requestId });
  await wait(50);

  const paragraph = harness.window.document.createElement("p");
  paragraph.dataset.test = "second";
  paragraph.textContent = "A paragraph added by the SPA.";
  harness.window.document.body.appendChild(paragraph);

  await wait(700);

  const requests = harness.port.posted.filter((message) => message.type === "translateBatch");
  assert.equal(requests.length, 2);
  assert.ok(requests[1].blocks.some((block) => block.text.includes("SPA")));

  await harness.send({ type: "stop" });
  harness.window.close();
});
