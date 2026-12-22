const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");

process.chdir(__dirname);
const bundle = new vm.Script(fs.readFileSync("dist/compiler.js", "utf8"));
for (const [dir, stage] of [["valid", null], ["invalid/syntaxErr", "Syntax"], ["invalid/semanticErr", "Semantic"]]) {
  test(dir, t => {
    const files = fs.globSync("../tests/" + dir + "/**/*.wacc");
    assert.ok(files.length, "Missing fixtures for " + dir);
    for (const file of files) {
      let output;
      const worker = { postMessage(message) { output = message; } };
      worker.self = worker;
      bundle.runInNewContext(worker);
      worker.onmessage({ data: fs.readFileSync(file, "utf8") });
      if (stage) {
        assert.equal(output.error?.stage, stage, file);
        assert.ok(output.error.message, file);
        assert.equal(output.assembly, undefined, file);
      } else {
        assert.equal(output.tree?.kind, "Program", file);
        assert.match(output.assembly, /^main:$/m, file);
      }
    }
    t.diagnostic(files.length + " programs");
  });
}
