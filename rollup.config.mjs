import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import path from "node:path";

const isWatching = Boolean(process.env.ROLLUP_WATCH);
const sdPlugin = "ca.qfan.msfs2024.sdPlugin";

/** @type {import('rollup').RollupOptions} */
export default {
  input: "src/plugin.ts",
  output: {
    file: `${sdPlugin}/bin/plugin.js`,
    format: "esm",
    sourcemap: isWatching,
    sourcemapPathTransform: (relativeSourcePath, sourcemapPath) => {
      return path.resolve(path.dirname(sourcemapPath), relativeSourcePath);
    },
  },
  plugins: [
    nodeResolve({
      browser: false,
      exportConditions: ["node"],
      preferBuiltins: true,
    }),
    commonjs(),
    typescript({
      tsconfig: "./tsconfig.json",
      noEmit: false,
      sourceMap: isWatching,
    }),
    {
      name: "emit-module-package-file",
      generateBundle() {
        this.emitFile({
          fileName: "package.json",
          source: JSON.stringify({ type: "module" }, null, 2),
          type: "asset",
        });
      },
    },
  ],
};
