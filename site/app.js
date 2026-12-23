const examples = [
`begin
  int fib(int n) is
    if n <= 1 then
      return n
    else
      int a = call fib(n - 1);
      int b = call fib(n - 2);
      return a + b
    fi
  end

  int x = call fib(10);
  println x
end`,
`begin
  # Try changing the greeting
  string msg = "Hello, world!";
  println msg
end`,
`begin
  int[] xs = [3, 5, 8, 13];
  int sum = 0;
  int i = 0;
  while i < len xs do
    sum = sum + xs[i];
    i = i + 1
  done;
  println sum;
  free xs
end`,
`begin
  pair(int, char) p =
    newpair(42, 'x');
  int first = fst p;
  char second = snd p;
  println first;
  println second;
  free p
end`,
`begin
  int n = 21;
  if n % 2 == 0 then
    println "even"
  else
    println "odd"
  fi
end`,
`begin
  # Try replacing true with 42
  int answer = true;
  println answer
end`,
];

const get = id => document.getElementById(id);
const editor = get("editor");
const mirror = get("mirror");
const numbers = get("numbers");
const assembly = get("assembly");
const tree = get("tree");
const error = get("error");
const statusText = get("status");
const save = get("save");
const copy = get("copy");
const samples = document.querySelectorAll(".samples button");
const drafts = [...examples];
let selected = 0;
let result;
let textLine = 0;
let worker;
let timer;
let copyTimer;

// Separate display spans from the editable text. User input always stays text.
const wacc = /(?<comment>#[^\n]*)|(?<literal>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?<word>\b(?:begin|end|int|bool|char|string|pair|newpair|fst|snd|call|is|return|skip|read|free|exit|print|println|while|do|done|if|then|else|fi|len|ord|chr|struct|new)\b)|(?<number>\b(?:true|false|null|0x[\da-fA-F]+|0b[01]+|\d+)\b)/g;
const arm = /(?<label>^[\w.]+:)|(?<directive>^\.\w+)|(?<op>^[A-Z]+\b)|(?<constant>"(?:\\.|[^"\\\n])*"|[#=]-?\w+)|(?<register>\b(?:r\d+|sp|lr|pc)\b)/gm;
function highlight(target, text, pattern) {
  const fragment = document.createDocumentFragment();
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    const span = document.createElement("span");
    span.className = Object.keys(match.groups).find(key => match.groups[key] !== undefined);
    span.textContent = match[0];
    fragment.append(text.slice(start, match.index), span);
    start = match.index + match[0].length;
  }
  fragment.append(text.slice(start));
  target.replaceChildren(fragment);
}

function position() {
  const cursor = editor.value.slice(0, editor.selectionStart).split("\n");
  mirror.style.setProperty("--row", cursor.length - 1);
  get("position").textContent = "Ln " + cursor.length + ", Col " + (cursor.at(-1).length + 1);
}
function scrollEditor() {
  numbers.scrollTop = mirror.scrollTop = editor.scrollTop;
  mirror.scrollLeft = editor.scrollLeft;
}
function refresh() {
  drafts[selected] = editor.value;
  numbers.textContent = editor.value.split("\n").map((_, i) => i + 1).join("\n");
  highlight(mirror, editor.value + "\n", wacc);
  scrollEditor();
  position();
}

function renderNode(node) {
  const branch = node.children.length > 0;
  const item = document.createElement(branch ? "details" : "div");
  const label = branch ? document.createElement("summary") : item;
  label.textContent = node.kind;
  if (node.value !== undefined) {
    const value = document.createElement("span");
    value.textContent = JSON.stringify(node.value);
    label.append(value);
  }
  if (!branch && node.location) {
    const jump = document.createElement("button");
    jump.textContent = "L" + node.location.line + ":" + node.location.column;
    jump.setAttribute("aria-label", "Go to " + node.kind + " at line " + node.location.line + ", column " + node.location.column);
    jump.addEventListener("click", () => goToSource(node.location));
    item.append(jump);
  }
  if (branch) {
    item.open = true;
    item.append(label, ...node.children.map(renderNode));
  }
  return item;
}

function showTree(visible) {
  get("arm").setAttribute("aria-pressed", String(!visible));
  get("ast").setAttribute("aria-pressed", String(visible));
  if (visible && !tree.hasChildNodes()) tree.append(renderNode(result.tree));
  tree.hidden = !visible;
  assembly.hidden = visible || !result?.assembly;
  error.hidden = visible || !result?.error;
  save.hidden = assembly.hidden;
  get("sections").hidden = assembly.hidden || textLine <= 0;
  if (!assembly.hidden) scrollAssembly(textLine);
  copy.disabled = !visible && assembly.hidden;
  clearTimeout(copyTimer);
  copy.textContent = "Copy";
  get("count").textContent = visible ? tree.querySelectorAll("summary, div").length + " nodes"
    : result?.assembly ? result.assembly.trimEnd().split("\n").length + " lines" : "";
}

