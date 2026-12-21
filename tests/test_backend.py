"""OpenSCAD backend: catalog, validation, argv, logs, meshes and the runner."""
from __future__ import annotations

import json
import os
import re
import struct
import threading
import time
import zipfile
from pathlib import Path

import pytest

from openscad import (CATALOG, BackendError, OpenSCADRunner, backend_args, build_argv, clean_log, credit_for, defaults,
                      encode_define, index_payload, index_stl, probe_openscad, program, source_path, spec_payload,
                      triangle_count, validate_parameters, write_3mf)
from openscad.catalog import LIBRARIES, LIBRARY_DIRS, LIBRARY_SEARCH_PATH, ROOT
from openscad.errors import ErrorCode
from openscad import runner as runner_module
from openscad.runner import _failure, child_env, discover_openscad, gui_env, platform_name
from fakes import fake_command, posix_exec_only

CUBE = [((0, 0, 0), (1, 1, 0), (1, 0, 0)), ((0, 0, 0), (0, 1, 0), (1, 1, 0)),
        ((0, 0, 1), (1, 0, 1), (1, 1, 1)), ((0, 0, 1), (1, 1, 1), (0, 1, 1)),
        ((0, 0, 0), (1, 0, 0), (1, 0, 1)), ((0, 0, 0), (1, 0, 1), (0, 0, 1)),
        ((0, 1, 0), (0, 1, 1), (0, 0, 1)), ((0, 1, 0), (0, 0, 1), (0, 0, 0)),
        ((0, 0, 0), (0, 0, 1), (0, 1, 1)), ((0, 0, 0), (0, 1, 1), (0, 1, 0)),
        ((1, 0, 0), (1, 1, 0), (1, 1, 1)), ((1, 0, 0), (1, 1, 1), (1, 0, 1))]
INCLUDE_RE = re.compile(r"\b(?:include|use)\s*<([^>]+)>")


def stl(triangles=CUBE) -> bytes:
    out = bytearray(b"test".ljust(80, b"\0") + struct.pack("<I", len(triangles)))
    for tri in triangles:
        out += struct.pack("<12fH", 0, 0, 0, *tri[0], *tri[1], *tri[2], 0)
    return bytes(out)


def _scad_text(path: Path) -> str:
    """.scad source without comments, so prose about an include is not mistaken for one."""
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8", errors="replace"), flags=re.S)
    return re.sub(r"//[^\n]*", "", text)


# ------------------------------------------------------------------ catalog

def test_every_catalog_object_is_complete_and_its_defaults_validate():
    assert {"gridfinity_bin", "gridfinity_baseplate", "box", "cylinder", "tube", "bracket"} <= set(CATALOG["objects"])
    for name, spec in CATALOG["objects"].items():
        assert source_path(name).is_file(), name
        assert spec["label"] and spec["category"] and spec["icon"] and spec["description"]
        for param in spec["parameters"]:
            assert param["type"] in ("boolean", "integer", "number", "text")
            assert param["variable"] not in ("$fa", "$fs")
            if param["type"] == "text":
                assert isinstance(param["default"], str) and param["default"].strip()
                assert param["max_length"] > 0 and param["max_lines"] > 0
        assert validate_parameters(name, {}) == defaults(name)


def test_every_object_has_a_short_name_and_a_preview_thumbnail():
    """The list item shows `short` and its thumbnail; both are generated data."""
    thumbs = Path(__file__).resolve().parents[1] / "frontend" / "src" / "thumbs"
    short_names = set()
    for name, spec in CATALOG["objects"].items():
        short = spec["short"]
        assert short.strip() == short and 0 < len(short) <= 20, (name, short)
        assert short.casefold() not in short_names, f"duplicate short name: {short}"
        short_names.add(short.casefold())
        thumbnail = thumbs / f"{name}.png"
        assert thumbnail.is_file(), f"{name} has no thumbnail; run `xvfb-run -a python3 dev/thumbs.py`"
        assert 100 < thumbnail.stat().st_size < 40_000, name


