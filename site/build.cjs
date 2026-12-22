// Use the compiler toolchain checked into the 2015 project.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("tsc");
const peg = require("pegjs");

process.chdir(__dirname);
const read = file => fs.readFileSync(file, "utf8");
fs.mkdirSync("dist", { recursive: true });

// These browser builds expose _ and spell on the classic worker global.
const bundle = [read("../node_modules/underscore/underscore.js"), read("../node_modules/spell/spell.js")];
for (const name of ["pegjs", "underscore", "spell"]) {
  fs.copyFileSync("../node_modules/" + name + "/LICENSE", "dist/" + name + "-LICENSE.txt");
}

// Package the original CommonJS modules. Keep circular imports and class names intact.
bundle.push("const modules = {};");
function addModule(name, js) {
  const code = js.replace(/require\(['"](\.[^'"]*)['"]\)/g, (_, id) =>
    'require("' + path.posix.join(path.posix.dirname(name), id) + '")');
  bundle.push('modules["' + name + '"] = function (exports, require) {\n' + code + '\n};');
}
for (const dir of ["frontend", "backend"]) {
  for (const file of fs.readdirSync("../src/" + dir).filter(file => file.endsWith(".ts"))) {
    const source = read("../src/" + dir + "/" + file);
    addModule(dir + "/" + path.basename(file, ".ts"), ts.transpile(source, { module: ts.ModuleKind.CommonJS }));
  }
}
const parser = peg.buildParser(read("../src/frontend/grammar/grammar.pegjs"), { output: "source" });
addModule("frontend/grammar/grammar", `
  const NodeType = require("../NodeType");
  const WACCError = require("../WACCError");
  exports.parse = (${parser}).parse;
`);
bundle.push(read("worker.js"));
fs.writeFileSync("dist/compiler.js", bundle.join("\n"));
for (const file of ["index.html", "style.css", "app.js", "logo.svg", "share.png", "_headers"]) {
  fs.copyFileSync(file, "dist/" + file);
}
