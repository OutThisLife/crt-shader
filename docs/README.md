# crt-shader documentation

Mintlify reads `docs.json` and the guides here. `pnpm docs:build` generates snippets and gallery assets from `examples/`; edit those sources rather than their generated copies. The root CONTRIBUTING.md explains preview and validation.

Mintlify generates `/llms.txt`, `/llms-full.txt` and Markdown versions of each page. Verify those endpoints after deployment.

`agents/PORTING.md` is also copied into the npm package by the shader export script. Keep its paths and links usable outside Mintlify.