def test_every_object_documents_itself_and_its_presets_validate():
    for name, spec in CATALOG["objects"].items():
        variables = {param["variable"] for param in spec["parameters"]}
        assert spec["parameters"], f"{name} has no parameters"
        assert spec["tags"] and all(tag.strip() for tag in spec["tags"]), name
        assert spec["description"].strip(), name
        for preset in spec["presets"]:
            assert preset["name"].strip(), name
            assert set(preset["params"]) <= variables, (name, preset["name"])
            assert validate_parameters(name, preset["params"]) == {**defaults(name), **preset["params"]}


def test_index_payload_is_the_list_the_page_starts_from():
    index = index_payload()
    assert set(index) == {"revision", "quality_profiles", "credits", "objects"}
    assert set(index["objects"]) == set(CATALOG["objects"])
    assert index["quality_profiles"] == CATALOG["quality_profiles"]
    for name, entry in index["objects"].items():
        assert entry["label"] and entry["category"], name
        assert isinstance(entry["description"], str)
        # A card shows a description, not the parameter table: those arrive one
        # object at a time, or the page would not fit the host's webview.
        assert "parameters" not in entry and "presets" not in entry and "source" not in entry


def test_index_credits_are_shared_by_id_and_resolvable():
    index = index_payload()
    credit_ids = {entry["credit"] for entry in index["objects"].values() if "credit" in entry}
    assert credit_ids <= set(index["credits"])
    assert 0 < len(credit_ids) < len(index["objects"]), "credits belong to the library, not to each model"
    for key, credit in index["credits"].items():
        assert credit["label"] and credit["license"], key
        assert credit["repository"].startswith("http"), key


def test_credit_for_points_at_the_vendored_library():
    key = next(name for name, entry in CATALOG["objects"].items()
               if str(entry.get("source", "")).startswith("vendor/"))
    credit_id, credit = credit_for(key)
    assert credit_id in LIBRARIES
    assert credit == {field: LIBRARIES[credit_id].get(field, "")
                      for field in ("label", "license", "author", "repository")}
    assert credit_for("box") is None, "a model written for Mintplate needs no credit"


def test_spec_payload_carries_one_objects_parameters():
    source = CATALOG["objects"]["nameplate"]
    spec = spec_payload("nameplate")
    assert spec["label"] == source["label"] and spec["category"] == source["category"]
    assert spec["parameters"] == source["parameters"] and spec["presets"] == source["presets"]
    assert spec_payload("box")["parameters"] == CATALOG["objects"]["box"]["parameters"]
    with pytest.raises(BackendError):
        spec_payload("no-such-object")
    # The whole point of the split: this is a fraction of the catalog.
    assert len(json.dumps(spec_payload("nameplate"))) < len(json.dumps(CATALOG)) // 20


# ---------------------------------------------------------------- libraries

def _revision_metadata(tree: Path) -> dict[str, str]:
    """Upstream provenance the REVISION files carry next to the pinned commit."""
    lines = (tree / "REVISION").read_text(encoding="utf-8").splitlines()[1:]
    return dict(line.split(": ", 1) for line in lines if not line.startswith((" ", "\t")) and ": " in line)


def test_every_library_is_pinned_to_its_revision_and_keeps_its_license():
    assert list(LIBRARIES) == list(LIBRARY_DIRS), "the search path must follow the catalog order"
    assert LIBRARY_SEARCH_PATH[:-1] == list(LIBRARY_DIRS.values()), "gridfinity-rebuilt has to come first"
    assert LIBRARY_SEARCH_PATH[-1] == ROOT / "vendor", "vendor/ itself addresses one library as <root/file>"
    for key, spec in LIBRARIES.items():
        tree = LIBRARY_DIRS[key]
        assert tree.is_dir(), key
        assert re.fullmatch(r"[0-9a-f]{40}", spec["revision"]), key
        revision = (tree / "REVISION").read_text(encoding="utf-8")
        assert revision.splitlines()[0].strip() == spec["revision"], f"{key} REVISION disagrees with the catalog"
        assert any((tree / name).is_file() for name in ("LICENSE", "LICENCE", "LICENSE.txt", "COPYING")), key
        assert spec["label"] and spec["license"] and spec["repository"].startswith("https://"), key
        metadata = _revision_metadata(tree)
        assert spec["license"] == metadata.get("License", spec["license"]), key
        assert spec["repository"] == metadata.get("Upstream", spec["repository"]), key


