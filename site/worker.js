// The only Node built-in imported by these modules is util, which neither uses.
const loaded = { underscore: self._, spell: self.spell, util: {} };
function require(name) {
  if (!loaded[name]) {
    loaded[name] = {};
    modules[name](loaded[name], require);
  }
  return loaded[name];
}

const frontend = require("frontend/frontend");
const backend = require("backend/backend");
const { SYNTAX_ERROR_CODE } = require("frontend/constants");
const { ProgramNode } = require("frontend/NodeType");
const parser = require("frontend/grammar/grammar");

// Take a snapshot before semantic analysis adds cyclic links to symbol tables.
function snapshot(node) {
  const children = [];
  for (const child of Object.values(node).flat()) {
    if (typeof child?.visit === "function") children.push(snapshot(child));
  }
  const value = node.operator ?? node.identStr ?? node.str ?? node.ch ?? node.bool ?? node.num ?? node.depth;
  return { kind: node.constructor.name.replace(/Node$/, ""), value, children, location: node.errorLocation };
}

self.onmessage = ({ data }) => {
  let tree;
  let stage = "Syntax";
  try {
    // Use PEG directly for the full source location, including the column.
    const ast = parser.parse(data);
    if (!(ast instanceof ProgramNode)) throw new Error("Open a complete program starting with begin. Headers need the command-line compiler.");
    tree = snapshot(ast);
    stage = "Semantic";
    frontend.semanticCheck(ast);
    stage = "ARM generation";
    const assembly = backend.generateCode(ast);
    self.postMessage({ tree, assembly });
  } catch (error) {
    if (error.code === SYNTAX_ERROR_CODE) stage = "Syntax";
    const loc = error.location?.start ?? error.location;
    const message = error.message || String(error);
    self.postMessage({ tree, error: { stage, message, line: loc?.line, column: loc?.column } });
  }
};
