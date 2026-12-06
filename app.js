const outEl = document.getElementById("out");
const screenEl = document.getElementById("screen");
const statusEl = document.getElementById("status");
const inputEl = document.getElementById("cmd");
const sendBtn = document.getElementById("send");
const restartBtn = document.getElementById("restart");

let revealed = false;
let ended = false;

function setStatus(text, state) {
  statusEl.textContent = text;
  statusEl.dataset.state = state;
}

function reveal() {
  if (revealed) return;
  revealed = true;
  screenEl.dataset.ready = "1";
  inputEl.disabled = false;
  sendBtn.disabled = false;
  setStatus("运行中", "run");
  inputEl.focus({ preventScroll: true });
}

function append(text, cls) {
  if (cls) {
    const span = document.createElement("span");
    span.className = cls;
    span.textContent = text;
    outEl.appendChild(span);
  } else {
    const last = outEl.lastChild;
    if (last && last.nodeType === Node.TEXT_NODE) last.data += text;
    else outEl.appendChild(document.createTextNode(text));
  }
  scrollToBottom();
}

/* Keep the view pinned to the newest line unless the user scrolled up. */
let stick = true;
outEl.addEventListener("scroll", () => {
  stick = outEl.scrollHeight - outEl.scrollTop - outEl.clientHeight < 60;
});

let rafId = 0;
function scrollToBottom() {
  if (!stick) return;
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    outEl.scrollTop = outEl.scrollHeight;
  });
}

document.addEventListener("mg:output", () => {
  reveal();
  scrollToBottom();
});

/* Input is echoed when Java actually consumes it, so the game's character-by-
   character printing is not split in the middle. */
document.addEventListener("mg:line-consumed", (e) => {
  const needsBreak = !outEl.textContent.endsWith("\n");
  append((needsBreak ? "\n" : "") + "\u203a " + e.detail.line + "\n", "in");
});

/* ---------- command line ---------- */

const history = [];
let historyIndex = 0;
let draft = "";

function submit() {
  if (ended) return;
  if (!window.MGConsole) {
    fatal(new Error("输入桥接脚本缺失"));
    return;
  }
  const line = inputEl.value;
  inputEl.value = "";
  window.MGConsole.send(line);
  if (line.trim() !== "") {
    history.push(line);
    if (history.length > 100) history.shift();
  }
  historyIndex = history.length;
  draft = "";
  inputEl.focus({ preventScroll: true });
}

sendBtn.addEventListener("click", submit);

inputEl.addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229) return;

  if (e.key === "Enter") {
    e.preventDefault();
    submit();
    return;
  }

  if (e.key === "ArrowUp") {
    if (history.length === 0) return;
    e.preventDefault();
    if (historyIndex === history.length) draft = inputEl.value;
    historyIndex = Math.max(0, historyIndex - 1);
    inputEl.value = history[historyIndex];
    queueMicrotask(() => inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length));
    return;
  }

  if (e.key === "ArrowDown") {
    if (history.length === 0) return;
    e.preventDefault();
    if (historyIndex >= history.length - 1) {
      historyIndex = history.length;
      inputEl.value = draft;
    } else {
      historyIndex += 1;
      inputEl.value = history[historyIndex];
    }
    queueMicrotask(() => inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length));
  }
});

screenEl.addEventListener("click", () => {
  if (!inputEl.disabled) inputEl.focus({ preventScroll: true });
});

restartBtn.addEventListener("click", () => {
  if (ended || !revealed) return location.reload();
  if (window.confirm("重新开始？当前进度会丢失。")) location.reload();
});

/* ---------- about modal ---------- */

const aboutBtn = document.getElementById("about");
const aboutModal = document.getElementById("about-modal");
const aboutClose = document.getElementById("about-close");
const aboutPanel = aboutModal.querySelector(".modal-panel");

function openAbout() {
  aboutModal.hidden = false;
  aboutPanel.focus();
}

function closeAbout() {
  aboutModal.hidden = true;
  if (!inputEl.disabled) inputEl.focus({ preventScroll: true });
}

aboutBtn.addEventListener("click", openAbout);
aboutClose.addEventListener("click", closeAbout);
aboutModal.addEventListener("click", (e) => {
  if (e.target === aboutModal) closeAbout();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !aboutModal.hidden) closeAbout();
});

/* ---------- boot ---------- */

function fatal(err) {
  ended = true;
  inputEl.disabled = true;
  sendBtn.disabled = true;
  setStatus("启动失败", "error");
  append("\n[启动失败] " + String((err && err.message) || err || "未知错误") + "\n", "err");
  append("请通过 HTTP(S) 打开本页，并确认网络可以访问 cjrtnc.leaningtech.com。\n", "dim");
}

async function main() {
  if (typeof window.cheerpjInit !== "function") {
    fatal(new Error("CheerpJ loader 未能加载"));
    return;
  }

  try {
    await window.cheerpjInit({ version: 25, status: "none" });
    setStatus("正在启动…", "boot");
    await window.cheerpjRunJar("/app/MysteriousGame.jar");

    ended = true;
    inputEl.disabled = true;
    sendBtn.disabled = true;
    setStatus("已结束", "end");
    append("\n[进程已结束]\n", "dim");
  } catch (err) {
    console.error(err);
    fatal(err);
  }
}

main();