def test_every_vendored_file_listed_in_its_revision_exists():
    """A tree that only exists in one checkout renders the shipped catalog
    unreproducible, so every file the REVISION file lists must be on disk."""
    for key, spec in LIBRARIES.items():
        tree = LIBRARY_DIRS[key]
        listed: list[str] = []
        in_files = False
        for line in (tree / "REVISION").read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("Files:"):
                in_files = True
                continue
            if in_files:
                if line.startswith(("  ", "\t")) and line.strip():
                    listed.append(line.strip())
                else:
                    break
        assert listed, f"{key} REVISION has no vendored file list"
        missing = [name for name in listed if not (tree / name).is_file()]
        assert not missing, f"{key} is missing vendored files: {missing}"


def test_every_library_is_reachable_from_the_catalog():
    """Nothing vendored is dead weight, and no object points outside the backend tree."""
    reached = {key: 0 for key in LIBRARIES}
    for name in CATALOG["objects"]:
        source = source_path(name)
        owner = next((key for key, root in LIBRARY_DIRS.items() if source.is_relative_to(root)), None)
        assert owner is not None or source.is_relative_to(ROOT / "objects"), name
        if owner is not None:
            reached[owner] += 1
        for target in INCLUDE_RE.findall(_scad_text(source)):
            # OpenSCAD looks next to the including file first, then on every OPENSCADPATH root.
            found = next((path for path in (source.parent / target, *(root / target for root in LIBRARY_SEARCH_PATH))
                          if path.exists()), None)
            for key, tree in LIBRARY_DIRS.items():
                if found is not None and found.is_relative_to(tree):
                    reached[key] += 1
    assert set(reached) == set(LIBRARIES)
    assert all(reached.values()), reached


# -------------------------------------------------------------- .scad sources

def test_every_parameter_is_used_in_its_source_and_every_include_resolves():
    for name, spec in CATALOG["objects"].items():
        source = source_path(name)
        text = _scad_text(source)
        for param in spec["parameters"]:
            assert re.search(rf"\b{re.escape(param['variable'])}\b", text), f"{name}.{param['variable']}"
        for target in INCLUDE_RE.findall(text):
            # OpenSCAD looks next to the including file first, then on every OPENSCADPATH root.
            assert any((root / target).exists() for root in (source.parent, *LIBRARY_SEARCH_PATH)), \
                f"{name} includes {target}"


def test_validation_is_strict_and_names_the_offending_fields():
    cases = [
        ("box", {"length": True}),
        ("box", {"length": "20"}),
        ("box", {"length": float("nan")}),
        ("box", {"length": 0.5}),
        ("box", {"length": 20.25}),  # off-step
        ("box", {"nope": 1}),
        ("gridfinity_bin", {"gridx": 2.0}),  # integer parameter given a float
        ("gridfinity_bin", {"style_tab": 9}),
        ("nameplate", {"text": 5}),
        ("nameplate", {"text": "   "}),
        ("nameplate", {"text": "x" * 121}),
        ("nameplate", {"text": "\n".join(["line"] * 7)}),
        ("nameplate", {"text": "tab\there"}),
    ]
    for name, params in cases:
        with pytest.raises(BackendError) as info:
            validate_parameters(name, params)
        assert info.value.code == ErrorCode.INVALID_PARAMETERS
        assert info.value.details["fields"], params


