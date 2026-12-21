# Changelog

## 0.12.0 — Renamed to Mintplate (2026-12-21)

- The plugin is now **Mintplate**. The tab, the plugin name in the Plugins dialog,
  the page header and window title, the AI panel labels, every message the
  plugin shows, the default nameplate text, the README and the release guide use
  the new name.
- Installs keep updating in place. The plugin key is OrcaSlicer's, derived from
  the file stem for a local install and from the cloud UUID for a cloud
  install, so the file names (`orcad.py`, `orcad_any.py`) and the repository
  name are unchanged.
- The on-disk locations also keep their names on purpose: `%LOCALAPPDATA%\orcad`
  and its siblings hold the downloaded OpenSCAD build, the private Pi agent
  credentials and the render cache, and the `orcad.settings` localStorage key
  holds the UI settings. Renaming any of them would make every existing install
  start over.

## 0.11.0 — Dedicated AI workspace and UI redesign (2026-12-20)

- **Fixed AI setup and rendering under OrcaSlicer's plugin audit (Windows and Linux).** Process grants are now declared in the exact form CPython reports for `subprocess.Popen` (the quoted Windows command line, or the argv repr on POSIX), instead of a repr that never matched on Windows. Pipe-backed Pi RPC, auth-helper and OpenSCAD probe processes use raw OS descriptors rather than `subprocess.PIPE`, avoiding undeclarable targetless `open` audit events that background workers are denied. The auth helper's request file and writes stay under OrcaSlicer's data folder rather than `~/.pi/agent`, so prompts, model/provider loading and auth-helper catalog calls no longer fail with "AI setup or RPC failed".
- **Whole-app UI redesign.** Replaced the neon gradient/glow styling with a flat graphite-and-mint precision-workshop system across Library, Configure, Code and AI. The topbar is compact and single-row on laptops, the library uses dense row cards with neutral preview tiles instead of oversized square cards, the output panel reads like a spec sheet, sliders/inputs/editor/stage/console/dialogs are calmer and higher-contrast, and the light theme matches. Updated the in-app logo, README logo/mark and the OrcaSlicer tab icon to a flat mark.
- **AI has its own top-level tab.** The assistant moved out of the Code panel into a full-height **AI** workspace beside Library, Configure and Code. It shares the same open files and active code as Code mode: switching files or applying an AI edit updates the same buffers, and the live preview and export buttons work from the shared code. Code mode is now a clean editor + preview workspace again.
- **A much richer AI chat.** A large chat column with a hero/suggestion starter, streamed Markdown prose, friendly OpenSCAD tool timeline, collapsible thinking, typing/streaming states, an auto-growing composer, jump-to-latest, and a shared-file context bar. Fenced code blocks are never shown in the AI tab — a “Code hidden in AI view” card links to the Code tab instead.
- **Settings drawer.** Mode, provider, model, thinking level, Pi sign-in/API-key and custom endpoints now live in a slide-over drawer with the same auth prompts and provider management.
- **Dev preview improvements.** `dev/serve.py` now streams thinking, Markdown and code fences so the AI workspace can be exercised locally.

## 0.10.0 — Pi compatibility, latest Pi install and audit permissions (2026-12-16)

- **Any installed Pi version is supported.** OrcaCAD reuses the user's system Pi regardless of its version and has been verified with Pi 0.87.1, 1.8.0 and 1.10.0. The bundled OpenSCAD render extension now imports Pi's mapped `typebox` module, so it loads on both older and newer Pi releases.
- **Managed setup installs the latest Pi.** When no system Pi is present, OrcaCAD provisions pinned Node.js 24.21.0 and installs `@earendil-works/pi-coding-agent@latest` from npm. The managed runtime uses a stable directory and records the actual installed Pi version; old pinned managed runtimes are replaced on the next setup.
- **Fixed AI setup under OrcaSlicer's plugin audit.** System Pi detection now declares read access to its `package.json`, and the Pi RPC process, provider/auth helper and managed npm install command lines are declared at plugin load. This prevents background worker spawns and Pi metadata reads from being denied.
- **Fixed plugin reloads after updates.** Reloading the plugin in the same OrcaSlicer process clears stale `orcad_ai` modules, so the new backend no longer imports an older cached `bootstrap.py`.

## 0.9.34 — Wayland, camera, Configure workspace and import (2026-12-15)

