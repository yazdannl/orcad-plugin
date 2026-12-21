<img src="assets/orcad-logo.png" width="96" align="right" alt="Mintplate logo">

# Mintplate: parametric CAD tab for OrcaSlicer (v0.11.0)

Mintplate adds a **Mintplate** tab next to Prepare / Preview / Device in OrcaSlicer. It
lets you pick a parametric model, tune it with live 3D preview, and put it on
the build plate with one click.

### Screenshots

![Mintplate model library with category chips and preview cards next to a live 3D preview](assets/library-picker.png)
The library picker shows searchable model cards with rendered previews, category chips and the live 3D preview.

![A selected Gridfinity Bin with parameter sliders and toggles beside the 3D viewport](assets/model-parameters.png)
Selecting a model opens its editable parameters next to the 3D viewport and the dimensions panel.

![OpenSCAD editor with source code, render controls and a 3D preview](assets/openscad-editor.png)
The Code tab shows the OpenSCAD editor, its render controls and the same live preview.

- **Library:** 351 parametric models across 32 categories - Gridfinity,
  Organization, Kitchen & bath, Workshop, 3D printing, Cases, Building,
  Cycling, Technic, Mechanical, Fasteners, Computer hardware, Toys & Games,
  Lighting, Decor & desk, Electronics, Cable management, Astronomy, Rocketry,
  Home hardware, Mounts, Plumbing, HVAC, Geometry, Lab, Masonry & concrete,
  Rounded shapes, Smooth shapes, Panels, Basics, Rack hardware and Controls. Gridfinity comes from
  pinned upstream [Gridfinity Rebuilt](https://github.com/kennetek/gridfinity-rebuilt-openscad)
  source (bins and baseplates from 2.0.0, vase-mode bins from the last 1.x
  revision, which still draws their walls), the rack models from [rackstack](https://github.com/jazwa/rackstack),
  the split-flap parts from [splitflap](https://github.com/scottbez1/splitflap)
  and the metric fasteners from [threads-scad](https://github.com/rcolyer/threads-scad),
  next to the original Box, Cylinder, Tube, Bracket, Mounting plate and
  **Nameplate** generators. Every parameter gets a
  slider, number field, switch, option picker or text box, with inline
  validation, and
  many objects ship **presets** - one click for a sensible starting point. Each
  card shows the rendered preview as a square header image, then the short name,
  the category and a short description; the list scrolls in a region a little
  over two card rows tall, and dragging the divider between the library and the
  viewport widens the sidebar: the cards then flow into as many columns as fit,
  so a wide sidebar shows two or three times as many models at once, and the
  width is remembered. The row cut in half is the cue that there is more below.
  Star a card or use the Favorites and Recent chips to find models again; both
  lists are saved locally. **Share** in the model panel copies the chosen model
  and its parameter values as a short text string; paste it back to load them.
- **Code:** an OpenSCAD editor with examples, line numbers, error-line
  highlighting and Ctrl+Enter to render. `include <src/...>` loads the bundled
  Gridfinity library, and every other vendored library is on `OPENSCADPATH`
  too, so you can build your own bins, racks and split-flap parts. The sliders
  button in the preview toolbar opens the **Variables** drawer beside the
  preview (drag its edge to resize), which lists the file's top-level
  `name = value;` settings, grouped by `/* [Section] */` headers with their
  comments, with a search box to find one by name or comment. Your values are kept per tab across pastes and written
  into the code when rendering, so OpenSCAD sees each variable assigned once;
  **Copy with my values** copies that same code.
- **Preview:** Three.js viewport with orbit/pan/zoom, iso/front/right/top views,
  wireframe, edge and build-plate toggles. It falls back to a software renderer
  when the webview has no WebGL. The camera button saves a PNG to the exports
  folder, the ruler measures between two points on the model, and each model
  remembers its viewing angle and zoom. The viewport defaults to perspective projection, preserving the original behaviour. The gear menu (top right of the viewport) switches projection explicitly, independently of SpaceMouse support.
- **SpaceMouse (optional):** simultaneous six-axis navigation with adjustable
  sensitivity and individual axis inversion. Disabled by default; see
  [optional SpaceMouse setup](#optional-spacemouse-setup-windows).
- **Output:** export **STL** or **3MF**, or **Send to plate**, which hands the
  STL to the running OrcaSlicer. The side panel shows dimensions, volume,
  triangle count, render time, recent exports and the OpenSCAD console.
- **Library, Configure, Code and AI workspaces:** browse the catalog, focus the
  parameter panel from a card's gear button, edit OpenSCAD directly, or open the
  full-size AI chat workspace. Code mode can import a local `.scad` file as a new
  tab and copy the current code. Viewport controls include standard views, Fit,
  Reset, measurement and PNG snapshots.
- **UI:** a flat graphite-and-mint workshop theme that follows OrcaSlicer's
  light/dark mode, with a compact workspace bar, dense library rows, a
  spec-sheet readout, crisp code/stage surfaces and matching app icon. The
  layout adapts from wide desktop windows (three columns) through laptops
  (two columns) down to narrow windows (a single stacked column).
- **AI assistant:** an optional Pi agent in its own **AI** workspace. The AI tab
  shares the same open files and active code as Code mode, so edits land in the
  shared buffers and render/export use the same model — but no source code is
  shown in the AI tab (code blocks become a shortcut to Code). The chat renders
  streamed Markdown, a tool timeline, collapsible thinking, prompt suggestions
  and an AI settings drawer; changes can be reverted, reviewed in Code, and are
  rendered locally with OpenSCAD to iterate on errors.

## Model catalog

One hundred and fifty models ship in `openscad/catalog.json`, which is the single source
of truth for the UI, the validation and the renderer:

| Category | Models | What they cover |
| --- | --- | --- |
| Gridfinity | 19 | Bins, baseplates, blocks, pockets, baskets, a chess set, glue stick, silverware, socket holder |
| Organization | 9 | Battery holder, PCB mount, cable clip, device stand, wall hook, bit holder, drawer divider, wall plate, nameplate |
| Cases | 8 | Rack trays, patch panel, ventilated plate, enclosed box, angle bracket, fan tray, brush strip, SBC case |
| Fasteners | 6 | Metric hex bolts, nuts, countersunk bolts and wood screws, a threaded rod, a hole coupon |
| Panels | 4 | Split-flap card, spool, scoring jig, punch jig |
| Basics | 4 | Box, cylinder, tube, bracket |

- **Parameters** carry their exact OpenSCAD variable, type, default, range,
  step, unit, group and help text. The renderer passes them as `-D name=value`,
  so what the slider shows is what OpenSCAD gets. Free text parameters (the
  nameplate's text) get a textarea with a character counter; the string is
  escaped into a quoted `-D` value. A parameter search narrows the panels, and
  each group can be reset on its own. Model search matches every word typed,
  `/` focuses it, and the arrow keys open the highlighted result.
- **Presets** are named parameter sets per object ("Desk panel (2x8)",
  "Stack of eight"). Picking one applies it on top of the current values and
  the header shows which preset is active; a manual edit just clears that
  marker. A preset can never land on an illegal combination of options.
- **Tags** are the extra search terms the catalog search matches, so "m3",
  "gridfinity" or "rack" finds a model without knowing its name.

Models come from pinned upstream sources; the exact commit, license and file
list for each of the seven vendored libraries are in `NOTICE`,
`THIRD_PARTY_NOTICES` and `openscad/README.md`. No model source is fetched at
render time.

## How it works

Every model is rendered by **OpenSCAD** with its fast Manifold kernel, so a
typical Gridfinity bin takes well under a second. The plugin has **no required Python
dependencies** (`dependencies = []`). SpaceMouse navigation uses the optional
[`hidapi`](https://github.com/trezor/cython-hidapi) package (imported as `hid`)
only when enabled. OpenSCAD is provisioned on first use if
needed; the AI runtime is optional and downloads only when you choose **Install
pi** in the AI workspace.

The one hot loop - deduplicating a rendered model's vertices into a compact
indexed mesh - also has a small C implementation that ships with the plugin
(`native/`, 3-50 KB per platform, no dependencies). It turns a 500k-triangle
model from about a second into 84 ms; if it cannot be loaded for any reason,
Mintplate runs the Python implementation instead, with identical output.

On first start the plugin looks for OpenSCAD 2023 or newer on `PATH`. If it
finds none, it downloads an official OpenSCAD development snapshot (about 80 MB)
into Mintplate's cache folder, verifies it against a pinned SHA-256 digest, and
never asks for admin rights:

| Platform | Artifact |
| --- | --- |
| Linux x86_64 / ARM64 | AppImage, extracted, so FUSE is not required |
| macOS (Intel + Apple Silicon) | universal `.dmg` |
| Windows x86_64 | portable `.zip` |

That cache folder and the rest of Mintplate's runtime data live in
`<Orca data dir>/orcad`, which OrcaSlicer's plugin sandbox pre-approves, so it
never asks you for filesystem permission. Loaded outside OrcaSlicer (development,
`dev/serve.py`) the per-user cache is used instead: `%LOCALAPPDATA%\orcad`,
`~/Library/Caches/orcad` or `~/.cache/orcad`.

Upstream eventually deletes old snapshots. When the pinned file is gone, the
plugin picks the newest snapshot for the platform and verifies it against the
digest published beside it. The header shows the setup progress. The stable
OpenSCAD 2021.01 release is too old for the Gridfinity library and is ignored.

### Why the page is small, and what it fetches instead

OrcaSlicer builds a plugin tab from one HTML string and hands that whole string
to the embedded browser in a single call (`SetPage`, i.e. WebView2
`NavigateToString` on Windows). That call fails silently above roughly 2 MB and
the tab then stays empty, so the page that OrcaSlicer receives is kept small -
about 330 KB plus a 120 KB catalog index - and everything heavy is fetched from
the plugin while the page runs, over the same bridge the plugin already uses:

| Asked for | What comes back |
| --- | --- |
| `spec` | one object's parameters and presets, when it is selected |
| `thumbs` | the prebuilt previews of the cards that scrolled into view |
| `viewport` | the Three.js viewer chunk (gzip, about 120 KB), when a render starts |

The catalog index (labels, categories, descriptions and credit ids) still
travels inside the page, so the model list paints without waiting for a round
trip. In a folder install the plugin reads the previews and the viewer from
`frontend/src/thumbs/` and `frontend/dist/viewport.js`; in a single-file
install it reads them straight out of the embedded archive without unpacking
them. `packaging/bundle.py --check` fails if the built page grows past 1 MB.

### AI assistant: setup, authentication, and privacy

On request, Mintplate first looks for a system-installed
`@earendil-works/pi-coding-agent` and Node.js. It checks `PATH` and, on
Windows, npm's standard per-user global package directory even when the GUI
was launched without that directory on `PATH`. Found installations are reused;
otherwise Mintplate provisions official Node.js **24.21.0** (SHA-256 pinned per
supported platform) and installs the latest Pi from npm with that runtime's
npm. Any system-installed Pi version is reused. The
Node archive is about **27–38 MB** compressed depending on platform; the Pi
package tarball is about **7.3 MB** (23 MB unpacked), plus its npm dependencies.
No admin rights are required.

The managed runtime (when needed), `model.scad` workspace, Mintplate-managed Pi
agent directory, and custom endpoint key files live under
`<Orca data dir>/orcad/ai` (or
`%LOCALAPPDATA%\orcad/ai`, `~/Library/Caches/orcad/ai` or
`$XDG_CACHE_HOME/orcad/ai` outside OrcaSlicer).

In AI → Settings, choose **Use my pi setup** to reuse `~/.pi/agent`, or
**Mintplate-managed** for a separate account/configuration under the cache above.
Managed setup supports Pi's built-in browser/device sign-in and API-key login
(e.g. GitHub Copilot, Anthropic Claude Pro/Max, and OpenAI ChatGPT), plus Sign
out. Pi itself stores those credentials in
`<Orca data dir>/orcad/ai/private-agent/auth.json`; Mintplate never returns the saved values to the
page or writes them to chat/history. One-time authorization links/device codes
and the prompts needed to complete sign-in appear only in a transient dialog.

Use **Custom endpoint** for Ollama, LM Studio, vLLM, and other compatible
servers. Enter its base URL, API type (OpenAI Completions/Responses, Anthropic
Messages, or Google Generative AI), and model IDs, or use **Detect models** to
query `{baseUrl}/models`. The managed `models.json` contains only endpoint
settings and an environment-variable reference; an optional endpoint key is
stored separately in a mode-`0600` file beneath the private agent directory.
Keyless/local endpoints use a placeholder key when required by Pi.

The AI subprocess is restricted to `read`, `edit`, and `write` for `model.scad`,
plus Mintplate's local OpenSCAD render tool; it has no shell tool. **Privacy:**
prompts and the current OpenSCAD source are sent to the selected model provider
for inference. OpenSCAD rendering itself runs locally. Do not send designs you
are not comfortable sharing with that provider. AI-generated code can be unsafe;
inspect it before using or printing it.

**Send to plate** writes an STL to `exports/` beside the plugin. On Windows,
Mintplate's render worker finds the current-process `wxWindowNR` main frame carrying
Orca's `Instance_Hash_Minor` and `Instance_Hash_Major` properties, then sends
`WM_COPYDATA` (`dwData=1`) with Orca's semicolon-separated, C-style escaped
argv encoded as a NUL-terminated UTF-16 string. The receiver narrows it to
UTF-8, skips argv[0], and queues existing file paths for `Plater::load_files()`.
`SendMessageW` is synchronous, so this runs on the render worker—not from page
`on_message` on the UI thread. The receiver's return only confirms message
handling, not that import finished; check Prepare.

If Windows IPC is unavailable, the fallback launches `OrcaSlicer.exe <file>`
without `--single-instance`. Orca's CLI parser returns `CLI_INVALID_PARAMS`
(-2) for the `--single-instance` form before GUI startup; normal positional file
arguments are forwarded according to Orca's single-instance preference. The
Linux executable fallback likewise passes the file positionally; macOS keeps
`open -a OrcaSlicer.app <file>`. This IPC pattern is implemented by the public
[Gridfinity generator](https://github.com/JonasMerrell/Gridfinity-Orca-Plugin/blob/71090b9121598de3477ea7ae8cd34522d41bdcf8/build_orca_plugin.py#L333-L382)
and [Model Search plugin](https://github.com/tommasobbianchi/OrcaSlicer-Model-Search-Plugin/blob/576821fc0ef9a812088d7576bb678d8ec1f3a884/search_engine.py#L123-L185).
The supported Python host API does not bind `Plater.load_files()`. See Orca's
[CLI argument parser](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/OrcaSlicer.cpp#L7977-L8013) and [the -2 return](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/OrcaSlicer.cpp#L1350-L1354),
[GUI instance setup](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/slic3r/GUI/GUI_Init.cpp#L43-L50),
[instance serialization and decoding](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/slic3r/GUI/InstanceCheck.cpp#L65-L145),
[Windows message receiver](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/slic3r/GUI/GUI_App.cpp#L700-L707),
and [plate event handler](https://github.com/OrcaSlicer/OrcaSlicer/blob/46fb5126903578e2b32f1a3caa6cb848370a496a/src/slic3r/GUI/Plater.cpp#L8119-L8128). Use **Copy path** or **Open folder** and drag the STL onto Prepare if it is still missing.

## Install

Requires an OrcaSlicer build with plugin pages (`orca.pages`, the current
Nightly). Builds without it get an "Mintplate (needs a newer OrcaSlicer)" entry
instead of a tab.

- **Release download (recommended):** download `orcad.py` from the
  [latest release](https://github.com/yazdannl/orcad-plugin/releases/latest), then
  in OrcaSlicer open **Plugins**, use the arrow next to **Browse plugins** and
  choose **Install local plugin**, and pick that file. OrcaSlicer installs and
  enables it for you; every later release is installed the same way.
- **Orca Cloud:** published in the Plugin Hub at
  [cloud.orcaslicer.com](https://cloud.orcaslicer.com). Sign in with the same
  account in OrcaSlicer, subscribe, then open **Plugins → Refresh** and tick
  **Activate**. Updates arrive from each new release. Loading cloud plugins is
  currently a Beta feature of the Nightly builds.
- **Single file (manual):** `orcad.py` embeds the compiled page, OpenSCAD
  backend/Gridfinity sources, and AI backend code. Put it in
  `<Orca data dir>/orca_plugins/orcad/orcad.py`.
- **Folder:** `orcad.py` plus `frontend/dist/index.html`,
  `frontend/dist/viewport.js`, `openscad/`, and `ai/` in the same folder. Files
  beside `orcad.py` take precedence over embedded copies, unless they come from
  another release: `openscad/__init__.py` records its `BACKEND_VERSION`, and a
  folder that disagrees with the plugin file is ignored in favour of the
  embedded copy, so replacing `orcad.py` alone always works.

### Optional SpaceMouse setup (Windows)

SpaceMouse support is disabled by default and requires no setup for users of a
regular mouse. The current implementation has been hardware-tested with a wired
3Dconnexion SpaceMouse Compact (USB VID `0x256f`, PID `0xc635`). Other device
models, macOS and Linux have not been validated.

To install the optional Python package, close OrcaSlicer and open Windows Command
Prompt (`cmd.exe`). Change to your OrcaSlicer installation directory (replace the
example path with your actual installation directory):

```cmd
cd /d "C:\Program Files\OrcaSlicer"
```

For an OrcaSlicer build that includes `uv` and embedded Python 3.12, run:

```cmd
"resources\tools\uv\uv.exe" pip install --python "python\python.exe" --target "%APPDATA%\OrcaSlicer\python\packages\cp312" "hidapi==0.15.0"
```

This command installs the package into OrcaSlicer's shared per-user Python
package directory. It requires network access to the package index, but no
separate Python or pip installation and no administrator privileges for the
standard per-user data directory. The path assumes the default Windows data
directory and Python 3.12; it is not intended for other Python versions or
custom data directories without adaptation. Do not copy native modules from
other plugins or modify the embedded Python installation. Mintplate does not
bundle a HID binary or install the package automatically.

Restart OrcaSlicer, open Mintplate, click **SpaceMouse: OFF** to enable navigation,
and keep the pointer inside the viewport. The gear button opens the sensitivity
and per-axis inversion settings. All six axes can be used simultaneously; no
dominant-axis filtering is applied. Click the SpaceMouse button again to disable
navigation. If the optional module is missing, the button displays
**SpaceMouse: OFF (hidapi missing)** and regular mouse navigation remains
available.

Both perspective and orthographic projection can be selected with or without
SpaceMouse, from the gear menu at the top right of the viewport (the same
menu holds the SpaceMouse toggle and its axis/sensitivity settings).
Perspective is the default. Disabling SpaceMouse, including after an HID or
bridge error, restores perspective projection automatically. The projection
selector remains available without hidapi.

The installation procedure and navigation were tested on Windows x86-64 with
OrcaSlicer 2.5.3, embedded Python 3.12.13, uv 0.13.7, hidapi 0.15.0, SpaceMouse
Compact firmware 4.37, 3DxWare 10.9.8.715 and 3DxWinCore 17.9.8.21878.
Operation without the official 3Dconnexion driver has not been tested.

### Permissions

Mintplate declares what it needs from OrcaSlicer while it loads (creating a
thread, and either the OpenSCAD download host or the exact render command), so
OrcaSlicer shows one combined prompt and stores the answer. It starts one fixed
OpenSCAD command for every render and one fixed command for its optional AI
runtime (the model is chosen over RPC, not on the command line), so a session
asks nothing after that. Programs the plugin starts get a freshly built
environment holding only the paths and `OPENSCADPATH` they need; desktop helpers
such as `xdg-open` additionally receive an allowlist of graphical session
variables (display, Wayland, D-Bus, XDG runtime) and never inherit secrets or
loader variables.

Restart OrcaSlicer and enable **Mintplate** in the Plugins dialog. Runtime data
lives next to the plugin: `exports/` (your files) and `.cache/` (rendered STL
cache, capped at 512 MB). For a single-file install the OpenSCAD backend is
unpacked into the cache folder below `orcad.py` instead of beside it
(`<Orca data dir>/orcad/backend`), because a plugin directory installed from
Orca Cloud is already a long path. The AI cache location is listed above.

## Troubleshooting

- **OrcaSlicer asks Mintplate to create files** (the dialog reads *Plugin "Mintplate"
  is requesting to create the following file(s)*): 0.9.11 and older kept their
  cache outside OrcaSlicer's own data directory (`%LOCALAPPDATA%\orcad` and
  siblings), so the plugin sandbox asked for permission - again on every start,
  because OrcaSlicer does not remember directory-creation grants, and when the
  question was asked from a worker thread the plugin's load failed no matter
  which answer you picked. 0.9.12 moves the cache to `<Orca data dir>/orcad` and
  the question is gone. Update the plugin (or install the current `orcad.py` from
  the release page); no cleanup of the old folder is needed.
- **OrcaSlicer asks once whether Mintplate may run OpenSCAD:** answer **Yes**.
  Every render then uses that same command line, so the dialog does not return.
- **"Setting up OpenSCAD" never finishes or fails:** the first run needs
  network access to `files.openscad.org`. The red pill now leads with the exact
  reason (for example `Network is unreachable`), and the same text is saved to
  `<Orca data dir>/orcad/openscad/setup-error.txt` for support. A dropped
  connection is retried once. As an alternative, install OpenSCAD 2023 or newer
  and put it on `PATH`; the Windows installer location is checked even when
  OrcaSlicer was launched from the desktop.
- **AI setup fails:** Install pi needs network access to `nodejs.org` and the
  npm registry. Retry from the AI setup card; Node is pinned and Pi installs from the latest npm release.
- **SpaceMouse: OFF (hidapi missing):** follow the optional SpaceMouse setup
  above if you want to use the device. Otherwise, leave it disabled and continue
  using the regular mouse.
- **A render fails:** the message appears over the viewport; the Library
  highlights the fields involved and the Code tab marks the line. Full
  OpenSCAD output is in the Console card.
- **Nothing appears on the plate (especially on Windows):** `4294967294` is
  the unsigned display of exit code -2 (`CLI_INVALID_PARAMS`), caused by the
  old `--single-instance <file>` launch argument being rejected before GUI
  startup. Version 0.9.3 removes that flag and uses the in-process
  `WM_COPYDATA` path first. Check the toast for IPC/fallback errors, then check
  Prepare; if missing, drag the STL from the exports list onto the plate.
- **Tracebacks:** `data_dir()/log/python_*.log`.

Code-mode OpenSCAD runs as a separate process with your user rights. Only run
code you trust.

## Development

```sh
cd frontend && npm ci && cd ..
python3 dev/serve.py                 # the real backend + page at http://127.0.0.1:8765/?theme=dark|light
xvfb-run -a python3 dev/thumbs.py    # re-render the model preview thumbnails
python3 native/build.py              # rebuild the C fast path for every platform (needs zig)
python3 packaging/bundle.py          # build the page and embed frontend, openscad/, and ai/
python3 packaging/bundle.py --check  # CI: fail if frontend/dist or orcad.py is stale
python3 -m pytest                    # backend, bootstrap, plugin, native and bundle tests
(cd frontend && npm test)            # bridge, catalog, mesh, storage and SpaceMouse tests
```

`dev/serve.py` simulates the host: it provides `window.orca`, OrcaSlicer's
theme variables and its injected element styles. You can work on the UI in a
normal browser against real OpenSCAD renders. When the real OpenSCAD test finds
a 2023+ `openscad` on `PATH`, it renders every catalog object.

Layout:

- `orcad.py`: plugin entry point, message protocol (`Session`), render queue,
  exports and plate handoff.
- `ai/`: pinned Node + latest-Pi bootstrap, JSONL RPC bridge, OpenSCAD render extension,
  and the one-file AI workspace.
- `openscad/`: the standard-library backend. It holds `catalog.json` (the
  single source of truth for objects, parameters, tags, presets and the
  `libraries` registry, shared with the frontend), `validation.py`, `runner.py`
  (sandboxed argv, multi-root `OPENSCADPATH`, Manifold, timeouts, cancellation,
  STL cache), `mesh.py` (indexed preview meshes, 3MF writer), `bootstrap.py`
  (verified per-user install), `objects/*.scad` with the original shapes and
  `objects/wrappers/*.scad` with the wrappers that expose a vendored library as
  a catalog object, and the unmodified `vendor/` trees. See
  `openscad/README.md`.
- `frontend/`: React + Three.js page, built by Vite into one self-contained
  `dist/index.html` (the shell OrcaSlicer loads) plus `dist/viewport.js` (the
  Three.js chunk the page fetches when it needs to draw). Optional SpaceMouse
  navigation is implemented in `frontend/src/spacemouse.js`. It uses plain CSS on
  purpose, because OrcaSlicer injects unlayered element styles that would
  override `@layer`-based frameworks. Model previews live in
  `frontend/src/thumbs/` and are served by the plugin on demand.
- `packaging/bundle.py`: deterministic release embedding.
- `native/`: the C mesh fast path and the cross-build script; the libraries it
  produces live in `openscad/native/dist/` and ship inside the backend.
- `assets/`: the app icon (`orcad-logo.png`) and a transparent-background
  mark (`orcad-mark.png`) for light documents.
- `.github/workflows/ci.yml`: tests plus the bundle freshness check; pushing a
  `v*` tag publishes the release with `orcad.py` attached. See `RELEASE.md`.

To add a catalog object, drop a `.scad` file in `openscad/objects/`, or wrap a
vendored library in `openscad/objects/wrappers/`, then describe its parameters,
tags and presets in `catalog.json` (add cross-field rules to `validation.py`
if needed) and run the bundler. Every variable in `catalog.json` has to appear
in the `.scad` file and every `include`/`use` in it has to resolve on
`OPENSCADPATH`; `tests/test_backend.py` enforces both.

## License

Original project code is AGPL-3.0-only (see `LICENSE`, `NOTICE`). The seven
vendored OpenSCAD libraries under `openscad/vendor/` keep their own licenses
(MIT, Apache-2.0 and CC0) and are unmodified; each one is attributed in
`NOTICE` and `THIRD_PARTY_NOTICES`. React, Three.js and the build
tools are listed in `THIRD_PARTY_NOTICES`. Downloaded OpenSCAD, Node.js, and Pi binaries/packages
remain under their respective upstream licenses. The optional `hidapi` package
is installed separately and remains under its upstream license terms.