@pytest.mark.parametrize("name, params, fields", [
    ("tube", {"inner_diameter": 30}, {"inner_diameter", "outer_diameter"}),
    ("bracket", {"hole_spacing": 58}, {"hole_spacing", "hole_diameter", "length"}),
    ("gridfinity_bin", {"magnet_holes": True, "refined_holes": True},
     {"refined_holes", "magnet_holes"}),
    ("gridfinity_bin", {"divx": 0}, {"divx", "divy"}),
    ("gridfinity_baseplate", {"gridx": 0}, {"gridx", "distancex"}),
    ("nameplate", {"top_bevel": 5, "plate_thickness": 4}, {"top_bevel", "plate_thickness"}),
    ("nameplate", {"text_style": 1, "text_depth": 4}, {"text_depth", "plate_thickness"}),
    ("nameplate", {"text_style": 3, "text_depth": 4}, {"text_depth", "plate_thickness"}),
    ("nameplate", {"magnet_holes": True, "magnet_depth": 4}, {"magnet_depth", "plate_thickness"}),
    ("nameplate", {"keyhole": True, "keyhole_depth": 4}, {"keyhole_depth", "plate_thickness"}),
])
def test_cross_field_rules(name, params, fields):
    with pytest.raises(BackendError) as info:
        validate_parameters(name, params)
    assert set(info.value.details["fields"]) == fields


# --------------------------------------------------------------------- argv

def test_defines_are_separate_safe_arguments():
    assert encode_define("gridx", 2) == "gridx=2"
    assert encode_define("scoop", 0.5) == "scoop=0.5"
    assert encode_define("include_lip", False) == "include_lip=false"
    assert encode_define("$fa", 6.0) == "$fa=6"
    assert encode_define("text", "Mintplate") == 'text="Mintplate"'
    assert encode_define("text", 'He said "hi"') == 'text="He said \\"hi\\""'
    assert encode_define("text", "first\nsecond") == 'text="first\\nsecond"'
    assert encode_define("text", "back\\slash") == 'text="back\\\\slash"'
    # A quote in the value cannot escape the string literal and inject code.
    assert encode_define("text", '"; cube(1); x="') == 'text="\\"; cube(1); x=\\""'
    for name, value in (("x; y", 1), ("gridx", float("inf")), ("gridx", None), ("gridx", [1]),
                        ("gridx", "x" * 2001)):
        with pytest.raises(ValueError):
            encode_define(name, value)


def test_the_command_line_is_the_same_for_every_render():
    # OrcaSlicer's plugin audit hook asks before plugin code starts a process and
    # remembers the answer per exact command string: a command carrying the
    # parameters or a per-render file name would ask again on every change.
    argv = build_argv("openscad", Path("work/model.scad"), Path("work/out.stl"), "2026.09.22")
    assert argv == ["openscad", "-o", str(Path("work/out.stl")), "--export-format", "binstl",
                    "--enable=textmetrics", "--backend=Manifold", str(Path("work/model.scad"))]
    assert all("-D" not in argument for argument in argv)
    assert backend_args("2023.09.11") == ["--enable=textmetrics", "--enable=manifold"]
    assert backend_args("2026.01.01") == ["--enable=textmetrics", "--backend=Manifold"]
    assert backend_args("2021.01") == [] and backend_args(None) == []
    # Official releases have no --enable option, and textmetrics is stable since 2026.11.
    assert backend_args("2026.11-RC0") == ["--backend=Manifold"]
    assert backend_args("2026.11") == ["--backend=Manifold"]
    assert backend_args("2026.11.05") == ["--backend=Manifold"]
    release_argv = build_argv("openscad", Path("work/model.scad"), Path("work/out.stl"), "2026.11-RC0")
    assert not any(argument.startswith("--enable") for argument in release_argv)


def test_the_program_carries_the_parameters_the_command_line_used_to():
    text = program(Path("in dir/model.scad"), {"gridx": 2, "text": 'a "b"'}, "draft")
    assert text.startswith("include <in dir/model.scad>\n")  # relative use/include paths keep working
    assert "gridx=2;" in text and '$fa=12;' in text and "$fs=0.8;" in text
    # the value is still escaped, so a quote cannot escape the literal
    assert 'text="a \\"b\\"";' in text
    assert program(None, {}, "final") == "$fa=3;\n$fs=0.1;\n"
    with pytest.raises(BackendError):
        program(Path("model.scad"), {}, "ultra")
    # an install path that would close the include and inject code is refused
    with pytest.raises(BackendError):
        program(Path("a>\ncube(1);"), {}, "draft")