- **Linux/Wayland handoff fixes (#5).** `Send to plate` accepts the `255` exit status of a second OrcaSlicer instance, and both `Open folder` and the `xdg-open` fallback receive the graphical session environment (`WAYLAND_DISPLAY`, `XDG_RUNTIME_DIR`, `DBUS_SESSION_BUS_ADDRESS`, `DISPLAY`, etc.) while still excluding secrets and loader variables.

- **Camera controls.** OrbitControls now stops short of both poles to prevent the flip/gimbal snap, **Fit** keeps the current viewing direction, and a new **Reset** button (or `R` in the viewport) restores the isometric view.

- **Configure workspace.** A third top-level workspace shows the parameter panel without the library list, and a gear button on each model card jumps straight to it.

- **Import and copy OpenSCAD.** Code mode can import a local `.scad` file into a tab (200 KB limit) and copy the current code with one click.

- **AI setup hardening (#4).** Setup adopts an already restored/renamed runtime tree without markers, cleans old random staging folders, and reuses an intact downloaded archive after an interrupted attempt.

- **Release tooling.** Added `packaging/local_check.sh` for a full local gate (pytest, frontend tests, native check, bundle check), plus documentation for updating the pinned Node/Pi runtime and host smoke tests.

## 0.9.33 — Code tabs and the Variables drawer (2026-12-14)

- **Several files open at once in Code mode.** Each tab keeps its own code, undo history, scroll position, camera and variable values, and tabs survive a restart. Choosing an example opens it in a new tab, reuses the current tab when it holds nothing of yours, and asks before replacing one when all tabs are in use.

- **Variables drawer.** A resizable drawer beside the preview, opened from the sliders button in the preview toolbar, lists the file's top-level `name = value;` settings, grouped by `/* [Section] */` headers with their comments, with a search box. Your values are written into the code in place when rendering (line numbers stay the same, so error lines still point at your code), an error on an overridden value names the variable, and **Copy with my values** copies the code exactly as it was rendered.

## 0.9.32 — UI and UX polish (2026-12-13)

- **Fixed the light-mode code editor.** The syntax palette was hardcoded for dark backgrounds and nearly illegible on the light theme; it is now theme-paired, as are the focus, danger and accent text colors, so keyboard focus and error text stay readable in both themes. Primary buttons, tabs and badges also use a darkened gradient that passes text contrast in both themes.

- **The viewport is keyboard-operable.** Focus the preview and use arrow keys to orbit, `+`/`-` to zoom and `0` to fit, with a fading hint chip for pointer users. The gear menu panel is now fully theme-aware with proper popover behavior (Escape and outside-click close, focus return), and SpaceMouse state is visible on the gear itself.

- **Clearer feedback for renders and edits.** Export and Send to plate show busy state and cannot be double-submitted; the progress bar exposes real progress semantics; Code mode shows an "Edited — not rendered" badge and render errors offer a "Go to line" button; Reset now asks for confirmation instead of wiping tuned parameters on one click.

- **Faster library-to-parameters flow.** The sidebar keeps the parameter panel reachable without nested-scroll hunting, category filters collapse behind a "More" expander, and viewport toolbar buttons gained visible labels on wide layouts. Number fields validate on commit instead of per keystroke (no more silent resets), hints are real buttons, and segmented controls support arrow keys.

- **Responsive and accessibility fixes.** Phone layouts keep accessible names on icon-only controls, the stage toolbar scrolls instead of orphan-wrapping, touch targets grow at tablet/phone widths, Code mode stacks editor-first on small screens, infinite animations and camera damping respect reduced-motion preferences, and AI dialogs manage focus (trap, Escape, return) with an honest not-set-up state.

## 0.9.31 — Optional SpaceMouse navigation (2026-12-13)

- **Optional 3Dconnexion SpaceMouse support.** Six-axis navigation (pan, zoom, tilt, roll and rotate at the same time) with adjustable sensitivity and per-axis inversion, disabled by default and enabled from the viewport's gear menu. It uses the optional `hidapi` Python package; no HID binaries are bundled and no new mandatory dependencies are required, so regular mouse navigation works exactly as before when SpaceMouse is off or `hidapi` is unavailable.

- **Viewport gear menu.** The projection switch (Perspective/Orthographic), the SpaceMouse toggle and its settings now live behind one gear button at the top right of the viewport instead of floating controls. Perspective remains the default projection; orthographic is an explicit choice, available with or without SpaceMouse, and disabling SpaceMouse (including after a device or bridge error) restores perspective automatically.

## 0.9.30 — Editor select-all and button styling fixes (2026-12-13)

- **Fixed Select All in the code editor on macOS.** Cmd+A now selects the whole document instead of only the lines currently rendered on screen. CodeMirror renders just the visible lines, the host app's native Select All chose only those, and desktop WebKit (unlike Chrome) did not widen the selection back to the full file; the editor now applies the same widening check CodeMirror uses.

- **Fixed buttons losing their padding, rounded corners and font.** The global button reset in the stylesheet out-ranked the plain `.btn`, `.btn-sm` and `.pill` rules, so labels sat flush against square edges; those styles now live in `html:root` rules that win over the reset. The AI button and panel header also show their sparkles icon instead of a placeholder.

- **Release publishing** now uploads through the plugin-specific Orca Cloud endpoint.

## 0.9.29 — OpenSCAD setup fixes and viewer tools (2026-11-22)

- **Fixed renders with a release build of OpenSCAD.** `--enable=textmetrics` is now only passed to development snapshots; official releases (for example 2026.11-RC0) compile the `--enable` option out and every render aborted with `unrecognised option '--enable=textmetrics'`. Renders on the pinned snapshots are unchanged, and 2026.11+ builds no longer need the flag because `textmetrics()` is stable.

- **Fixed the one-time OpenSCAD setup on macOS.** An interrupted setup could leave the OpenSCAD disk image mounted read-only at `<cache>/darwin-universal/mnt`, after which every retry failed with `[Errno 30] Read-only file system` while clearing the install folder. Setup now mounts the image beside that folder, detaches a leftover image before clearing anything, and reports the exact `hdiutil detach` command if a volume stays busy. `hdiutil` and `ditto` are also declared while the plugin loads, so the first run no longer trips over worker-thread permission prompts.

- **Fixed the one-time OpenSCAD setup on Windows.** OrcaSlicer's plugin audit denies `.conf`/`.ini` files and paths with a `conf`/`config` component even inside its own data directory, so unpacking the downloaded Windows archive aborted on `fonts/05-osx-fonts.conf`. Setup now skips those optional fontconfig files; the rest of the verified install is unchanged.

- **Fixed automatic OpenSCAD setup failures.** OpenSCAD installed with the standard Windows installer is now found even when OrcaSlicer was launched from the desktop without the shell `PATH`; a dropped network connection is retried once; the aarch64 download can fall back to a newer published snapshot; and a failed setup now shows the underlying reason instead of a generic network hint.

- **Fixed a blank 3D preview.** The measurement markers were created from three.js's `Sphere` math type instead of `SphereGeometry`, which threw while the viewport mounted and left the stage empty even though the render itself succeeded.

- **Favorites and recently used models.** Every card has a star, the library has Favorites and Recent chips, and both lists survive a restart (invalid model keys are dropped when the catalog changes).
- **Shareable configurations.** The model panel’s Share button copies the current model and its parameter values as one short `orcad1:` string; pasting that string loads the same settings, with unknown or invalid values dropped by the catalog's validation.
- **Viewer upgrades.** The camera button saves a PNG snapshot to the exports folder, the ruler measures the distance between two clicked points on the model, and the viewing angle is remembered per model across restarts.
- **Smarter search and parameter editing.** Every word of a model search must match somewhere, `/` focuses the search and the arrow keys open results, a parameter search narrows the panels, and each parameter group has its own Reset.

## 0.9.27 — Pi detection, code highlighting and Gridfinity vase bins (2026-11-16)

- **Pi reuses an existing Windows global npm install.** OrcaCAD checks npm's per-user package directory and standard Node locations even when the GUI was launched without them on `PATH`, avoiding an unnecessary managed installation.
- **OpenSCAD code is syntax-highlighted.** The editor now uses CodeMirror 6 while preserving its run shortcut, Tab indentation, line numbers and error marker.
- **Gridfinity gains a vase-mode bin and base foot.** The 351-model catalog uses a pinned 1.x source for the vase model because upstream 2.0.0 no longer draws its side and back walls; bins and baseplates also expose missing shared parameters and carry upstream attribution.

## 0.9.26 — permissions are declared, not chased (2026-11-15)

- **The plugin declares its permissions while OrcaSlicer loads it.** A
  declaration is asked once on the main thread and stored (`orca.request_permissions`);
  the same request raised later from the render worker is denied instead and
  only posts a dialog. A fresh install therefore failed its first render while
  the user was still answering prompts, and every retry asked again: that is
  the stack of "Plugin permission request" dialogs. The plugin now asks for
  `threading` up front, plus either the OpenSCAD download host (nothing
  installed yet) or the exact render command (the verified install records its
  version and path, so the command can be spelled out at load). Renders and the
  one-time OpenSCAD setup then run without a prompt at all; builds from before
  the declaration API keep the old runtime prompts.
- **Building the child environment no longer probes the temp directory.**
  `tempfile.gettempdir()` creates and deletes a probe file in every candidate
  directory (`/tmp`, `/usr/tmp`, the AppImage mount, ...) to see which is
  writable. From a plugin worker thread those creates are audited, denied, and
  each one posted another permission dialog. The child environment now names
  `/tmp` (or `%LOCALAPPDATA%\Temp`) directly.

## 0.9.25 — an updated file in an old plugin folder always works (2026-11-14)

- **A half-updated folder install no longer hangs the tab at "Connecting".**
  OrcaSlicer installs plugins as a folder, so replacing `orcad.py` (or a cloud
  refresh) can leave the previous release's `openscad/` and `ai/` beside it.
  The new page then called a backend function that did not exist yet, the
  exception escaped `on_message` before a session was built, and every message
  - the greeting, the previews, the parameter list - failed the same way, so the
  page waited forever. `openscad/__init__.py` now records `BACKEND_VERSION` and
  the plugin ignores a backend folder whose release is not its own, using the
  copy embedded in `orcad.py` instead (nothing in the folder is touched).
- **A session that cannot start says so.** If creating the session still fails,
  the page receives an error message with the reason instead of showing
  "Connecting" for good.
- The version test now also pins `BACKEND_VERSION`, so a release cannot forget
  to update it.

## 0.9.24 — one permission prompt, no environment reads (2026-11-14)

- **A whole session now costs OrcaSlicer at most one permission dialog.** The
  plugin used to spawn two different OpenSCAD command lines (a `--version`
  probe, then the render), and the AI panel changed its command line with the
  chosen provider, model and thinking level. OrcaSlicer remembers a grant per
  exact command, so every variation asked again. The verified install now
  records the version it downloaded (the archive is checked against a pinned
  SHA-256, so running it to ask its version only produced a second prompt), and
  the AI process is started with one fixed command line: the system prompt
  lives in `<ai data>/system-prompt.md`, the model and thinking level are set
  over Pi's RPC, the sign-in helper reads its action from
  `auth-request.json`, the npm install always uses the same paths, and the
  installed Pi CLI is no longer started for a `--version` check.
- **Nothing is downloaded while OrcaSlicer starts.** Registering the tab used to
  begin the OpenSCAD download in the background; the setup now starts when the
  user asks for the first render, which is also when its progress is shown. The
  engine pill explains the one-time prompt instead of claiming a setup nobody
  started.
- **The plugin reads no environment variables.** Every child process gets an
  environment built from scratch - `HOME`, `TEMP`, `PATH` and `OPENSCADPATH`
  from constants and the home directory - so an API key, token or an AppImage's
  `LD_LIBRARY_PATH` in OrcaSlicer's process can never reach OpenSCAD, npm or
  the AI runtime. The per-user cache paths are derived from the home directory
  instead of `LOCALAPPDATA`/`XDG_CACHE_HOME`.
- **The embedded payload is documented.** The compressed backend that a
  single-file install unpacks is unavoidable (the installer accepts one `.py`),
  so it now carries `PAYLOAD.md`, a sorted list of every member with its size
  and SHA-256, and `native/mesh.c` ships beside the compiled mesh libraries it
  was built from. Reading the payload no longer requires decoding it.

## 0.9.22 — one permission prompt instead of one per change (2026-11-09)

- **Rendering no longer asks OrcaSlicer for permission on every change.**
  OrcaSlicer's plugin audit hook asks the user before plugin code starts a
  process and remembers the answer per exact command line. Every render used to
  build a new one: the parameter values went in as `-D` arguments and the output
  was a per-render file name, so each edit, each newly selected model and each
  restart asked again. The parameters and the model now travel in
  `<cache>/work/model.scad`, OpenSCAD always runs over that file and
  `<cache>/work/out.stl`, and the finished STL is moved into the
  content-addressed cache afterwards. The command line is therefore identical
  for every render, so the audit grant covers all of them. Catalog objects put
  the parameters after an absolute `include` of their wrapper, which keeps the
  wrapper's relative `use`/`include` paths resolving and produces byte-identical
  STLs (`pytest` compares them against the old `-D` command line).
- **A launch that OrcaSlicer denied is retried instead of reported as
  unavailable.** Off the main thread the audit hook denies the call that finds
  its permission dialog still open and saves the grant only once the user
  answers, so the first OpenSCAD launch on macOS surfaced as
  "OpenSCAD could not be started" - a `PermissionError` that read like a broken
  install. The version probe now tries once more after the dialog can have
  closed, and a real denial says to allow OpenSCAD in the permission dialog.
- **The macOS disk image is mounted at a fixed path** (`<cache>/mnt`) instead of
  a fresh temporary directory, so `hdiutil`'s audited command line repeats
  exactly and an approved install is not asked about again.
- **The test fakes set their own file mode.** Discovery rejects a command
  another user could write to, which made the common-location tests fail on
  machines whose umask is 002.

## 0.9.21 — the backend is checked before it is used (2026-10-18)

- **A half-unpacked backend is no longer permanent.** OrcaCAD unpacks its
  backend next to the user's data on first start, and the first file the import
  touches is `openscad/__init__.py` - which the unpack writes early. If that
  unpack was interrupted (an antivirus, a full disk, OrcaSlicer closed
  mid-start) the newer code saw the package "already there", imported the part
  it found, and failed forever after: this is what a Windows machine reported
  first as "Failed to activate OrcaCAD" (0.9.19) and then as an empty model
  library naming an `ImportError` (0.9.20). Every unpack is now checked file by
  file against the plugin's own copy and only marked complete once that passes;
  a tree that fails the check - or that will not import at all - is unpacked
  again instead of being used.
- **A folder install that has gone bad heals itself too.** If the backend beside
  `orcad.py` cannot be imported, OrcaCAD falls back to unpacking the copy that
  ships inside the plugin. Nothing the user installed is ever deleted.
- **Backend problems name the file.** The completion check reports which file was
  short, missing or unreadable, and that reason reaches the page when a render
  still cannot work, instead of a bare "unavailable".

## 0.9.20 — activation can no longer fail (2026-10-18)

- **The plugin now activates even when its bundled backend does not.**
  OrcaSlicer reports a plugin that fails to load as a dead plugin: no tab at
  all, and "Failed to activate" with the real traceback buried in a log. That
  is how 0.9.19 could work everywhere it was tested and still leave a Windows
  machine without a usable plugin. Anything that goes wrong while unpacking or
  importing the backend now leaves the plugin active, the tab open, and the
  reason written on the page instead of in a log.
- **The native mesh library is written only when it is used.** A single-file
  install used to unpack it with the rest of the backend, during activation.
  A DLL written at that moment is exactly the file an antivirus holds a lock
  on, and a locked file fails the unpack - and a failed unpack used to fail
  activation. The library is still inside the plugin, but it is written out on
  the first render that needs it (and reused after that).
- **`ctypes` is optional now.** The mesh fast path imports it on first use and
  gives up quietly if the interpreter forbids it, so a sandbox that disallows
  `ctypes` costs the C speed-up and nothing else. OrcaCAD renders on the
  Python path either way, byte for byte identically.
- **A last-resort page.** If building the page itself fails, the tab now shows
  a short page naming the error instead of staying white. OrcaSlicer calls
  `get_ui()` once, when the tab is first opened, and only logs a failure, so
  that one page has to be unable to fail.

## 0.9.19 — the tab opens again on slow machines: a 5x smaller page (2026-10-18)

- **The blank tab on slower Windows machines is fixed.** OrcaSlicer builds a
  plugin tab from one HTML string and hands it to the embedded browser in a
  single call, and that call fails above roughly 2 MB - the tab then stays
  empty and only the C++ side logs anything. 0.9.18's page had grown to 1.85 MB
  and sat inside that failure band. The page is now **336 KB** (plus a 120 KB
  catalog index) and everything heavy is fetched from the plugin while the page
  runs.
- **The model previews are no longer inlined into the page.** All 350 preview
  PNGs (425 KB of base64) used to be embedded in the HTML. A card now asks for
  its own preview once it scrolls into view, so the first paint carries none of
  them and scrolling loads a screenful at a time.
- **Three.js is no longer in the page either.** The viewer chunk (471 KB, 120 KB
  gzipped) is fetched over the plugin bridge when a render starts, and it can
  fall back to plain text for webviews without `DecompressionStream`.
- **Parameters arrive per object.** The 541 KB parameter/preset catalog used to
  be inlined with the page; the page now carries only the list itself and pulls
  one object's parameters when you select it.
- **First paint is 4-6x faster.** On a CPU-throttled browser the first
  contentful paint drops from 704 ms to 120 ms at 1x and from 2,780 ms to
  476 ms at 8x, and the 350-card grid paints in 585 ms instead of 1,255 ms at
  1x. A page that throws now shows an error panel with the message instead of
  unmounting to white, and the prebuilt previews and viewer chunk are read from
  the single-file archive without being unpacked (350 fewer files written on
  first start).
- **The mesh hot loop is native now.** Turning a rendered STL into a compact
  indexed mesh took about a millisecond per 1000 triangles in Python - a second
  of a large render. A small C library (`native/`, 3-50 KB per platform, no
  dependencies, no libc) does it in 84 ms for a 500k-triangle model, and ships
  inside the plugin for Linux, Windows and macOS. It is optional by design: if
  it cannot be loaded, the Python implementation runs with identical output.

## 0.9.18 — 200 more open source models, credited to their authors (2026-10-17)

- **The library more than doubles, from 150 to 350 parametric models.** Ten
themed batches of twenty cover kitchen & bath, workshop and hand tools,
electronics and cable management, toys and games, 3D-printer accessories,
cycling and car mounts, building and HVAC, science and lab, lighting and desk
decor, and mechanics, robotics and motion. The catalog now spans 32 categories,
2,003 parameters and 1,018 presets, and every object ships a rendered preview
thumbnail.
- **Every new model is a real, pinned upstream OpenSCAD project.** The
catalog's `libraries` map grew from 18 to **91 vendored trees**: each one keeps
its upstream `LICENSE` plus a `REVISION` file naming the pinned 40-character
commit, the license, the copyright holder and the exact vendored file list,
and `tests/test_backend.py` fails if a tree, a revision or a license ever
drifts from the catalog. Only permissive licenses are used (MIT,
BSD-2-Clause, BSD-3-Clause, Apache-2.0, CC0-1.0, CC-BY-4.0, Unlicense).
- **Model cards credit their upstream project.** Any object whose source lives
under `vendor/` now shows an info button whose popover names the library, its
license, its author and its repository; `NOTICE` and `THIRD_PARTY_NOTICES`
carry one block per vendored tree, and the library table in
`openscad/README.md` lists all 91 of them.
- **The attribution files are complete again.** The 91-tree table in
`openscad/README.md`, `NOTICE` and `THIRD_PARTY_NOTICES` were regenerated from
the catalog, so the eleven trees that had been vendored without a full notice
block are documented too, and the root README's category list matches the new
32-category catalog.

## 0.9.17 — Nameplate generator, text parameters and clickable model cards (2026-10-10)

- **A new Nameplate object turns typed text into a printable sign.** 43
  parameters cover the text (font, size, letter and line spacing, alignment,
  raised/engraved/cut-through/two-colour inlay), the plate (six shapes, size,
  thickness, corner radius, top bevel, raised border, auto-sizing to the text,
  fit-to-plate shrinking) and the mounting (screw holes with countersinks,
  magnet pockets, wall keyhole slots and a keyring hole). The catalog grows
  from 149 to **150 objects**, with six ready-made presets from a desk
  nameplate to a keychain tag.
- **The catalog has a `text` parameter type.** The frontend renders it as a
  textarea with a character counter and inline validation (non-empty, at most
  120 characters, 6 lines and no control characters), and the backend enforces
  the same limits in `validation.py`. `encode_define()` escapes strings into a
  quoted `-D` value, so multi-line text reaches OpenSCAD intact and a quote in
  the text cannot break out of the literal.
- **The nameplate measures its own text.** `runner.backend_args()` now enables
  the experimental `textmetrics()` builtin, and `nameplate.scad` splits the
  text into lines with 2023-compatible string handling, measures each line and
  lays the block out itself - so auto-sizing, fit-to-plate and per-line
  alignment work on OpenSCAD 2023.09 and newer. If metrics are unavailable the
  model still renders with approximate advances.
- **Model cards are selectable again.** v0.9.14's card redesign dropped the
  card's `onClick`, so clicking a model did nothing; the handler (and
  `aria-pressed`) are restored, and the choice persists as before.

## 0.9.16 — Catalog expansion: 100 more open source models (2026-10-10)

The library grows from 49 to **149 objects** across 13 new categories, all of
them vendored upstream OpenSCAD sources with pinned revisions, REVISION files
and full attribution in `NOTICE` and `THIRD_PARTY_NOTICES`.

- **Eleven new upstream libraries are vendored** under
  `openscad/vendor/<name>-<revision>/`: `cfinke/LEGO.scad`,
  `jaydee69/open-bricks-technic`, `revarbat/BOSL`, `Irev-Dev/Round-Anything`,
  `rcolyer/smooth-prim`, `mrWheel/YAPP_Box`, `mmalecki/catchnhole`,
  `mmalecki/openscad-knobs`, `mmalecki/openscad-bicycle-mounts`,
  `eclecticc/ParametricCase` and `adrianschlatter/RocketFins`. Every tree keeps
  its upstream license file and a REVISION file naming the pinned commit, the
  license, the copyright holder and the vendored file list; the same revisions
  are registered in `catalog.json`'s `libraries` map, so the catalog and the
  vendored sources cannot drift apart.
- **New categories and objects.**
  - *Building* - 13 LEGO-compatible bricks, plates, tiles, slopes, round
    bricks, wing bricks and baseplates.
  - *Technic* - 12 open-bricks liftarms, axles, pins and connectors.
  - *Mechanical* - 19 BOSL gears and racks, dovetail joiners, linear bearing
    housings, threaded rods and nuts, metric screws, a NEMA17 mount plate and
    chamfered blocks.
  - *Rounded shapes* - 10 Round-Anything prisms, bars, tubes, plates and pegs.
  - *Smooth shapes* - 9 smooth-prim cylinders, cubes, walls, filleted and
    chamfered holes and cut corners.
  - *Cases* - 8 YAPP_Box project boxes, from a slim small case to a large one
    on a nearly full bed.
  - *Fasteners* - 6 catchnhole nut catches and screw, hex head and countersunk
    coupons.
  - *Controls* - 4 knobs, three star and one round with a nut catch.
  - *Cycling* - 2 bicycle mounts, a bottle cage plate and a handlebar clamp.
  - *Computer hardware* - 5 ParametricCase vent panels, a heatsink and a USB
    cutout panel.
  - *Rocketry* - 4 airfoil fin sets and single blades.
  - *Rack hardware* - 7 more rackstack catalog trays, from a slim DVD tray to a
    switch tray, a rear fan mount and an enclosed box holder.
- **Every new object is verified by a real render.** `tests/test_backend.py`
  renders all 149 objects with OpenSCAD in CI, the thumbnail renderer produced
  a preview for each of them, and all 100 new wrappers, parameters and presets
  follow the same catalog invariants as the existing 49.
- **Twelve new icons** in `frontend/src/components/Icons.jsx` for the new
  categories: brick, gear, wrench, screw, sphere, pillow, rocket, server, dial,
  chip, bike and a cube fallback.

## 0.9.15 — Model cards with a large preview header (2026-10-09)

- **Every model in the library is a card with its preview on top.** The
  thumbnail is no longer a 56x44 chip next to the name: `.object-thumb` is now a
  square that fills the full card width (`aspect-ratio: 1`, the image inset to
  80% with `object-fit: contain`, so a wide baseplate and a tall post both fit),
  separated from the text by a hairline border.
- **Name, category and a short description sit underneath.** The card is a
  `.object-body` block: the catalog `short` name, then the category in small
  caps, then the object's `description` - the same text that was already in the
  tooltip and the parameter panel - clamped to three lines. The clamp always
  reserves three lines (`min-height: 4.05em`), so every card in a row keeps the
  same height no matter how short the text is. Long descriptions keep their full
  text in the tooltip.
- **The sidebar still resizes exactly as before.** The drag handle, its
  pointer-capture tracking, the arrow-key/Home/End steps, the 260px-60% clamp in
  `frontend/src/sidebar.js`, the persisted `sidebarWidth` and the `--side-w`
  variable every layout reads are untouched. Widening the sidebar still reflows
  the list: `.object-list` now uses `minmax(150px, 1fr)` instead of 190px, so
  the auto-filled grid holds one column at the minimum width, two at 400px,
  three at 640px and four at the 720px maximum.
- **The scroll region follows the taller cards.** Instead of a fixed 2.5 rows of
  62px (171px), `.object-scroll` is capped at `clamp(280px, 46vh, 540px)`: a
  little over two card rows, with the row cut off in half as the cue that more
  models are below, and the same two responsive overrides as before.

## 0.9.14 — Resizable sidebar, responsive grid, model previews (2026-10-09)

- **The sidebar is resizable.** A 12px handle fills the gap between the library
  and the viewport: drag it (or focus it and press the arrow keys) and the width
  is kept between 260 px and 60% of the window, remembered in the saved
  settings. Both workspace layouts follow it, including the two-row layout
  OrcaSlicer falls back to on narrower windows.
- **The model list turns into a grid as it grows.** Rows stay 62 px tall, but the
  list now fills as many 190 px columns as the width allows - one column at the
  default width, three at 690 px - instead of stretching a single row. The
  scroll region still shows exactly two and a half rows, so a wide sidebar shows
  two or three times as many models at once.
- **Every model has a rendered preview and a short name.** `dev/thumbs.py`
  renders each catalog object with its default parameters from a fixed isometric
  camera, keys out OpenSCAD's background to transparency and crops it to the
  model; the 49 thumbnails add about 44 KB. The list shows the thumbnail, the new
  `short` catalog name (`Bin`, `Chess queen`, `Ventilated plate`) and the category;
  the full name and description stay in the tooltip and the parameter panel.

## 0.9.13 — A compact model list (2026-10-09)

- **The model library is a single-column list again, capped at two and a half
  rows.** The two-column grid filled every bit of the sidebar it was allowed to
  (up to 52vh, a dozen cards at once); the list now scrolls inside a 206 px
  viewport - two models fully, the third cut in half - so the parameter panel
  keeps its place. The half row is the cue that more models are below, and rows
  are a fixed 76 px so a long model name cannot change how many fit.
- Search, category chips, the result count, the keyboard-focusable scroll region
  and the styled thin scrollbar are unchanged.

## 0.9.12 — The cache moves into OrcaSlicer's data directory (2026-10-09)

- **The plugin permission dialog is gone, and with it the load failure on
  Windows.** OrcaCAD unpacked its OpenSCAD backend, tab icon, OpenSCAD build and
  Node runtime into `%LOCALAPPDATA%\orcad`, `~/Library/Caches/orcad` or
  `~/.cache/orcad` - outside the only root OrcaSlicer's plugin sandbox trusts.
  OrcaSlicer therefore asked before every one of those writes, and it never
  remembers "create" grants, so the question returned on every start. Worse,
  OrcaSlicer denies an audited call that arrives from a worker thread before the
  answer can arrive: the backend unpack failed, the module import failed, and the
  OrcaCAD tab stayed closed no matter whether you clicked Yes or No.
- **Everything now lives in `<Orca data dir>/orcad`**, derived from the plugin's
  own location (OrcaSlicer always installs plugins under
  `<data dir>/orca_plugins/`), which the sandbox pre-approves. The OpenSCAD
  download and the AI runtime are given the same root explicitly instead of
  recomputing it, so no part of the plugin writes outside it. The old per-user
  caches stay usable as a fallback when the module is loaded outside OrcaSlicer,
  and the old folders are simply left behind.
- The macOS `.dmg` install mounts the disk image inside the cache folder instead
  of the system temp directory, which the sandbox audits the same way.
- Upgrading starts the caches over: the first render after the update downloads
  OpenSCAD again, an existing **Install pi** setup is re-provisioned, and a Pi
  sign-in made under the old folder has to be repeated. Nothing is deleted - the
  old `orcad` folder is simply no longer used.

## 0.9.11 — Expanded model catalog (2026-10-05)

- **49 models in six categories.** Gridfinity grew from two objects to 19
  (bins, baseplates, blocks, pockets, baskets, a full chess set, glue stick,
  silverware, socket holder, FLSUN Q5 cup) and three more categories joined it:
  Organization, Cases and Panels. Fasteners and Basics came along with the
  pinned libraries they need.
- **The model list scrolls.** 49 objects no longer fit the tab, so the catalog
  list is its own capped, keyboard-focusable scroll region (`role="group"`,
  labelled "Models") with a styled thin scrollbar instead of growing the page.
- **Seven pinned upstream libraries.** Gridfinity Rebuilt, gridfinity_openscad,
  openscad-gridfinity-block, gridfinity-basket-openscad, threads-scad, splitflap
  and rackstack are vendored unmodified under `openscad/vendor/`, each with its
  upstream `LICENSE` and a `REVISION` file naming the commit, the license, the
  copyright holder and the vendored file list. `NOTICE` and
  `THIRD_PARTY_NOTICES` carry the attribution; `tests/test_backend.py` fails if
  a revision drifts from `catalog.json` or a license file goes missing.
- **Multi-library code mode.** `OPENSCADPATH` now holds every library root,
  joined with the platform path separator and ordered so `include <src/...>`
  still resolves Gridfinity Rebuilt first. The render cache key includes every
  pinned revision, so upgrading one library cannot serve another's cached STL.
- **Presets and tags.** Every object carries a `tags` list for search and a
  `presets` list of named parameter sets; a preset applies on top of the
  current values, shows as active until you edit a value, and can never set an
  illegal combination of options. All 153 presets are validated against their
  object's own parameters by the test suite.
- **Original models.** battery holder, PCB mount, cable clip, device stand,
  wall hook, bit holder, drawer divider and wall plate are new `.scad` written
  for this plugin, alongside the six original shapes.
- **Split-flap flap cards are blank by design.** Upstream draws the flap
  letters with `text()` and reaches its Roboto/Epilogue fonts through files that
  are not vendored, so every render of those models ended in
  `Can't read font` errors. The flap card is now built from upstream's
  font-free dimension files plus its own `flap_2d()` outline - byte-identical
  card geometry, no font dependency, score it and write the characters by hand.
  The connector case and the front panel are dropped from the catalog for the
  same reason: upstream's `combined_front_panel.scad` reaches the font files
  through its own include chain, so it can only be exposed once that is split
  upstream. Their font-free parts - the spool, the jigs and the flap itself -
  all stay.

## 0.9.10 — Renamed to OrcaCAD (2026-10-04)

- The plugin is now **OrcaCAD**. "OrCAD" is a registered trademark of Cadence
  Design Systems, so the display name no longer uses it: the tab, the plugin name
  in the Plugins dialog, the page header and window title, the AI panel labels,
  every message the plugin shows, the README and the release guide.
- Installs keep updating in place. The plugin key is OrcaSlicer's, derived from
  the file stem for a local install and from the cloud UUID for a cloud install,
  so the file names (`orcad.py`, `orcad_any.py`) and the repository name are
  unchanged - renaming those would break the cloud connection and the upload
  suffix rule.
- The on-disk locations also keep their names on purpose: `%LOCALAPPDATA%\orcad`
  and its siblings hold the downloaded OpenSCAD build, the private Pi agent
  credentials and the render cache, and the `orcad.settings` localStorage key
  holds the UI settings. Renaming any of them would make every existing install
  start over.

## 0.9.9 — Publishing matches the setup guide

- The publish workflow is now named `Publish to OrcaCloud` with the guide's job
  permissions, since the OIDC token carries the workflow name.
- Publishing can be re-run by hand: with no tag and no release event the script
  falls back to the newest published release, so a rejected publish is one
  **Run workflow** click away instead of a new tag.

## 0.9.8 — OrCAD tab icon and name, refined holes opt-in

- The tab now reads **OrCAD** instead of `orcad`, matching the plugin's display
  name in the Plugins dialog and on Orca Cloud. The plugin key (`orcad`) and the
  file name are unchanged, so installs keep resolving the same way.
- The tab carries the plugin logo. `get_icon()` returns `orcad-icon.png` from
  beside `orcad.py` when it exists and otherwise unpacks the embedded copy into
  the per-user cache (`%LOCALAPPDATA%\orcad`, `~/Library/Caches/orcad`,
  `~/.cache/orcad`) and returns that path. A failure there is silent: the tab
  simply draws no icon, which is what an empty path means upstream.
- Gridfinity **refined holes are now off by default**. They change the base
  profile of every bin, so a fresh bin is the classic one unless refined holes
  are switched on; magnet holes still conflict with them.

## 0.9.7 — Publish from the workflow Orca Cloud knows

- The GitHub release now carries `orcad_any.py` next to `orcad.py` (identical
  bytes): `orcad_any.py` is the name carrying the universal target suffix that
  Orca Cloud requires, so an upload or a release picked up from GitHub finds a
  valid file whichever name it looks for.
- Publishing to Orca Cloud moved out of `ci.yml` into
  `.github/workflows/publish-orcacloud.yml`, the release workflow named in the
  portal connection, and now also runs on the tag push itself. The API rejects a
  token from a workflow that is not the connected release workflow with
  "A valid GitHub Actions OIDC token from a connected release workflow is
  required.", which is what publishing from `ci.yml` was hitting.
- The publish step reports which workflow it ran as when the API rejects the
  identity, so the connection can be matched against the run that failed.

## 0.9.6 — Diagnosable release runs

- The Orca Cloud publish step now reports its failure as a GitHub Actions
  annotation with the API's own message, so a rejected publish is visible in the
  run summary instead of only in the job log.
- Creating the GitHub release is idempotent: re-running the release job refreshes
  the notes of an existing release instead of failing, so a failed publish can be
  retried.

## 0.9.5 — Backend unpacked to a short cache path

- The embedded OpenSCAD backend is now unpacked into the per-user cache
  (`%LOCALAPPDATA%\orcad\backend\<hash>`, `~/Library/Caches/orcad/backend`,
  `~/.cache/orcad/backend`) instead of `.backend/` beside `orcad.py`. A plugin
  installed from Orca Cloud lives in
  `orca_plugins/_subscribed/<user>/<uuid>/`, which is already ~160 characters;
  together with the vendored Gridfinity paths the deepest extracted file reached
  270 characters, past Windows' 260-character limit, and the single-file plugin
  failed to load from there with an import error that carried no detail.
- If the unpacked tree cannot be renamed into place (a Windows lock, or another
  process winning the race) the complete staging tree is used instead of being
  deleted, so a load never ends up pointing at a directory that does not exist.
- An unpack failure now raises a message naming the target directory instead of
  surfacing an empty import error in the Plugins dialog.

## 0.9.4 — Release automation

- Added GitHub Actions CI on Linux, Windows and macOS: frontend tests, the
  pytest suite and `packaging/bundle.py --check`, which fails when the committed
  `frontend/dist/index.html` or the blobs embedded in `orcad.py` are stale.
- Pushing a `v*` tag now publishes a GitHub release with the verified
  `orcad.py` attached and the matching CHANGELOG section as release notes.
- Made the test suite run on Windows: fake OpenSCAD/Pi binaries are created as
  `.cmd` wrappers there, POSIX file-mode assertions and shebang-only bootstrap
  tests are skipped, and the POSIX send-to-plate test pins the platform.
- Fixed the embedded backend archive recording the build host: `ZipInfo`
  defaults `create_system` to Windows, so a Windows or macOS build produced
  different blob bytes than the committed one. The archive is now byte-identical
  everywhere, with a regression test.
- Documented the release procedure in `RELEASE.md` and documented installing a
  released file with **Plugins ▾ Install local plugin**.

## 0.9.3 — Corrected Windows plate handoff

- On Windows, send the saved STL through OrcaSlicer's in-process
  `WM_COPYDATA` handler from the render worker, using the upstream
  `wxWindowNR`/instance-property discovery and C-style escaped UTF-16 payload.
  Orca queues the received path for its normal `Plater::load_files()` importer;
  the synchronous message return does not confirm the import completed.
- Corrected the executable fallback to pass the STL as a positional file
  argument without `--single-instance`. Upstream's CLI parser rejects that flag
  before GUI startup (`CLI_INVALID_PARAMS`, -2); GUI single-instance behavior is
  selected from Orca's app configuration. macOS keeps `open -a`.
- Verified the same Windows IPC pattern in the public Gridfinity Orca plugin and
  OrcaSlicer Model Search plugin. Added mocked Windows protocol and fallback
  tests; real Orca/Windows runtime testing is still required.

## 0.9.2 — Windows plate handoff

- Attempted the `--single-instance <file>` executable route. Source review for
  0.9.3 found that Orca's CLI parser rejects this flag before GUI startup and
  returns -2, so this release's Windows fallback could not work as intended.
- On Windows, create the child without a console, wait for the process to exit,
  and report timeout/nonzero-exit failures instead of claiming the file was
  sent. Success messaging said to verify the plate.
- Documented Windows handoff troubleshooting and tested `.stl` file handling
  in OrcaSlicer's normal file-open forwarding source.

## 0.9.1 — In-app provider setup

- Added orcad-managed Pi OAuth/subscription and API-key sign-in/sign-out using Pi's SDK auth API and private `auth.json`.
- Added custom OpenAI-compatible endpoints for Ollama, LM Studio, vLLM, and similar services, with optional `/models` discovery and 0600 key files.
- Added provider status/model settings and transient authentication dialogs; saved credentials are not returned to page state or logs.
- Improved provider settings, Revert/New chat buttons, and the prompt Send button layout.

## 0.9.0 — Integrated AI OpenSCAD assistant

- Added an optional Pi coding agent to Code mode with streaming chat, thinking,
  tool activity, code updates, revert, Stop, and New chat.
- Added SHA-256-pinned Node.js 24.21.0 provisioning and exact Pi 0.87.1 npm
  installation in a private per-user cache; existing Pi login or an orcad-owned
  provider key can be used.
- Restricted the agent to `model.scad` file tools and added a local Manifold
  OpenSCAD render tool that reports diagnostics and model bounds.
- Added worker-thread setup/configuration, progress, cancellation, and RPC
  lifecycle handling. Prompts and source are sent to the selected AI provider;
  renders remain local.

## 0.8.0 — OpenSCAD-only overhaul

- **One CAD engine.** Every model is rendered by OpenSCAD. build123d, OCP and
  NumPy are gone from the plugin's dependencies, so installing it no longer
  pulls hundreds of MB of wheels and can no longer fail because no OCP wheel
  exists for OrcaSlicer's Python. Box, Cylinder, Tube and Mounting plate were
  ported to `.scad`. Code mode is now an OpenSCAD editor that can
  `include <src/...>` the bundled Gridfinity library.
- **Fast renders.** Uses the Manifold kernel (about 50x faster than CGAL for
  Gridfinity) plus a size-bounded, content-addressed STL cache. Exporting after
  a preview is instant.
- **Reliable setup.** The Linux AppImage is extracted, so FUSE is no longer
  needed. If the pinned snapshot is deleted upstream, the newest one is
  verified against its published digest. The header reports download progress,
  failed setups are retried on the next render, and the previous install is
  reused without touching the network.
- **Readable errors.** OpenSCAD's stderr is captured. Syntax errors report the
  line (highlighted in the editor), 2D or empty results are explained, and the
  full output is shown in a console. Validation errors point at the exact
  parameters, both client-side and server-side.
- **Send to plate** opens the STL with OrcaSlicer (`open -a` on macOS); the
  Windows `--single-instance` attempt was corrected in 0.9.3 after source review
  showed the CLI rejects that flag.
- **3MF export** for every model, alongside STL.
- **New UI.** Gradient styling that follows OrcaSlicer's light/dark theme, and
  a responsive layout (three columns, two columns, then a single stacked
  column). Adds object cards, grouped parameters, sliders with number fields,
  switches, segmented options, orbit/pan/zoom with standard views, wireframe,
  edge and plate toggles, and toasts.
- **Fixes:** a WebGL failure no longer blanks the page (software fallback).
  React no longer wipes the canvas when a notice appears. Host-injected
  element CSS can no longer restyle the controls, which also let Tailwind go.
  Parameters are kept per object. Previews are debounced, and the newest
  preview wins. Windows renders no longer flash a console window. The host's
  `LD_LIBRARY_PATH` and similar variables no longer leak into OpenSCAD. The
  backend is loaded under a private module name so it cannot collide with
  other plugins.
- **Smaller, stricter protocol.** `hello` / `engine` / `render` / `cancel` /
  `open_exports` messages. Meshes travel as base64 float32/uint16 buffers
  instead of JSON number lists (several times smaller).
- **Dev server** (`dev/serve.py`) that simulates the host for browser work,
  and a simpler deterministic bundler. The build123d geometry-verification
  harness and compatibility matrix were removed along with the engine.

## 0.7.0 — Supported release and parity notes (Supported versions)

- 0.7.0 is the single plugin release version. `compatibility.json` is the
  version authority; `orcad.py`, frontend package metadata, and this release
  documentation are synchronized to it.
- Declared the tested Python, build123d, OCP, NumPy, Node.js, npm, and pytest
  constraints, the external OpenSCAD `>=2023.0` requirement for Gridfinity,
  the Nightly `main` Pages API target, and the stable 2.4.2 limitation.
- Replaced the page with a React + Tailwind app and committed the self-contained
  `frontend/dist/index.html` artifact. Node is needed only to rebuild it, not to
  run the plugin.
- Added a direct Three.js WebGL viewport with indexed binary-STL decoding,
  demand-driven rendering, disposal, wireframe/spin controls, and latest-only
  request handling. The page has no runtime CDN dependency.
- Added the reusable vendored OpenSCAD/Gridfinity backend. Bin/Baseplate
  object-mode requests use the pinned upstream entry files, strict catalog
  validation, safe argv lists, draft/balanced/final quality profiles,
  cancellation, timeout handling, and an opt-in content-addressed STL cache.
  The release bundler embeds the backend and pinned `.scad` source so the
  single-file `orcad.py` install retains Gridfinity support.
- Added a silent startup bootstrap for missing or too-old OpenSCAD: it reuses a
  supported system executable or downloads a pinned official per-user artifact,
  verifies its SHA-256 digest, and avoids sudo/admin package-manager actions.
- Preserved build123d for simple predefined objects and trusted Code mode;
  upstream object mode currently exports STL only. The complete upstream mesh
  is transported for preview rather than being silently decimated.
- Added AGPL-3.0-only licensing for original project code, separate React,
  Three.js, Tailwind, and build-tool notices, and retained the upstream
  Gridfinity MIT license and attribution unchanged.

## 0.6.0 — Object files are build123d programs

- Each `objects/<name>.py` is now a real runnable build123d program; the UI
  spec is extracted from `# spec:` comments on its parameter variables
  (e.g. `WALL = 1.2  # spec: number label=Wall unit=mm min=0.8 max=2.4 step=0.2`).
- The bundler also generates the dropdown spec block in the page, so objects,
  editor code, params and UI all come from the single file — zero drift.
- Param values are baked into the program's own variable lines; the Code
  Editor shows the actual object file with your values in it.

## 0.5.1 — Gridfinity comparison harness

- Bin + baseplate were rewritten as ports of
  kennetek/gridfinity-rebuilt-openscad (file:line citations inline).
  Fixed geometry deltas found by STL comparison: off-center cells,
  flat-bottom slab, buried single magnet hole, box sockets, and square-only
  lip.
- The recorded OpenSCAD comparison covered footprint, foot taper, and magnet
  positions within the stated tolerances. It also recorded known deltas,
  including the nominal 4.4 lip and volume differences from omitted interior
  fillets. This remains approximate parity, not an upstream certification.
- Predefined objects now live in `objects/*.py` (one file each), bundled
  into `orcad.py` via `packaging/bundle.py` (`--check` enforced by tests).

## 0.5.0 — Editor mirror + Rebuilt-style Gridfinity port

- Code Editor mirrors the Objects tab: selecting an object or moving any
  slider instantly rewrites the editor code (pure codegen `code` command, no
  CAD run); invalid intermediate states keep the last good code, hand edits
  are never clobbered except by your own object/param changes.
- Gridfinity Bin ported to Rebuilt-style geometry: lofted tapered stacking
  feet with true 45° chamfers (was: stepped boxes), tapered stacking lip ring
  that actually nests the feet above (was: straight frame that blocked them),
  new divider walls (DX/DY), front scoop notch. Magnet holes unchanged.
- Gridfinity Bin preselected on open; editor opens showing its code.

## 0.4.0 — Live preview + Send to plate

- Live preview for Objects: debounced rebuild on slider/param change (650ms),
  export-free, with seq guard dropping stale results; errors shown subtly in
  the preview header without clearing the last good mesh. Tab opens already
  rendering the default Gridfinity Bin.
- Send to plate: exports STL and requests the OS default app so
  OrcaSlicer's single-instance handling may load it onto the build plate.
  The host has no plate-mutation API on `main`; file association and host
  behavior are therefore experimental/host-dependent. One audit prompt on
  first use, then remembered; drag-and-drop fallback kept and documented.

## 0.3.0 — Self-contained modern UI + Gridfinity

- UI reworked: 100% inline CSS (no framework CDN — Orca's WebView
  does not reliably load external stylesheets), dark-first theme adapting via
  `--orca-*` vars; only Monaco still uses CDN, with textarea fallback.
- Objects tab: searchable predefined-object dropdown (Box, Cylinder, Tube,
  Bracket, Gridfinity Bin, Gridfinity Baseplate) + styled sliders/checkboxes.
- New: spec-based Gridfinity Bin (42mm grid, 7mm units, stepped stacking foot,
  optional lip + 6x2 magnet holes) and Gridfinity Baseplate (sockets + magnets).
- Stateful defaults: Gridfinity Bin preselected; Gridfinity example in editor.
- int/bool parameter types with validation.

## 0.2.0 — Modern UI + always-on preview

- Bootstrap 5 UI (jsdelivr CDN, Orca `--orca-*` theme mapping, offline fallback).
- Left panel switches between Primitives and Code Editor tabs; single Run + Export acts on the active tab.
- Monaco code editor with plain-textarea fallback when the CDN is unreachable.
- Persistent 3D preview (dependency-free canvas renderer: orbit/zoom/spin/wireframe) fed by a decimated server-side tessellation payload; stats-only fallback.
- Exports unchanged (STL/STEP/3MF to plugin-local `exports/`).

## 0.1.0 — MVP

- Top-level CAD tab via `orca.pages.PagesPluginCapabilityBase` (FilamentHub-style).
- Parametric primitives: Box, Cylinder, Tube, Bracket-with-holes (sliders + validation).
- Code editor + 3 built-in examples, `result = ...` convention.
- Export STL (`export_stl`), STEP (`export_step`), 3MF (`Mesher`) to plugin-local `exports/`.
- Worker-thread exec, progress + result/error posts, audit-friendly paths.
- Script-capability fallback with upgrade message on builds lacking `orca.pages`.
