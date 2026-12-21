# Releasing Mintplate

A release is one commit on `main` that passes every check, plus a `v*` tag.
Pushing the tag makes GitHub Actions verify the tag on Linux, Windows and
macOS. Creating the GitHub release afterwards (with user credentials, see
step 3) publishes the bundled `orcad.py` to GitHub and, via
`publish-orcacloud.yml`, to Orca Cloud.

## 1. Prepare

```sh
cd frontend && npm ci && cd ..
python3 native/build.py --check          # the C fast path ships inside the plugin; rebuild with `python3 native/build.py`
python3 packaging/bundle.py --release   # build frontend, embed into orcad.py, run every test
python3 packaging/check.py              # the CI gate: pytest, then the bundle freshness check
```

`--release` runs `python3 -m pytest -q tests` and `npm test`. The OpenSCAD
render tests skip unless a 2023+ `openscad` is on `PATH`.

When hosted CI is unavailable, run the same local gate before tagging:

```sh
sh packaging/local_check.sh
```

It runs backend pytest, frontend `npm test`, the native-library check and the
bundle freshness check in one pass. A tag must not be pushed while it fails.

`native/build.py --check` needs no compiler: it verifies that every platform's
library is present, well formed and loadable here. Rebuild the libraries with
`python3 native/build.py` (needs zig, see `native/README.md`) after changing
`native/mesh.c`, and never edit a binary by hand - CI loads the committed
library for each OS it runs on and compares its output against the Python
implementation.

## 2. Bump the version

The version appears in four places and `tests/test_bundle.py::test_versions_agree`
enforces that the first three match:

| File | Field |
|---|---|
| `orcad.py` | `# version = "…"` in the PEP 723 block **and** `PLUGIN_VERSION = "…"` |
| `frontend/package.json` | `"version"` (mirror it in `frontend/package-lock.json`) |
| `README.md` | version in the title |

Then add a `## <version> — <title>` section at the top of `CHANGELOG.md`.
`python3 packaging/release_notes.py v<version>` prints that section and exits
non-zero when it is missing, so a tag without notes fails the release instead of
publishing an empty description.

Rebuild after every change to `frontend/`, `openscad/`, `ai/`, `native/mesh.c`
or the version header: `python3 packaging/bundle.py`. `--check` in CI compares
the committed `orcad.py` against a fresh build, so a forgotten rebuild fails the
tag.

A release is published only if the whole matrix is green, so run
`python3 packaging/check.py` (pytest plus the bundle check) before tagging.

## 3. Commit, tag, push

```sh
git add -A
git commit -m "Release v0.9.4"
git push origin main
git tag -a v0.9.4 -m "v0.9.4"
git push origin v0.9.4
```

Wait for the tag's `verify` matrix to pass at
<https://github.com/yazdannl/orcad-plugin/actions>, then create the GitHub
release with your own credentials (the `gh` CLI is signed in as you):

```sh
python3 packaging/release_notes.py v0.9.4 > notes.md
cp orcad.py orcad_any.py
gh release create v0.9.4 --title "Mintplate v0.9.4" --notes-file notes.md orcad.py orcad_any.py
```

Creating the release triggers `publish-orcacloud.yml` on the `release` event,
which uploads `orcad_any.py` to Orca Cloud. The release must NOT be created
by CI with the built-in `GITHUB_TOKEN`: GitHub does not start workflow runs
for events created by that token, and the Orca Cloud API rejects OIDC tokens
from tag-push and `workflow_dispatch` runs with 401 (verified live) - only
release-event tokens are accepted. To retry a failed publish, re-run the
failed release-event run in the Actions UI (or `gh run rerun <id>`); do not
re-dispatch the workflow.

## 4. Check the release

`https://github.com/yazdannl/orcad-plugin/releases/tag/v0.9.4` should list
`orcad.py` (about 440 KB) with the CHANGELOG section as notes. Download that
file and install it with **Plugins ▾ Install local plugin**, or drop it into
`<Orca data dir>/orca_plugins/orcad/orcad.py`; OrcaSlicer 2.4.2 or newer
(including Nightly) is required, and the plugin must be activated in the Plugins
dialog.

## Orca Cloud

The plugin is published in the [Orca Cloud](https://cloud.orcaslicer.com)
Plugin Hub. A one-time setup in the web UI is required: in **Plugins → Shared
Plugins → Edit plugin → GitHub publishing**, connect `yazdannl/orcad-plugin`.
Nothing else is stored: each release authenticates with a GitHub-signed OIDC
token, so there is no secret in this repository.

After that, tagging a release publishes both places:

- `publish-orcacloud.yml` runs on `release: [published]` only. It checks out
  `packaging/publish_orcacloud.sh` from the default branch (so script fixes
  also apply to already-tagged releases) and uploads `orcad_any.py` to the
  plugin-specific release URL shown in Edit plugin → GitHub publishing
  (`https://api.orcaslicer.com/api/v1/plugin-publish/plugins/34116d80-1599-4b6c-a577-28d205457fcf/releases`).
  A reconnected repository has not published through the generic endpoint yet,
  so it must use this URL.

The script refuses a tag that disagrees with the plugin's own `version`, and
fails with a readable reason otherwise: HTTP 401 means the repository is not
connected to this plugin (or the connection was just changed), and a version
error means the tag is not higher than the published one. On a 401 the run
also prints the OIDC token's public claims (`sub`, `repository`, `repository_id`, `workflow_ref`) next to the
portal's **Connected to …** line, so a link that exists but still gets rejected
can be compared claim by claim instead of guessed at. Orca Cloud requires the uploaded filename to end
in a supported target OS/arch suffix, hence the `orcad_any.py` copy of
`orcad.py` (universal, pure Python).

## Updating the pinned Node.js AI runtime

`ai/bootstrap.py` pins Node.js (`NODE_VERSION`, `NODE_HASHES`); the managed Pi
install always resolves `@earendil-works/pi-coding-agent@latest` from npm when
no system Pi is present. To update Node.js:

1. Pick a Node.js LTS release and copy the official SHA-256 for every platform
   in `NODE_HASHES` from `https://nodejs.org/dist/v<version>/SHASUMS256.txt`.
2. Update the matching Node version in `.github/workflows/ci.yml`.
3. Run `sh packaging/local_check.sh` and smoke-test AI setup on a clean cache,
   including cancel and retry.

## Host smoke test before a release

Automated tests mock the OrcaSlicer host. On a real host, check at least:

- **Windows:** open the tab, render a model, Export, Send to plate (IPC toast
  and fallback), Open folder, and AI setup on a clean cache with retry/cancel.
- **Linux Wayland/X11:** Send to plate, Open folder, and the viewport Reset/Fit
  controls.
- **macOS:** Send to plate, Open folder, and Reset/Fit.

Record any platform you could not test in the release notes instead of
assuming it works.

## Notes

- Tag order matters: push `main` first, so the tag cannot point at an unpushed
  commit.
- A tag that never produced a release (CI failed, or the tag was a mistake) can
  be deleted and recreated: `git push --delete origin v0.9.4`. Once a release
  exists, never move a published tag; roll forward with a new patch version.
- There is no changelog or version handling inside the plugin itself beyond the
  metadata above; the Plugins dialog reads it from there.