def test_child_env_is_built_from_scratch_and_exposes_the_library(monkeypatch):
    """Nothing the host exported - a loader path or an API key - reaches a child."""
    monkeypatch.setenv("LD_LIBRARY_PATH", "/tmp/.mount_orca/usr/lib")
    monkeypatch.setenv("PYTHONHOME", "/orca/python")
    monkeypatch.setenv("OPENAI_API_KEY", "not-a-real-key")
    env = child_env()
    assert not {"LD_LIBRARY_PATH", "PYTHONHOME", "OPENAI_API_KEY"} & set(env)
    roots = env["OPENSCADPATH"].split(os.pathsep)
    assert roots == [str(path) for path in LIBRARY_SEARCH_PATH]
    assert roots[0] == str(LIBRARY_DIRS["gridfinity-rebuilt-openscad"]), "gridfinity-rebuilt resolves src/... includes"
    assert all(Path(root).is_dir() for root in roots), roots
    assert Path(roots[0]).joinpath("src", "core", "standard.scad").is_file()


def test_gui_env_keeps_desktop_session_variables_but_still_drops_secrets(monkeypatch):
    monkeypatch.setattr(runner_module.os, "name", "posix")
    monkeypatch.setattr(runner_module, "child_env", lambda: {"PATH": "/usr/bin"})
    monkeypatch.setenv("WAYLAND_DISPLAY", "wayland-0")
    monkeypatch.setenv("XDG_RUNTIME_DIR", "/run/user/1000")
    monkeypatch.setenv("DBUS_SESSION_BUS_ADDRESS", "unix:path=/run/user/1000/bus")
    monkeypatch.setenv("XDG_CURRENT_DESKTOP", "KDE")
    monkeypatch.setenv("LD_LIBRARY_PATH", "/tmp/.mount_orca/usr/lib")
    monkeypatch.setenv("OPENAI_API_KEY", "not-a-real-key")
    env = gui_env()
    assert env["WAYLAND_DISPLAY"] == "wayland-0"
    assert env["XDG_RUNTIME_DIR"] == "/run/user/1000"
    assert env["DBUS_SESSION_BUS_ADDRESS"] == "unix:path=/run/user/1000/bus"
    assert env["XDG_CURRENT_DESKTOP"] == "KDE"
    assert "LD_LIBRARY_PATH" not in env and "OPENAI_API_KEY" not in env


@pytest.mark.skipif(os.name == "nt", reason="fake executables are shebang scripts")
def test_a_recorded_version_needs_no_version_probe(tmp_path):
    """A verified install supplies the version; the probe is a second prompt."""
    marker = tmp_path / "ran"
    exe = fake_command(tmp_path / "bin", "openscad",
                       f"import pathlib\npathlib.Path({str(marker)!r}).write_text('x')\n"
                       "print('OpenSCAD version 2026.09.22')\n")
    runner = OpenSCADRunner(exe, cache_dir=tmp_path / "cache", version="2026.09.22")
    assert runner.engine.version == "2026.09.22"
    assert not marker.exists(), "the runner must not run OpenSCAD before the first render"
    with pytest.raises(BackendError):
        OpenSCADRunner(exe, cache_dir=tmp_path / "old", version="2021.01")


def test_logs_are_cleaned_and_failures_are_readable(tmp_path):
    source = tmp_path / "model.scad"
    log = clean_log("Geometries in cache: 1\nECHO: 42\n   Facets: 6\n"
                    f"ERROR: Parser error: syntax error in file {source}, line 3\n"
                    f"Can't parse file '{source}'!\n", source)
    assert log == ["ECHO: 42", "ERROR: Parser error: syntax error in file your code, line 3",
                   "Can't parse file your code!"]
    error = _failure(log, 1)
    assert error.message == "Parser error: syntax error on line 3"
    assert error.details["line"] == 3 and error.details["log"] == log
    assert _failure(["Current top level object is empty."], 1).message == "The model is empty"
    assert "2D" in _failure(["Current top level object is not a 3D object."], 1).message


# ------------------------------------------------------------------- meshes

def test_index_stl_deduplicates_vertices():
    mesh = index_stl(stl())
    assert len(mesh.positions) == 8 * 3 and mesh.triangle_count == 12
    assert sorted(set(mesh.indices)) == list(range(8))


