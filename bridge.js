/*
 * CheerpJ console bridge.
 *
 * fd 0/1/2 share one character device created by cheerpjCreateConsole().
 * By default stdout is appended to #console and stdin has no callback, so
 * Scanner(System.in) blocks forever. We wrap the factory to:
 *   - route stdout into #out as plain text (so player input can be coloured
 *     separately in its own <span>),
 *   - supply a read callback fed by the page's input field.
 *
 * cheerpOS.js is loaded by cj3.js during init; we patch it in the capture
 * phase of its load event, before cj3's own onload handler runs.
 */
(() => {
  const state = {
    patched: false,
    queue: [],
    inbuf: new Uint8Array(0),
    echoQueue: [],
  };
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8");

  /* ---------- stdin ---------- */

  function flushInput() {
    while (state.queue.length > 0 && state.inbuf.length > 0) {
      const req = state.queue[0];
      const n = Math.min(req.len, state.inbuf.length);
      let newlines = 0;
      for (let i = 0; i < n; i++) {
        req.buf[req.off + i] = state.inbuf[i];
        if (state.inbuf[i] === 10) newlines += 1;
      }
      state.inbuf = state.inbuf.slice(n);
      state.queue.shift();
      req.cb(n);

      for (let k = 0; k < newlines && state.echoQueue.length > 0; k++) {
        document.dispatchEvent(new CustomEvent("mg:line-consumed", {
          detail: { line: state.echoQueue.shift() },
        }));
      }
    }
  }

  function inCallback(_param, _fileOffset, buf, off, len, cb) {
    if (len <= 0) return cb(0);
    state.queue.push({ buf, off, len, cb });
    flushInput();
  }

  /* ---------- stdout ---------- */

  function outCallback(_param, _fileOffset, buf, off, len, cb) {
    const el = document.getElementById("out");
    if (el && len > 0) {
      let view;
      if (buf && buf.buffer) {
        view = new Uint8Array(buf.buffer, buf.byteOffset + off, len);
      } else {
        view = new Uint8Array(len);
        for (let i = 0; i < len; i++) view[i] = buf[off + i] & 0xff;
      }
      const text = decoder.decode(view, { stream: true });
      if (text) {
        const last = el.lastChild;
        if (last && last.nodeType === Node.TEXT_NODE) last.data += text;
        else el.appendChild(document.createTextNode(text));
        document.dispatchEvent(new CustomEvent("mg:output"));
      }
    }
    cb(len);
  }

  /* ---------- patch ---------- */

  function install() {
    if (state.patched) return;
    if (typeof window.cheerpjCreateConsole !== "function") return;
    const orig = window.cheerpjCreateConsole;
    window.cheerpjCreateConsole = function (param, inCb, _outCb) {
      return orig(param, inCb || inCallback, outCallback);
    };
    state.patched = true;
    document.dispatchEvent(new CustomEvent("mg:bridge-ready"));
  }

  document.addEventListener("load", (e) => {
    const t = e.target;
    if (t instanceof HTMLScriptElement && /cheerpOS\.js/.test(t.src)) install();
  }, true);

  window.MGConsole = {
    send(line) {
      const clean = String(line).replace(/\r?\n$/, "");
      state.echoQueue.push(clean);
      const bytes = encoder.encode(clean + "\n");
      const merged = new Uint8Array(state.inbuf.length + bytes.length);
      merged.set(state.inbuf);
      merged.set(bytes, state.inbuf.length);
      state.inbuf = merged;
      flushInput();
    },
    get bridgeReady() {
      return state.patched;
    },
  };
})();
