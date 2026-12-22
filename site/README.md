# WACC playground

[Open the playground](https://wacc.pbio.xyz/). The browser runs the original grammar, semantic checker and ARM generator. Expand the syntax tree, jump to an error or download the assembly. Each example keeps its own edits until reset or page reload.

Use Node 24 or newer from this directory. The 2015 repository includes the TypeScript and PEG.js versions it needs.

```sh
node build.cjs
node test.cjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Tests run the built worker against the repository’s valid, syntax error and semantic error fixtures. The build also copies the licenses for PEG.js, Underscore and spell into the static output.

Each compilation gets a fresh worker because the original compiler stores global labels and macros. The tree shows node kinds, values and children before semantic analysis. This playground accepts one complete program up to 8,192 characters and stops a compilation after five seconds. Header files and Raspberry Pi flags require the CLI. The browser does not execute the assembly or upload the program.

Check deployment with `npx --yes cf@1.1.0 deploy dist --dry-run`. Maintainers can omit `--dry-run` to publish the static files to the domain in `cloudflare.config.ts`.