def test_triangle_count_rejects_empty_and_truncated_files():
    assert triangle_count(stl()) == 12
    for data in (stl([]), stl()[:-10], b"short"):
        with pytest.raises(BackendError):
            triangle_count(data)


def test_3mf_is_a_valid_package_without_degenerate_triangles(tmp_path):
    degenerate = ((0, 0, 0), (0, 0, 0), (1, 0, 0))
    path = tmp_path / "cube.3mf"
    write_3mf(index_stl(stl(CUBE + [degenerate])), path)
    with zipfile.ZipFile(path) as archive:
        assert {"[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"} == set(archive.namelist())
        model = archive.read("3D/3dmodel.model").decode()
    assert 'unit="millimeter"' in model
    assert model.count("<vertex ") == 8 and model.count("<triangle ") == 12


# ------------------------------------------------------------------- runner

def fake_openscad(tmp_path: Path, version="2026.09.22", delay=0.0, stderr="", fail=False) -> Path:
    return fake_command(tmp_path, "fake-openscad",
        "import json, os, pathlib, sys, time\n"
        f"if '--version' in sys.argv:\n    print('OpenSCAD version {version}'); raise SystemExit(0)\n"
        "log = pathlib.Path(__file__).with_name('calls.jsonl')\n"
        "source = pathlib.Path(sys.argv[-1])\n"
        "with log.open('a') as f: f.write(json.dumps({'argv': sys.argv, 'cwd': os.getcwd(),"
        " 'program': source.read_text() if source.is_file() else None,"
        " 'env': {k: os.environ.get(k) for k in ('OPENSCADPATH', 'LD_LIBRARY_PATH')}}) + '\\n')\n"
        f"time.sleep({delay})\n"
        f"sys.stderr.write({stderr!r})\n"
        f"if {fail}: raise SystemExit(1)\n"
        f"pathlib.Path(sys.argv[sys.argv.index('-o') + 1]).write_bytes({stl()!r})\n")


def calls(tmp_path):
    path = tmp_path / "calls.jsonl"
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def test_render_object_runs_once_then_serves_the_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("LD_LIBRARY_PATH", "/host/lib")
    runner = OpenSCADRunner(fake_openscad(tmp_path, stderr="ECHO: hello\n"), cache_dir=tmp_path / "cache")
    first = runner.render_object("box", {"length": 30}, "draft")
    assert (first.triangles, first.cached, first.log) == (12, False, ["ECHO: hello"])
    call = calls(tmp_path)[0]
    assert call["env"]["LD_LIBRARY_PATH"] is None
    # the parameter and the wrapper travel in the program file, not the command line
    assert f"include <{source_path('box').as_posix()}>" in call["program"]
    assert "length=30;" in call["program"] and "$fa=12;" in call["program"]
    assert not any("length=30" in argument for argument in call["argv"])
    assert Path(call["cwd"]) == Path(call["argv"][-1]).parent
    second = runner.render_object("box", {"length": 30}, "draft")
    assert second.cached and second.stl == first.stl and second.log == ["ECHO: hello"]
    assert len(calls(tmp_path)) == 1
    runner.render_object("box", {"length": 30}, "final")
    assert len(calls(tmp_path)) == 2


def test_every_render_reuses_one_command_line(tmp_path):
    # What the user sees: one permission dialog for the first render, none after.
    runner = OpenSCADRunner(fake_openscad(tmp_path), cache_dir=tmp_path / "cache")
    for name, params, quality in (("box", {"length": 30}, "draft"), ("box", {"length": 40}, "final"),
                                  ("cylinder", {}, "draft")):
        runner.render_object(name, params, quality)
    runner.render_code("cube(3);", "balanced")
    runner.render_code("sphere(4);", "balanced")
    seen = calls(tmp_path)
    assert len(seen) == 5
    assert len({tuple(call["argv"]) for call in seen}) == 1, "the command line must not change per render"
    assert len({call["cwd"] for call in seen}) == 1
    assert seen[3]["program"] == "cube(3);\n$fa=6;\n$fs=0.3;\n"  # the quality still applies