function scrollAssembly(line) {
  const height = parseFloat(getComputedStyle(assembly).lineHeight);
  assembly.scrollTo(0, Math.max(0, line) * height);
}
get("data").addEventListener("click", () => scrollAssembly(0));
get("text").addEventListener("click", () => scrollAssembly(textLine));

function stop() {
  clearTimeout(timer);
  if (worker) {
    worker.terminate();
    worker = null;
  }
}
function finish(output) {
  stop();
  result = output;
  const diagnostic = output.error;
  statusText.dataset.state = diagnostic ? "error" : "success";
  statusText.textContent = diagnostic ? diagnostic.stage + " error" : "Compiled";
  if (diagnostic) {
    error.querySelector("h2").textContent = statusText.textContent;
    error.querySelector("p").textContent = diagnostic.message;
    get("jump").hidden = !diagnostic.line;
    get("jump").textContent = "Go to line " + diagnostic.line + ", column " + diagnostic.column;
  }
  if (save.href) URL.revokeObjectURL(save.href);
  save.removeAttribute("href");
  if (output.assembly) {
    textLine = output.assembly.split("\n").findIndex(line => line.trim() === ".text");
    highlight(assembly, output.assembly, arm);
    save.href = URL.createObjectURL(new Blob([output.assembly], { type: "text/plain" }));
  }
  tree.replaceChildren();
  get("ast").disabled = !output.tree;
  showTree(!diagnostic && get("ast").getAttribute("aria-pressed") === "true");
  tree.scrollTop = error.scrollTop = 0;
}

function clearOutput() {
  result = null;
  statusText.textContent = "Edited";
  statusText.dataset.state = "edited";
  assembly.hidden = tree.hidden = error.hidden = save.hidden = get("sections").hidden = true;
  get("count").textContent = "";
  copy.disabled = get("ast").disabled = true;
  copy.textContent = "Copy";
}

function compile() {
  stop();
  statusText.dataset.state = "busy";
  statusText.textContent = "Compiling…";
  const fail = message => finish({ error: { stage: "Compiler", message } });
  if (editor.value.length > 8192) return fail("Try a smaller program. The playground accepts up to 8,192 characters.");
  try {
    // A fresh worker resets the original compiler's global labels and macros.
    const job = new Worker("/compiler.js");
    worker = job;
    job.onmessage = event => {
      if (job === worker) finish(event.data);
    };
    job.onerror = () => {
      if (job === worker) fail("Could not load the compiler. Refresh the page and try again.");
    };
    job.postMessage(editor.value);
    timer = setTimeout(() => fail("Compilation exceeded five seconds. Try a smaller program."), 5000);
  } catch {
    fail("This browser could not start a Web Worker.");
  }
}

function select(index) {
  selected = index;
  samples.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  clearOutput();
  editor.value = drafts[index];
  editor.setSelectionRange(0, 0);
  editor.scrollTop = editor.scrollLeft = 0;
  refresh();
  compile();
}
samples.forEach((button, index) => button.addEventListener("click", () => select(index)));
get("reset").addEventListener("click", () => {
  drafts[selected] = examples[selected];
  select(selected);
});
editor.addEventListener("input", () => {
  stop();
  refresh();
  clearOutput();
  timer = setTimeout(compile, 420);
});
editor.addEventListener("scroll", scrollEditor);
document.addEventListener("selectionchange", position);
editor.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    compile();
  }
});
get("compile").addEventListener("click", () => {
  compile();
  if (matchMedia("(max-width: 960px)").matches) {
    document.querySelector(".output").scrollIntoView({ block: "nearest" });
  }
});
get("arm").addEventListener("click", () => showTree(false));
get("ast").addEventListener("click", () => showTree(true));
get("jump").addEventListener("click", () => goToSource(result.error));
function goToSource({ line, column }) {
  const offset = editor.value.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0) + column - 1;
  editor.focus();
  editor.setSelectionRange(offset, offset + 1);
  editor.scrollTop = (line - 3) * parseFloat(getComputedStyle(editor).lineHeight);
  position();
}
copy.addEventListener("click", async () => {
  const snapshot = result;
  const asTree = !tree.hidden;
  const text = asTree ? JSON.stringify(snapshot.tree, null, 2) : snapshot.assembly;
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    // Keep the generated code available for manual copy.
  }
  if (snapshot !== result || asTree !== !tree.hidden) return;
  if (!copied) window.getSelection()?.selectAllChildren(asTree ? tree : assembly);
  copy.textContent = copied ? "Copied" : "Selected";
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copy.textContent = "Copy"; }, 1800);
});
select(0);

// Play once on a visible tab. The unfragmented icon is the static fallback.
window.addEventListener("load", () => {
  const icon = document.querySelector('link[rel="icon"]');
  const base = icon.href;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const frames = "abcd";
  let next = 0;
  function advance() {
    if (document.hidden || motion.matches || next === frames.length) {
      icon.href = base;
      return;
    }
    icon.href = base + "#" + frames[next++];
    setTimeout(advance, 180);
  }
  if (!document.hidden && !motion.matches) advance();
}, { once: true });
