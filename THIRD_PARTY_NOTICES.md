# Third-party notices and attribution

The [project license](LICENSE) contains the full MIT License for project-authored code, documentation, and synthetic examples. Third-party components retain the licenses listed below. See [NOTICE](NOTICE) for project attribution.

## Browser build

The [Vite build configuration](apps/web/vite.config.mjs) emits these notices with the browser assets. The generated JavaScript points to them.

| Asset | Contents |
| --- | --- |
| `assets/project-license.txt` | The root MIT License. |
| `assets/project-notice.txt` | The root project notice. |
| `assets/third-party-licenses.md` | License texts for bundled npm modules, including React, React DOM, and Scheduler. Vite generates this from the resolved bundle. |
| `assets/vite-license.md` | The upstream Vite license and notices. The browser bundle includes Vite's module preload helper. |

## Installed tooling and runtime dependencies

The [npm lockfile](package-lock.json) records package versions, registry sources, and license identifiers. The installed packages carry their upstream license and notice files. Preserve those files when redistributing the dependencies. A source checkout installs these packages with `npm ci`.

| Use | Direct packages and SPDX identifiers |
| --- | --- |
| Browser runtime | `react` and `react-dom` (MIT). The bundled transitive `scheduler` package is also MIT. |
| Local server | `fastify` and `@fastify/static` (MIT). |
| Content validation and authoring | `ajv`, `ajv-formats`, and `markdown-it` (MIT), and `canonicalize` (Apache-2.0). |
| Build and developer checks | `vite`, `vitest`, `oxlint`, and the `@types` packages (MIT), and `typescript` and `@playwright/test` (Apache-2.0). |

The Playwright Chromium download and the runtimes used in the restricted drafting runbooks are separate installations. If a future distribution includes any of those binaries or a dependency tree, retain the license and notice files supplied with the exact artifacts it includes.

## Design references

The [UI reference files](assets/ui-reference/README.md#design-decisions) document ExamPrepper as a topic-browsing reference. They record an original local layout and SVG references. The recorded reference work includes no ExamPrepper question text, screenshots, branding, or graphics. The interface uses system font families. The [technical reference list](docs/TECH_STACK_AND_OPEN_SOURCE_REFERENCES.md#build-extend-or-contribute) records projects evaluated during design and identifies the dependencies used by the application.