def test_render_code_reports_the_openscad_error(tmp_path):
    runner = OpenSCADRunner(fake_openscad(tmp_path, fail=True, stderr="ERROR: Parser error in file x.scad, line 2\n"),
                            cache_dir=tmp_path / "cache")
    with pytest.raises(BackendError) as info:
        runner.render_code("cube([1,")
    assert info.value.code == ErrorCode.PROCESS_FAILED
    assert info.value.message == "Parser error on line 2" and info.value.details["line"] == 2
    with pytest.raises(BackendError):
        runner.render_code("   ")
    assert not list((tmp_path / "cache").glob("*.stl"))
    # a failed render leaves no half-written output behind for the next one
    assert not list((tmp_path / "cache" / "work").glob("*.stl"))


def test_code_is_rendered_as_written(tmp_path):
    runner = OpenSCADRunner(fake_openscad(tmp_path), cache_dir=tmp_path / "cache")
    runner.render_code("w = 6;\ncube(w);")
    assert calls(tmp_path)[0]["program"] == "w = 6;\ncube(w);\n$fa=6;\n$fs=0.3;\n"


def test_timeout_and_cancel_kill_the_process(tmp_path):
    runner = OpenSCADRunner(fake_openscad(tmp_path, delay=5), cache_dir=tmp_path / "cache")
    started = time.monotonic()
    with pytest.raises(BackendError) as info:
        runner.render_object("box", {}, timeout=0.3)
    assert info.value.code == ErrorCode.TIMEOUT
    cancel = threading.Event()
    threading.Timer(0.2, cancel.set).start()
    with pytest.raises(BackendError) as info:
        runner.render_object("cylinder", {}, cancel=cancel.is_set)
    assert info.value.code == ErrorCode.CANCELLED
    assert time.monotonic() - started < 4


def test_old_openscad_is_rejected(tmp_path):
    assert not probe_openscad(fake_openscad(tmp_path, "2021.01")).supported
    with pytest.raises(BackendError) as info:
        OpenSCADRunner(fake_openscad(tmp_path, "2021.01"), cache_dir=tmp_path)
    assert info.value.code == ErrorCode.UNSUPPORTED_VERSION



def test_a_probe_that_the_audit_hook_denied_is_tried_once_more(tmp_path, monkeypatch):
    # OrcaSlicer denies the call that found its permission dialog still open and
    # saves the grant afterwards, so the retry is the launch the user approved.
    executable = fake_openscad(tmp_path)
    real_capture = runner_module._capture_run
    attempts = []

    def denied_once(argv, timeout, env):
        attempts.append(list(argv))
        if len(attempts) == 1:
            raise PermissionError(13, "denied by the plugin audit hook")
        return real_capture(argv, timeout, env)

    monkeypatch.setattr(runner_module, "_capture_run", denied_once)
    monkeypatch.setattr(runner_module.time, "sleep", lambda _seconds: None)
    assert probe_openscad(executable).version == "2026.09.22"
    assert len(attempts) == 2 and attempts[0] == attempts[1]


def test_a_probe_denied_twice_names_the_permission_dialog(tmp_path, monkeypatch):
    executable = fake_openscad(tmp_path)

    def always_denied(*_args, **_kwargs):
        raise PermissionError(13, "denied by the plugin audit hook")

    monkeypatch.setattr(runner_module, "_capture_run", always_denied)
    monkeypatch.setattr(runner_module.time, "sleep", lambda _seconds: None)
    with pytest.raises(BackendError) as info:
        probe_openscad(executable)
    assert info.value.code == ErrorCode.PROBE_FAILED
    assert "permission dialog" in info.value.message


def _common_locations(monkeypatch, tmp_path, *names, on_path=False):
    """Put fake openscads at `names` under tmp_path as the only common install locations."""
    path_dir = tmp_path / "path"
    path_dir.mkdir()
    if on_path:
        fake_command(path_dir, "openscad", "")
    monkeypatch.setenv("PATH", str(path_dir))
    candidates = [fake_command(tmp_path / name, "openscad", "") for name in names]
    monkeypatch.setitem(runner_module._COMMON_LOCATIONS, platform_name(), tuple(map(str, candidates)))
    return path_dir / "openscad", candidates


