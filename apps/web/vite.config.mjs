import { readFile } from "node:fs/promises";
import { defineConfig } from "vite";

const bundledLicenses = "assets/third-party-licenses.md";
const noticeFiles = [
  ["assets/project-license.txt", new URL("../../LICENSE", import.meta.url)],
  ["assets/project-notice.txt", new URL("../../NOTICE", import.meta.url)],
  ["assets/vite-license.md", new URL("LICENSE.md", import.meta.resolve("vite/package.json"))],
];

export default defineConfig({
  plugins: [{
    name: "quiz-license-notices",
    apply: "build",
    async generateBundle() {
      // Vite's dependency report skips virtual modules, including its module preload helper.
      for (const [fileName, sourcePath] of noticeFiles) {
        this.emitFile({ type: "asset", fileName, source: await readFile(sourcePath) });
      }
    },
  }],
  build: {
    license: { fileName: bundledLicenses },
    rolldownOptions: {
      output: {
        postBanner: `/*! License notices: ${[bundledLicenses, ...noticeFiles.map(([name]) => name)]
          .map((name) => `/${name}`).join(", ")} */`,
      },
    },
  },
});