@posix_exec_only
def test_a_common_install_location_is_used_when_path_misses(tmp_path, monkeypatch):
    _, (installed,) = _common_locations(monkeypatch, tmp_path, "app")
    assert discover_openscad() == installed.resolve()


@posix_exec_only
def test_a_path_hit_wins_over_common_install_locations(tmp_path, monkeypatch):
    on_path, _ = _common_locations(monkeypatch, tmp_path, "app", on_path=True)
    assert discover_openscad() == on_path.resolve()


@posix_exec_only
def test_windows_installer_location_is_used_when_path_misses(tmp_path, monkeypatch):
    assert any("Program Files" in path for path in runner_module._COMMON_LOCATIONS["win32"])
    path_dir = tmp_path / "path"
    path_dir.mkdir()
    monkeypatch.setenv("PATH", str(path_dir))
    installed = fake_command(tmp_path / "Program Files" / "OpenSCAD", "openscad.exe", "")
    monkeypatch.setitem(runner_module._COMMON_LOCATIONS, "win32", (str(installed),))
    monkeypatch.setattr(runner_module, "platform_name", lambda *_args, **_kwargs: "win32")
    assert discover_openscad() == installed.resolve()


@posix_exec_only
@pytest.mark.parametrize("mode", [0o644, 0o775, 0o757])
def test_unrunnable_or_writable_common_locations_are_skipped(tmp_path, monkeypatch, mode):
    _, (bad, good) = _common_locations(monkeypatch, tmp_path, "bad", "good")
    bad.chmod(mode)
    assert discover_openscad() == good.resolve()


@posix_exec_only
def test_common_locations_owned_by_another_user_are_skipped(tmp_path, monkeypatch):
    _common_locations(monkeypatch, tmp_path, "app")
    monkeypatch.setattr(runner_module.os, "getuid", lambda: os.stat(tmp_path).st_uid + 1)
    if os.stat(tmp_path).st_uid == 0:
        pytest.skip("root-owned files are always trusted")
    with pytest.raises(BackendError) as info:
        discover_openscad()
    assert info.value.code == ErrorCode.NOT_FOUND

def test_cache_is_pruned_oldest_first(tmp_path):
    runner = OpenSCADRunner(fake_openscad(tmp_path), cache_dir=tmp_path / "cache", cache_limit=len(stl()) * 2)
    for length in (10, 11, 12):
        runner.render_object("box", {"length": length})
        time.sleep(0.02)
    assert len(list((tmp_path / "cache").glob("*.stl"))) == 2


def _real_openscad():
    try:
        return probe_openscad().supported
    except BackendError:
        return False


@pytest.mark.skipif(not _real_openscad(), reason="needs OpenSCAD 2023+ on PATH")
def test_real_openscad_renders_every_catalog_object(tmp_path):
    runner = OpenSCADRunner(cache_dir=tmp_path)
    for name in CATALOG["objects"]:
        # A generous timeout: this is a correctness sweep over the whole catalog,
        # and a few vendor models take minutes on a slow machine in draft mode.
        assert runner.render_object(name, {}, "draft", timeout=900).triangles > 0, name
    assert runner.render_code("include <src/core/standard.scad>\ncube(GRID_DIMENSIONS_MM.x);").triangles == 12


@pytest.mark.skipif(not _real_openscad(), reason="needs OpenSCAD 2023+ on PATH")
@pytest.mark.parametrize("params", [
    {},
    {"text": "Two\nLines", "text_style": 3, "auto_size": True},
    {"text": "Cut out", "text_style": 2, "plate_shape": 4},
    {"text": "Door", "keyhole": True, "keyhole_count": 2, "border": True},
    {"text": "Tag", "keyring": True, "auto_size": True, "plate_thickness": 3, "top_bevel": 0.6},
    {"text": "Magnets", "magnet_holes": True, "screw_holes": True, "countersink": True},
    {"text": 'He said "hi" \\ ok', "text_align": 1, "font_style": 6},
])
def test_real_openscad_renders_nameplate_styles(tmp_path, params):
    runner = OpenSCADRunner(cache_dir=tmp_path)
    assert runner.render_object("nameplate", params, "draft").triangles > 0
