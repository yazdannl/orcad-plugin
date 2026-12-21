"""Plugin entry point: message protocol, render queue, exports and handoff."""
from __future__ import annotations

import ast
import base64
import ctypes
import gzip
import hashlib
import importlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import types
from array import array
from pathlib import Path

import pytest

import orcad
from fakes import fake_command, posix_exec_only
from test_backend import stl

scad = orcad.scad
# The embedded backend is the same bundle, so both must hold the live catalog.
OBJECT_COUNT = len(scad.CATALOG["objects"])


class FakeRunner:
    def __init__(self, tmp_path, gate=None):
        self.engine = scad.EngineInfo("openscad", "2026.09.22", True)
        self.path = tmp_path / "model.stl"
        self.path.write_bytes(stl())
        self.gate = gate
        self.calls = []

    def _result(self):
        return scad.RenderResult(self.path, False, 12, ["ECHO: 1"], 12)

    def render_object(self, name, params, quality, cancel=None):
        self.calls.append((name, params, quality))
        if self.gate and name == "box":
            self.gate.wait(5)
        scad.validate_parameters(name, params)
        return self._result()

    def render_code(self, code, quality, cancel=None):
        self.calls.append(("code", code, quality))
        if "bad" in code:
            raise scad.BackendError(scad.ErrorCode.PROCESS_FAILED, "Parser error on line 1", {"line": 1})
        return self._result()


@pytest.fixture
def session(tmp_path, monkeypatch):
    monkeypatch.setattr(orcad, "EXPORTS_DIR", tmp_path / "exports")
    posted = []
    s = orcad.Session(posted.append)
    s._runner = FakeRunner(tmp_path)
    s.posted = posted
    return s


def results(session, count, timeout=5):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        done = [m for m in session.posted if m["type"] == "result"]
        if len(done) >= count:
            return done
        time.sleep(0.01)
    raise AssertionError(f"expected {count} results, got {session.posted}")


def test_hello_engine_and_malformed_messages(session):
    hello = session.handle({"type": "hello"})
    assert hello["version"] == orcad.PLUGIN_VERSION and hello["engine"]["state"] == "ready"
    assert session.handle('{"type": "engine"}')["version"] == "2026.09.22"
    assert session.handle("not json")["type"] == "error"
    assert session.handle({"type": "fly"})["type"] == "error"


def test_snapshot_is_saved_as_a_png_export(session):
    png = b"\x89PNG\r\n\x1a\n" + b"snapshot bytes"
    data = "data:image/png;base64," + base64.b64encode(png).decode("ascii")
    reply = session.handle({"type": "save_png", "id": 7, "name": "My model", "data": data})
    assert reply["ok"] is True and reply["purpose"] == "snapshot"
    target = Path(reply["file"])
    assert target.parent == session._runner.path.parent / "exports"
    assert target.read_bytes() == png
    assert reply["filename"] == target.name

    for bad in ("not a data URL", "data:image/png;base64,not!base64",
                "data:image/png;base64," + base64.b64encode(b"hello").decode("ascii")):
        reply = session.handle({"type": "save_png", "id": 8, "data": bad})
        assert reply["ok"] is False and reply["error"] == "Invalid PNG data"


def test_page_carries_the_catalog_index_and_stays_under_the_budget():
    page = orcad.page_html()
    assert len(page.encode("utf-8")) < 1024 * 1024, "the host hands the page to the webview in one string"
    assert "<head>" in page.split("window.__ORCAD_BOOT__", 1)[0], "the index loads before the app"
    boot = json.loads(page.split("window.__ORCAD_BOOT__=", 1)[1].split(";</script>", 1)[0])
    assert boot["version"] == orcad.PLUGIN_VERSION
    objects = boot["catalog"]["objects"]
    assert set(objects) == set(scad.CATALOG["objects"])
    assert boot["catalog"]["credits"]


def test_spec_serves_one_objects_parameters_on_demand(session):
    reply = session.handle({"type": "spec", "id": "spec:box", "key": "box"})
    assert reply["type"] == "spec" and reply["ok"] is True and reply["id"] == "spec:box" and reply["key"] == "box"
    spec = reply["spec"]
    assert spec["label"] and [param["variable"] for param in spec["parameters"]]
    assert spec["parameters"] == scad.CATALOG["objects"]["box"]["parameters"]
    missing = session.handle({"type": "spec", "id": 1, "key": "nope"})
    assert missing["type"] == "spec" and missing["ok"] is False and missing["error"]
    assert session.handle({"type": "spec", "id": 2, "key": None})["ok"] is False


def test_previews_are_served_as_png_for_known_models_only(session):
    reply = session.handle({"type": "thumbs", "id": "t1", "keys": ["box", "nope", "../catalog.json", 7, "box"]})
    assert reply["type"] == "thumbs" and reply["id"] == "t1"
    assert [item["key"] for item in reply["items"]] == ["box", "box"]
    assert base64.b64decode(reply["items"][0]["png"]).startswith(b"\x89PNG\r\n\x1a\n")
    assert session.handle({"type": "thumbs", "id": 2})["items"] == []
    assert session.handle({"type": "thumbs", "id": 3, "keys": "box"})["items"] == []


def test_previews_are_capped_per_message(session):
    keys = list(scad.CATALOG["objects"])[:orcad.MAX_THUMBS_PER_MESSAGE + 5]
    items = session.handle({"type": "thumbs", "id": 1, "keys": keys})["items"]
    assert len(items) == orcad.MAX_THUMBS_PER_MESSAGE


def test_missing_previews_are_skipped_not_fatal(session, monkeypatch):
    monkeypatch.setattr(orcad, "payload_bytes", lambda kind, name="": None)
    reply = session.handle({"type": "thumbs", "id": 1, "keys": ["box"]})
    assert reply["items"] == []


def test_viewport_chunk_arrives_gzipped_or_plain(session):
    if orcad.payload_bytes("viewport.js") is None:
        pytest.skip("run the frontend build (npm run build) to produce the viewer chunk")
    reply = session.handle({"type": "viewport", "id": "v1"})
    assert reply["type"] == "viewport" and reply["ok"] is True and reply["encoding"] == "gzip"
    code = gzip.decompress(base64.b64decode(reply["code"])).decode("utf-8")
    assert "__orcadThree" in code
    plain = session.handle({"type": "viewport", "id": "v2", "encoding": "plain"})
    assert plain["encoding"] == "plain" and "__orcadThree" in plain["code"]
    # The gzipped form is what the page asks for; it has to be worth it.
    assert len(reply["code"]) < len(plain["code"]) / 2


def test_viewport_chunk_reports_a_missing_build(session, monkeypatch):
    monkeypatch.setattr(orcad, "payload_bytes", lambda kind, name="": None)
    reply = session.handle({"type": "viewport", "id": None})
    assert reply["ok"] is False and "3D viewer" in reply["error"]


@pytest.mark.parametrize("msg", [
    {"type": "render", "id": "1", "object": "box"},
    {"type": "render", "id": 1, "object": "box", "quality": "ultra"},
    {"type": "render", "id": 1, "object": "box", "format": "step", "purpose": "export"},
    {"type": "render", "id": 1, "object": "nope"},
    {"type": "render", "id": 1},
    {"type": "render", "id": 1, "object": "box", "purpose": "print"},
])
def test_bad_render_requests_fail_immediately(session, msg):
    reply = session.handle(msg)
    assert reply["type"] == "result" and reply["ok"] is False and reply["error"]


def test_preview_returns_a_compact_indexed_mesh(session):
    session.handle({"type": "render", "id": 7, "purpose": "preview", "object": "box", "params": {"length": 30}})
    (result,) = results(session, 1)
    assert result["ok"] and result["id"] == 7 and result["triangles"] == 12 and result["log"] == ["ECHO: 1"]
    mesh = result["mesh"]
    assert mesh["index_type"] == "uint16"
    positions = array("f", base64.b64decode(mesh["positions"]))
    indices = array("H", base64.b64decode(mesh["indices"]))
    assert len(positions) == 24 and len(indices) == 36 and max(indices) == 7
    assert any(m["type"] == "progress" and m["id"] == 7 for m in session.posted)


def test_newest_preview_wins_and_exports_are_never_dropped(session, tmp_path):
    gate = threading.Event()
    session._runner = FakeRunner(tmp_path, gate)
    session.handle({"type": "render", "id": 1, "purpose": "preview", "object": "box"})
    time.sleep(0.1)  # id 1 is now rendering and blocked
    session.handle({"type": "render", "id": 2, "purpose": "preview", "object": "cylinder"})
    session.handle({"type": "render", "id": 3, "purpose": "preview", "object": "tube"})
    session.handle({"type": "render", "id": 4, "purpose": "export", "object": "cylinder", "format": "3mf", "name": "My part!"})
    gate.set()
    done = results(session, 2)
    time.sleep(0.2)
    assert [m["id"] for m in session.posted if m["type"] == "result"] == [4, 3]
    export = done[0]
    assert export["format"] == "3mf" and Path(export["file"]).name.startswith("My_part_")
    assert Path(export["file"]).is_file() and export["size_bytes"] > 0


def test_cancel_discards_a_queued_job(session, tmp_path):
    gate = threading.Event()
    session._runner = FakeRunner(tmp_path, gate)
    session.handle({"type": "render", "id": 1, "purpose": "export", "object": "box"})
    session.handle({"type": "render", "id": 2, "purpose": "export", "object": "tube"})
    session.handle({"type": "cancel", "id": 2})
    gate.set()
    results(session, 1)
    time.sleep(0.2)
    assert [m["id"] for m in session.posted if m["type"] == "result"] == [1]


def test_failures_carry_fields_and_code_lines(session):
    session.handle({"type": "render", "id": 1, "purpose": "preview", "object": "tube", "params": {"inner_diameter": 40}})
    session.handle({"type": "render", "id": 2, "purpose": "export", "code": "bad("})
    first, second = sorted(results(session, 2), key=lambda m: m["id"])
    assert first["ok"] is False and set(first["fields"]) == {"inner_diameter", "outer_diameter"}
    assert second["ok"] is False and second["line"] == 1 and second["error_code"] == "process_failed"


def test_code_renders_send_only_the_code(session):
    # Values are written into the code by the page; a stray `vars` is ignored.
    session.handle({"type": "render", "id": 1, "purpose": "preview", "code": "cube(w);", "vars": {"w": "4"}})
    (reply,) = results(session, 1)
    assert reply["ok"] is True
    assert session._runner.calls[-1] == ("code", "cube(w);", "balanced")


def test_plate_exports_stl_and_hands_it_to_orca(session, monkeypatch):
    sent = []
    monkeypatch.setattr(orcad, "send_to_orca", lambda path: sent.append(path) or {"ok": True, "message": "sent"})
    session.handle({"type": "render", "id": 5, "purpose": "plate", "object": "box", "format": "3mf"})
    (result,) = results(session, 1)
    assert result["format"] == "stl" and result["handoff"] == {"ok": True, "message": "sent"}
    assert sent == [Path(result["file"])]


def test_windows_copydata_runs_on_render_worker(session, monkeypatch):
    monkeypatch.setattr(sys, "platform", "win32")
    workers = []
    monkeypatch.setattr(orcad, "_windows_copydata_handoff",
                        lambda path: workers.append(threading.current_thread()) or (True, ""))
    session.handle({"type": "render", "id": 6, "purpose": "plate", "object": "box"})
    (result,) = results(session, 1)
    assert result["handoff"]["ok"]
    assert workers and workers[0] is not threading.main_thread()


def test_engine_setup_progress_is_reported(tmp_path, monkeypatch):
    states = iter([{"state": "starting", "progress": 0.5}] * 2 + [{"state": "ready", "path": "/x", "progress": None}])
    monkeypatch.setattr(scad, "start_openscad_bootstrap", lambda **_kwargs: None)
    monkeypatch.setattr(scad, "openscad_bootstrap_status", lambda: next(states))
    monkeypatch.setattr(scad, "OpenSCADRunner", lambda exe, cache_dir, **_kwargs: FakeRunner(tmp_path))
    posted = []
    s = orcad.Session(posted.append)
    s.handle({"type": "render", "id": 1, "object": "box"})
    s.posted = posted
    results(s, 1)
    assert any(m["type"] == "progress" and m.get("progress") == 0.5 and "50%" in m["message"] for m in posted)
    assert any(m["type"] == "engine" and m["state"] == "ready" for m in posted)


def test_engine_less_permission_declaration_includes_dmg_setup_processes(monkeypatch):
    declared = {}

    class FakeOrca:
        @staticmethod
        def request_permissions(**kwargs):
            declared.update(kwargs)

    monkeypatch.setattr(orcad, "orca", FakeOrca())
    monkeypatch.setattr(orcad, "ai_backend", types.SimpleNamespace(
        system_pi_permissions=lambda: {"fs_read": ["/opt/pi/package.json"]},
        ai_process_commands=lambda _root: [["/usr/bin/node", "/opt/pi/cli.js"]]))
    monkeypatch.setattr(orcad, "scad", types.SimpleNamespace(
        SNAPSHOT_INDEX="https://example.invalid/snapshots/",
        installed_engine=lambda _root: None,
        setup_processes=lambda: ["/usr/bin/hdiutil", "/usr/bin/ditto"],
    ))

    orcad._declare_permissions()

    assert declared["threading"] is True
    assert declared["network"] == ["https://example.invalid/snapshots/"]
    assert declared["process"] == [
        "/usr/bin/hdiutil", "/usr/bin/ditto",
        orcad._process_permission_target(["/usr/bin/node", "/opt/pi/cli.js"])]
    assert declared["fs_read"] == ["/opt/pi/package.json"]


@posix_exec_only
def test_the_declared_render_command_is_the_one_the_runner_executes(tmp_path, monkeypatch):
    """A load-time process grant only covers the exact command the renderer runs."""
    exe = fake_command(tmp_path / "bin", "openscad", "print('OpenSCAD version 2026.11-RC0')\n")
    cache = tmp_path / "cache"
    monkeypatch.setattr(orcad, "CACHE_DIR", cache)
    monkeypatch.setattr(scad, "installed_engine", lambda _root: (exe, "2026.11-RC0"))

    declared = {}

    class FakeOrca:
        @staticmethod
        def request_permissions(**kwargs):
            declared.update(kwargs)

    monkeypatch.setattr(orcad, "orca", FakeOrca())
    monkeypatch.setattr(orcad, "ai_backend", types.SimpleNamespace(system_pi_permissions=lambda: {}))
    orcad._declare_permissions()

    executed = []

    def fake_run(argv, cwd, stderr, timeout, cancel):
        executed.append(list(argv))
        Path(argv[argv.index("-o") + 1]).write_bytes(stl())
        return 0

    runner = importlib.import_module(f"{scad.__name__}.runner")
    monkeypatch.setattr(runner, "_run", fake_run)
    scad.OpenSCADRunner(exe, cache_dir=cache, version="2026.11-RC0").render_object("box", {}, "draft")

    assert len(executed) == 1
    assert executed[0] == ast.literal_eval(declared["process"][0])
    # 2026.11-RC0 is an official release: the compiled-out --enable flag must not appear.
    assert "--enable=textmetrics" not in executed[0]


def test_process_permission_target_matches_the_popen_audit_target(tmp_path):
    """OrcaSlicer matches process grants against str(audit args[1]) for Popen."""
    command = [sys.executable, "-c", "pass"]
    seen = []
    recording = [False]

    def hook(event, args):
        if recording[0] and event == "subprocess.Popen":
            seen.append(args)

    sys.addaudithook(hook)
    recording[0] = True
    try:
        subprocess.run(command, cwd=tmp_path, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    finally:
        recording[0] = False
    assert len(seen) == 1
    assert orcad._process_permission_target(command) == str(seen[0][1])


def test_large_meshes_switch_to_32_bit_indices(monkeypatch):
    mesh = scad.IndexedMesh(array("f", [0.0] * 3 * 70000), array("I", [0, 1, 69999]))
    monkeypatch.setattr(scad, "index_stl", lambda data: mesh)
    assert orcad.mesh_payload(b"")["index_type"] == "uint32"


@pytest.mark.parametrize("platform, exe, expected", [
    ("linux", "/opt/orca/bin/orca-slicer", ["/opt/orca/bin/orca-slicer"]),
    ("win32", r"C:\Program Files\OrcaSlicer\OrcaSlicer.exe", [r"C:\Program Files\OrcaSlicer\OrcaSlicer.exe"]),
    ("darwin", "/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer", ["open", "-a", "/Applications/OrcaSlicer.app"]),
    ("linux", "/usr/bin/python3", None),
    ("win32", "C:/OrcaSlicer/python.exe", None),
])
def test_handoff_targets_the_running_orcaslicer(monkeypatch, platform, exe, expected):
    monkeypatch.setattr(sys, "platform", platform)
    monkeypatch.setattr(orcad, "_host_executable", lambda: exe)
    command = orca_cmd()
    if platform == "darwin":  # the command is built with Path(), which uses the host separator
        command = [part.replace("\\", "/") for part in command]
    assert command == expected


def orca_cmd():
    return orcad.orca_open_command()


def test_send_to_orca_reports_launch_failures(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setattr(orcad, "orca_open_command", lambda: ["/missing/orca-slicer"])
    assert orcad.send_to_orca(tmp_path / "x.stl")["ok"] is False
    class Child:
        @staticmethod
        def wait(timeout):
            return 0

    launched = []
    monkeypatch.setattr(orcad.subprocess, "Popen", lambda argv, **kw: launched.append(argv) or Child())
    assert orcad.send_to_orca(tmp_path / "x.stl")["ok"] is True
    assert launched == [["/missing/orca-slicer", str(tmp_path / "x.stl")]]


def test_linux_fallback_accepts_single_instance_exit_255(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setattr(orcad, "orca_open_command", lambda: ["/usr/bin/orca-slicer"])

    class Child:
        @staticmethod
        def wait(timeout):
            return 255

    monkeypatch.setattr(orcad.subprocess, "Popen", lambda *args, **kwargs: Child())
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert result["ok"] and "single-instance forwarding path" in result["message"]


def test_linux_xdg_fallback_gets_desktop_session_environment(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setattr(orcad, "orca_open_command", lambda: None)
    monkeypatch.setattr(scad, "gui_env", lambda: {"PATH": "/usr/bin", "WAYLAND_DISPLAY": "wayland-9"})
    launched = []

    class Child:
        @staticmethod
        def wait(timeout):
            return 0

    monkeypatch.setattr(orcad.subprocess, "Popen", lambda argv, **kw: launched.append((argv, kw)) or Child())
    assert orcad.send_to_orca(tmp_path / "part.stl")["ok"] is True
    argv, options = launched[0]
    assert argv == ["xdg-open", str(tmp_path / "part.stl")]
    assert options["env"]["WAYLAND_DISPLAY"] == "wayland-9"


def test_open_folder_uses_desktop_session_environment(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "linux")
    monkeypatch.setattr(scad, "gui_env", lambda: {"PATH": "/usr/bin", "WAYLAND_DISPLAY": "wayland-9"})
    launched = []
    monkeypatch.setattr(orcad.subprocess, "Popen", lambda argv, **kw: launched.append((argv, kw)) or object())
    folder = tmp_path / "exports"
    orcad.open_folder(folder)
    assert folder.is_dir()
    argv, options = launched[0]
    assert argv == ["xdg-open", str(folder)]
    assert options["env"]["WAYLAND_DISPLAY"] == "wayland-9"


def test_windows_fallback_uses_hidden_child_and_checks_exit(monkeypatch, tmp_path):
    class Child:
        def wait(self, timeout):
            assert timeout == 2
            return 0

    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(orcad, "_windows_copydata_handoff", lambda path: (False, "mocked IPC miss"))
    monkeypatch.setattr(subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)
    monkeypatch.setattr(orcad, "orca_open_command", lambda: [r"C:\Orca\OrcaSlicer.exe"])
    launched = []
    monkeypatch.setattr(subprocess, "Popen", lambda argv, **kw: launched.append((argv, kw)) or Child())
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert result["ok"] and "exited successfully" in result["message"]
    argv, options = launched[0]
    assert argv == [r"C:\Orca\OrcaSlicer.exe", str(tmp_path / "part.stl")]
    assert options["creationflags"] == 0x08000000 and options["close_fds"] is True
    assert "start_new_session" not in options


def test_windows_fallback_reports_timeout_and_nonzero_exit(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(orcad, "_windows_copydata_handoff", lambda path: (False, "mocked IPC miss"))
    monkeypatch.setattr(subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)
    monkeypatch.setattr(orcad, "orca_open_command", lambda: [r"C:\Orca\OrcaSlicer.exe"])

    class Child:
        def __init__(self, result):
            self.result = result

        def wait(self, timeout):
            if isinstance(self.result, Exception):
                raise self.result
            return self.result

    monkeypatch.setattr(subprocess, "Popen", lambda *args, **kwargs: Child(subprocess.TimeoutExpired("orca", 2)))
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert result["ok"] and "launch is still running" in result["message"]
    monkeypatch.setattr(subprocess, "Popen", lambda *args, **kwargs: Child(7))
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert not result["ok"] and "status 7" in result["message"]


@pytest.mark.parametrize("exit_code", [-1, 0xFFFFFFFF])
def test_windows_fallback_accepts_orcas_single_instance_exit(monkeypatch, tmp_path, exit_code):
    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(orcad, "_windows_copydata_handoff", lambda path: (False, "mocked IPC miss"))
    monkeypatch.setattr(subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)
    monkeypatch.setattr(orcad, "orca_open_command", lambda: [r"C:\Orca\OrcaSlicer.exe"])

    class Child:
        def wait(self, timeout):
            assert timeout == 2
            return exit_code

    monkeypatch.setattr(subprocess, "Popen", lambda *args, **kwargs: Child())
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert result["ok"] and "single-instance forwarding path" in result["message"]


def test_windows_instance_payload_matches_orcas_c_style_argv(monkeypatch):
    monkeypatch.setattr(orcad, "_host_executable", lambda: r"C:\Orca\OrcaSlicer.exe")
    path = Path('C:\\Grid Models\\part; "A".stl')
    expected = r'"C:\\Orca\\OrcaSlicer.exe";"C:\\Grid Models\\part; \"A\".stl"'
    assert orcad._windows_instance_payload(path) == expected
    unicode_path = Path('C:\\模型\\part.stl')
    assert '模型' in orcad._windows_instance_payload(unicode_path)


def fake_windows_user32(monkeypatch, target_pid=None):
    from ctypes import wintypes

    calls = {}

    class CopyData(ctypes.Structure):
        _fields_ = [("dwData", ctypes.c_size_t), ("cbData", wintypes.DWORD), ("lpData", ctypes.c_void_p)]

    class User32:
        @staticmethod
        def GetClassNameW(hwnd, buffer, size):
            buffer.value = "wxWindowNR"
            return len(buffer.value)

        @staticmethod
        def GetPropW(hwnd, name):
            return 1

        @staticmethod
        def GetWindowThreadProcessId(hwnd, pid_pointer):
            pid = ctypes.cast(pid_pointer, ctypes.POINTER(wintypes.DWORD))
            pid.contents.value = target_pid if target_pid is not None else os.getpid()
            return 1

        @staticmethod
        def EnumWindows(callback, _lparam):
            callback(0x1234, 0)
            return 1

        @staticmethod
        def SendMessageW(hwnd, message, wparam, lparam):
            data = ctypes.cast(lparam, ctypes.POINTER(CopyData)).contents
            calls["window"] = hwnd
            calls["message"] = message
            calls["wparam"] = wparam
            calls["dwData"] = data.dwData
            calls["cbData"] = data.cbData
            calls["payload"] = ctypes.wstring_at(data.lpData)
            return 1  # GUI_App's WM_COPYDATA handler returns TRUE after queuing the file event.

    user32 = User32()
    monkeypatch.setattr(ctypes, "WinDLL", lambda name, **kwargs: user32, raising=False)
    monkeypatch.setattr(ctypes, "WINFUNCTYPE", ctypes.CFUNCTYPE, raising=False)
    return calls


def test_windows_copydata_is_primary_with_mocked_orca_module(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "win32")
    fake_orca = types.ModuleType("orca")
    fake_orca.host = types.SimpleNamespace(plater=lambda: types.SimpleNamespace(model=lambda: None))
    assert not hasattr(fake_orca.host.plater(), "load_files")
    monkeypatch.setattr(orcad, "orca", fake_orca)
    calls = fake_windows_user32(monkeypatch)
    monkeypatch.setattr(orcad, "orca_open_command", lambda: pytest.fail("process fallback should not run"))
    monkeypatch.setattr(subprocess, "Popen", lambda *args, **kwargs: pytest.fail("process fallback should not run"))

    path = Path(r"C:\Grid Models\part.stl")
    result = orcad.send_to_orca(path)
    assert result["ok"] and "running OrcaSlicer window" in result["message"]
    payload = orcad._windows_instance_payload(path)
    # Windows wchar_t is UTF-16; include the trailing WCHAR NUL in cbData.
    expected_bytes = (len(payload.encode("utf-16-le")) + 2 if ctypes.sizeof(ctypes.c_wchar) == 2
                      else ctypes.sizeof(ctypes.create_unicode_buffer(payload)))
    assert calls == {"window": 0x1234, "message": 0x004A, "wparam": 0,
                     "dwData": 1, "cbData": expected_bytes, "payload": payload}


def test_windows_copydata_miss_uses_process_fallback(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(subprocess, "CREATE_NO_WINDOW", 0x08000000, raising=False)
    fake_windows_user32(monkeypatch, target_pid=os.getpid() + 1)
    monkeypatch.setattr(orcad, "orca_open_command", lambda: [r"C:\Orca\OrcaSlicer.exe"])

    class Child:
        @staticmethod
        def wait(timeout):
            return 0

    launched = []
    monkeypatch.setattr(subprocess, "Popen", lambda argv, **kw: launched.append(argv) or Child())
    result = orcad.send_to_orca(tmp_path / "part.stl")
    assert result["ok"] and "no OrcaSlicer main window found" in result["message"]
    assert launched == [[r"C:\Orca\OrcaSlicer.exe", str(tmp_path / "part.stl")]]


def test_windows_host_executable_is_the_process_image(monkeypatch):
    class Kernel32:
        @staticmethod
        def GetModuleFileNameW(module, buffer, size):
            assert module is None and size == 32768
            buffer.value = r"C:\Program Files\OrcaSlicer\OrcaSlicer.exe"
            return len(buffer.value)

    monkeypatch.setattr(sys, "platform", "win32")
    monkeypatch.setattr(ctypes, "windll", type("WinDLL", (), {"kernel32": Kernel32})(), raising=False)
    assert orcad._host_executable().endswith("OrcaSlicer.exe")
    assert orcad.orca_open_command() == [r"C:\Program Files\OrcaSlicer\OrcaSlicer.exe"]


def test_export_names_are_safe_and_unique(tmp_path, monkeypatch):
    monkeypatch.setattr(orcad, "EXPORTS_DIR", tmp_path)
    first = orcad.export_path("../../etc/passwd bin", "stl")
    first.touch()
    second = orcad.export_path("../../etc/passwd bin", "stl")
    assert first.parent == tmp_path and first.name.startswith("etc_passwd_bin_") and second != first


def _redirect_cache(monkeypatch, tmp_path):
    """Point every per-user cache location the plugin may use at a temp directory."""
    home = tmp_path / "home"
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("USERPROFILE", str(home))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "cache"))
    monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path / "cache"))


def test_cache_root_lives_in_the_orca_data_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(orcad, "HERE", tmp_path / "OrcaSlicer" / "orca_plugins" / "_subscribed" / "7" / "uuid")
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "elsewhere"))
    assert orcad._cache_root() == tmp_path / "OrcaSlicer" / "orcad"
    monkeypatch.setattr(orcad, "HERE", tmp_path / "OrcaSlicer" / "orca_plugins" / "orcad")
    assert orcad._cache_root() == tmp_path / "OrcaSlicer" / "orcad"


def test_cache_root_comes_from_home_not_the_environment(tmp_path, monkeypatch):
    """The fallback ignores cache variables: the plugin reads no environment.

    Pulling the cache path from XDG_CACHE_HOME/LOCALAPPDATA is one more way for
    the host's settings to decide where plugin files land - and one more thing
    an automated review has to trust.
    """
    monkeypatch.setattr(orcad, "HERE", tmp_path / "checkout")
    home = tmp_path / "home"
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("USERPROFILE", str(home))
    monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path / "env-cache"))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "env-cache"))
    if sys.platform == "win32":
        base = home / "AppData" / "Local"
    elif sys.platform == "darwin":
        base = home / "Library" / "Caches"
    else:
        base = home / ".cache"
    assert orcad._cache_root() == base / "orcad"


def test_single_file_install_uses_the_embedded_page_and_backend(tmp_path, monkeypatch):
    if not orcad._EMBEDDED_BACKEND or not orcad._EMBEDDED_FRONTEND:
        pytest.skip("run packaging/bundle.py to embed the release blobs")
    shutil.copy(Path(orcad.__file__), tmp_path / "orcad.py")
    _redirect_cache(monkeypatch, tmp_path)
    code = ("import orcad, json; s = orcad.Session(print); "
            "native = orcad.scad.mesh.mesh_native; "
            "print(json.dumps([orcad.scad.__file__, orcad.page_html()[:15], sorted(orcad.scad.CATALOG['objects']), "
            "len(orcad.thumb_payload('box') or b''), orcad.viewport_payload('gzip') is not None, "
            "(orcad._BACKEND_ROOT / 'thumbs').exists(), (orcad._BACKEND_ROOT / 'openscad/native/dist').exists(), "
            "native.load() is not None, str(native.library_path())]))")
    out = subprocess.run([sys.executable, "-c", code], cwd=tmp_path, capture_output=True, text=True, check=True).stdout
    (module_path, page, objects, thumb, viewer, previews_extracted,
     native_extracted, native, native_path) = json.loads(out.strip().splitlines()[-1])
    # unpacked into the short per-user cache, not next to the plugin: the cloud install
    # directory is already ~160 characters, and the vendored paths are 93 more
    assert Path(module_path).is_relative_to(orcad._cache_root() / "backend")
    assert page.startswith("<!doctype html>") and "gridfinity_bin" in objects
    # previews, the viewer and the native libraries are read from the archive (and the
    # library is written out only when the mesh fast path is used), so none of them is
    # unpacked at load time - a DLL written then is what an antivirus locks
    assert thumb > 100 and viewer is True
    assert previews_extracted is False and native_extracted is False
    assert native is True and Path(native_path).is_relative_to(orcad._cache_root() / "native")


def test_a_cache_directory_that_cannot_be_vouched_for_is_replaced(tmp_path, monkeypatch):
    """A leftover directory at our digest path used to be trusted just because it
    contained openscad/__init__.py; that is how a half-written tree became a
    permanent import failure on Windows."""
    if not orcad._EMBEDDED_BACKEND:
        pytest.skip("run packaging/bundle.py to embed the release blobs")
    shutil.copy(Path(orcad.__file__), tmp_path / "orcad.py")
    _redirect_cache(monkeypatch, tmp_path)
    digest = hashlib.sha256(base64.b64decode(orcad._EMBEDDED_BACKEND)).hexdigest()[:16]
    stale = orcad._cache_root() / "backend" / digest
    (stale / "openscad").mkdir(parents=True)
    (stale / "openscad" / "__init__.py").write_text("from .catalog import credit_for\n", encoding="utf-8")
    (stale / "openscad" / "catalog.py").write_text("# nothing here\n", encoding="utf-8")
    result = subprocess.run([sys.executable, "-c", "import orcad; print(len(orcad.scad.CATALOG['objects']))"],
                            cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == str(OBJECT_COUNT)
    assert (stale / orcad._BACKEND_MARKER).is_file()
    assert "def credit_for" in (stale / "openscad" / "catalog.py").read_text(encoding="utf-8")


def _single_file_install(tmp_path, monkeypatch):
    """A plugin directory holding only orcad.py, and a cache directory of its own."""
    if not orcad._EMBEDDED_BACKEND:
        pytest.skip("run packaging/bundle.py to embed the release blobs")
    shutil.copy(Path(orcad.__file__), tmp_path / "orcad.py")
    _redirect_cache(monkeypatch, tmp_path)
    return tmp_path / "orcad.py"


def _run_in_install(tmp_path, code):
    result = subprocess.run([sys.executable, "-c", code], cwd=tmp_path,
                            capture_output=True, text=True, env={**os.environ}, timeout=300)
    assert result.returncode == 0, result.stderr
    return result.stdout


def test_a_half_unpacked_backend_is_noticed_and_unpacked_again(tmp_path, monkeypatch):
    """The Windows report: a new __init__.py next to a catalog.py that never
    finished being written. Importing that fails on every later start, because
    the package looks present, so the tree has to be checked before it is used."""
    _single_file_install(tmp_path, monkeypatch)
    _run_in_install(tmp_path, "import orcad, json; print(json.dumps([len(orcad.scad.CATALOG['objects']), "
                               "str(orcad._BACKEND_ROOT)]))")
    root = Path(json.loads(_run_in_install(tmp_path, "import orcad, json; print(json.dumps(str(orcad._BACKEND_ROOT)))")))
    catalog = root / "openscad" / "catalog.py"
    assert catalog.stat().st_size > 1000
    catalog.write_bytes(b"")  # a truncated write, valid Python, no credit_for
    out = _run_in_install(tmp_path, "import orcad, json; print(json.dumps(len(orcad.scad.CATALOG['objects'])))")
    assert json.loads(out) == OBJECT_COUNT, "a short backend file has to be replaced, not imported"
    assert catalog.stat().st_size > 1000
    assert (root / orcad._BACKEND_MARKER).is_file()


def test_a_backend_that_imports_badly_is_unpacked_again(tmp_path, monkeypatch):
    """Same size is not the same file: the import failure has to heal it too."""
    _single_file_install(tmp_path, monkeypatch)
    root = Path(json.loads(_run_in_install(tmp_path, "import orcad, json; print(json.dumps(str(orcad._BACKEND_ROOT)))")))
    catalog = root / "openscad" / "catalog.py"
    catalog.write_text("#" * catalog.stat().st_size)  # valid Python, no credit_for defined
    shutil.rmtree(root / "openscad" / "__pycache__", ignore_errors=True)  # nothing compiled to fall back on
    out = _run_in_install(tmp_path, "import orcad, json; print(json.dumps(len(orcad.scad.CATALOG['objects'])))")
    assert json.loads(out) == OBJECT_COUNT
    assert "def credit_for" in catalog.read_text(encoding="utf-8")


def test_a_tree_without_a_completion_marker_is_unpacked_again(tmp_path, monkeypatch):
    """Trees written by older releases, and any interrupted unpack, are not trusted."""
    _single_file_install(tmp_path, monkeypatch)
    root = Path(json.loads(_run_in_install(tmp_path, "import orcad, json; print(json.dumps(str(orcad._BACKEND_ROOT)))")))
    (root / orcad._BACKEND_MARKER).unlink()
    out = _run_in_install(tmp_path, "import orcad, json; print(json.dumps(len(orcad.scad.CATALOG['objects'])))")
    assert json.loads(out) == OBJECT_COUNT and (root / orcad._BACKEND_MARKER).is_file()


def test_a_broken_folder_install_falls_back_to_the_embedded_copy(tmp_path, monkeypatch):
    """Never delete what the user installed: import a fresh copy instead."""
    _single_file_install(tmp_path, monkeypatch)
    beside = tmp_path / "openscad"
    beside.mkdir()
    (beside / "__init__.py").write_text("from .catalog import credit_for\n", encoding="utf-8")
    (beside / "catalog.py").write_text("# no credit_for here\n", encoding="utf-8")
    out = _run_in_install(tmp_path, "import orcad, json; print(json.dumps([len(orcad.scad.CATALOG['objects']), "
                               "str(orcad._BACKEND_ROOT)]))")
    objects, root = json.loads(out)
    assert objects == OBJECT_COUNT and Path(root).is_relative_to(orcad._cache_root())
    assert (beside / "catalog.py").read_text(encoding="utf-8") == "# no credit_for here\n"


def test_a_locked_cache_directory_still_loads_from_the_staging_tree(monkeypatch, tmp_path):
    """Windows can refuse to rename onto a locked directory; that must not break the load."""
    monkeypatch.setattr(orcad, "HERE", tmp_path / "plugin")
    monkeypatch.setattr(orcad, "_cache_root", lambda: tmp_path / "cache")

    def locked(self, target):
        raise PermissionError(13, "Access is denied")

    monkeypatch.setattr(orcad.Path, "rename", locked)
    module = orcad._load_backend()
    assert module.CATALOG["objects"], "the staging tree is complete, so it must be used"
    assert Path(module.__file__).parent.parent.name.endswith(".tmp")


def test_unpackable_backend_reports_the_target_path(monkeypatch, tmp_path):
    monkeypatch.setattr(orcad, "HERE", tmp_path / "plugin")
    monkeypatch.setattr(orcad, "_cache_root", lambda: tmp_path / "cache")

    def too_long(self, path, members=None):
        raise OSError(206, "The filename or extension is too long")

    monkeypatch.setattr(orcad.zipfile.ZipFile, "extractall", too_long)
    with pytest.raises(RuntimeError, match="could not unpack the embedded backend"):
        orcad._load_backend()


def test_a_backend_that_will_not_load_still_gives_a_page_that_explains(monkeypatch):
    """OrcaSlicer shows a dead plugin for a failed load: no tab, no message.

    Activating anyway and reporting the reason inside the tab is the difference
    between a bug report and a mystery."""
    reason = "OSError: could not unpack the embedded backend into C:/.../orcad: [WinError 32]"
    monkeypatch.setattr(orcad, "_boot_script", None)
    monkeypatch.setattr(orcad, "scad", orcad._MissingBackend(reason))
    page = orcad.page_html()
    assert page.startswith("<!doctype html>")
    assert '"error":' in page and "could not unpack the embedded backend" in page
    assert json.loads(page.split("window.__ORCAD_BOOT__=", 1)[1].split(";</script>", 1)[0])["catalog"]["objects"] == {}


def test_the_missing_backend_says_so_wherever_it_is_used():
    broken = orcad._MissingBackend("ImportError: no ctypes")
    assert broken.index_payload()["objects"] == {}
    assert broken.CATALOG["objects"] == {}
    assert "no ctypes" in broken.openscad_bootstrap_status()["error"]
    broken.start_openscad_bootstrap(root=None)  # must not raise: registration calls it
    with pytest.raises(AttributeError, match="backend is unavailable"):
        broken.OpenSCADRunner


def test_the_last_resort_page_cannot_itself_fail():
    page = orcad._fallback_page(RuntimeError("could not unpack <the> backend"))
    assert page.startswith("<!doctype html>") and "could not unpack &lt;the&gt; backend" in page
    assert "Mintplate could not start" in page


@pytest.mark.parametrize("name", ["", "/etc/passwd", "../../etc/passwd", "linux-aarch64/../../x", "a" * 60 + "/b"])
def test_native_payload_names_stay_inside_the_archive(name):
    assert orcad.payload_bytes("native", name) is None


MAGIC = {"linux": b"\x7fELF", "windows": b"MZ", "macos": b"\xcf\xfa\xed\xfe"}


def test_the_native_library_is_readable_from_the_payload():
    native = orcad.scad.mesh_native
    data = orcad.payload_bytes("native", f"{native.platform_tag()}/{native.library_name()}")
    magic = MAGIC[native.platform_tag().split("-")[0]]
    assert data and data.startswith(magic)


def test_the_native_library_is_written_out_once_and_reused(tmp_path, monkeypatch):
    monkeypatch.setattr(orcad, "_cache_root", lambda: tmp_path / "orcad")
    native = orcad.scad.mesh_native
    tag, name = native.platform_tag(), native.library_name()
    written = orcad._native_library(tag, name)
    assert written == tmp_path / "orcad" / "native" / tag / name and written.is_file()
    assert written.read_bytes() == orcad.payload_bytes("native", f"{tag}/{name}")
    stamp = written.stat().st_mtime_ns
    assert orcad._native_library(tag, name) == written
    assert written.stat().st_mtime_ns == stamp  # a second render does not rewrite it
    assert orcad._native_library(tag, "orcad_mesh.nope") is None


ICON = Path(__file__).resolve().parents[1] / "assets" / "orcad-icon.png"


def test_tab_icon_uses_a_real_file_beside_the_plugin(monkeypatch, tmp_path):
    beside = tmp_path / "orcad-icon.png"
    beside.write_bytes(b"not really a png")
    monkeypatch.setattr(orcad, "HERE", tmp_path)
    assert orcad._icon_path() == str(beside)


def test_tab_icon_is_materialised_from_the_embedded_blob(monkeypatch, tmp_path):
    if not orcad._EMBEDDED_ICON:
        pytest.skip("run packaging/bundle.py to embed the tab icon")
    monkeypatch.setattr(orcad, "HERE", tmp_path / "plugin")  # nothing beside the module
    monkeypatch.setattr(orcad, "_cache_root", lambda: tmp_path / "cache")
    icon = Path(orcad._icon_path())
    assert icon == tmp_path / "cache" / "orcad-icon.png"
    assert icon.read_bytes() == ICON.read_bytes()
    assert icon.read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"  # OrcaSlicer loads the path as a bitmap
    assert not list(icon.parent.glob("*.tmp"))  # the staging file is gone
    assert orcad._icon_path() == str(icon)  # reused as-is on the next call


def test_tab_icon_failure_is_silent(monkeypatch, tmp_path):
    monkeypatch.setattr(orcad, "HERE", tmp_path / "plugin")
    blocked = tmp_path / "cache"
    blocked.write_text("not a directory")  # so creating the icon directory fails
    monkeypatch.setattr(orcad, "_cache_root", lambda: blocked)
    assert orcad._icon_path() == ""  # the tab simply gets no icon


class _PagesBase:
    def post_message(self, _message):
        pass


class _ScriptBase:
    def execute(self):
        raise AssertionError("not used")


def _load_with_orca(monkeypatch, pages=True):
    """Import orcad.py the way OrcaSlicer would, against a stub `orca` module.

    Returns the capability classes the module defined for that stub; the module
    itself is left reloaded without them, so no test sees a leaked class.
    """
    fake = types.ModuleType("orca")
    fake.base = object
    fake.plugin = lambda cls: cls
    fake.register_capability = lambda _capability: None
    fake.script = types.SimpleNamespace(ScriptPluginCapabilityBase=_ScriptBase)
    if pages:
        fake.pages = types.SimpleNamespace(PagesPluginCapabilityBase=_PagesBase)
    monkeypatch.setitem(sys.modules, "orca", fake)
    monkeypatch.setattr(orcad, "orca", fake)
    try:
        importlib.reload(orcad)
        return {name: getattr(orcad, name) for name in ("OrcadPage", "OrcadNeedsPages")
                if hasattr(orcad, name)}
    finally:
        monkeypatch.setattr(orcad, "orca", None)
        monkeypatch.setitem(sys.modules, "orca", None)
        importlib.reload(orcad)
        for name in ("OrcadPage", "OrcadNeedsPages", "OrcadPlugin"):  # a reload keeps the old names
            orcad.__dict__.pop(name, None)


def test_page_capability_names_the_tab_and_carries_the_icon(monkeypatch):
    if not orcad._EMBEDDED_ICON:
        pytest.skip("run packaging/bundle.py to embed the tab icon")
    page = _load_with_orca(monkeypatch)["OrcadPage"]()
    assert page.get_name() == "Mintplate"
    assert Path(page.get_icon()).is_file()


def test_a_page_reports_why_its_session_could_not_start(monkeypatch):
    """A session that cannot be built must not leave the tab on "Connecting"."""
    page = _load_with_orca(monkeypatch)["OrcadPage"]()
    posted = []
    page.post_message = posted.append

    def broken(_post):
        raise TypeError("PiAgent.__init__() got an unexpected keyword argument 'openscad_version'")

    monkeypatch.setattr(orcad, "Session", broken)
    page.on_message(json.dumps({"type": "hello"}))
    assert posted and posted[0]["type"] == "error"
    assert "could not start" in posted[0]["message"] and "openscad_version" in posted[0]["message"]


def test_a_backend_folder_from_another_release_is_ignored(tmp_path, monkeypatch):
    """An update in place leaves the page new and the backend old; the tab hung.

    OrcaSlicer installs plugins as a folder, so replacing orcad.py (or a cloud
    refresh) can leave the previous release's `openscad/` and `ai/` beside it.
    The page then calls backend functions that do not exist yet and every
    message raised inside on_message. The embedded copy always matches the file.
    """
    if not orcad._EMBEDDED_BACKEND:
        pytest.skip("run packaging/bundle.py to embed the backend")
    package = tmp_path / "openscad"
    package.mkdir()
    (package / "__init__.py").write_text('BACKEND_VERSION = "0.0.1"\nraise RuntimeError("stale backend")\n',
                                         encoding="utf-8")
    monkeypatch.setattr(orcad, "HERE", tmp_path)
    _redirect_cache(monkeypatch, tmp_path)
    before_root = orcad._BACKEND_ROOT
    before = {name: module for name, module in sys.modules.items() if name.startswith("orcad_openscad")}
    try:
        assert orcad._folder_backend_version() == "0.0.1"
        backend = orcad._load_backend()  # importing the folder copy would raise
        assert backend.CATALOG["objects"], "the embedded copy carries the catalog"
        assert Path(backend.__file__).resolve().is_relative_to((orcad._cache_root() / "backend").resolve())
    finally:
        orcad._BACKEND_ROOT = before_root
        for name in [name for name in sys.modules if name.startswith("orcad_openscad")]:
            del sys.modules[name]
        sys.modules.update(before)


def test_ai_backend_drops_previous_release_submodules(tmp_path, monkeypatch):
    """Reloading inside OrcaSlicer must not bind orcad_ai.bootstrap to an old cache tree."""
    package = tmp_path / "ai"
    package.mkdir()
    (package / "__init__.py").write_text(
        'from .bootstrap import VALUE\nNAME = "fresh"\n', encoding="utf-8")
    (package / "bootstrap.py").write_text("VALUE = 42\n", encoding="utf-8")
    stale = types.ModuleType("orcad_ai.bootstrap")
    stale.VALUE = 1
    stale_pkg = types.ModuleType("orcad_ai")
    stale_pkg.__path__ = [str(tmp_path / "old" / "ai")]
    before = {name: module for name, module in sys.modules.items() if name.startswith("orcad_ai")}
    before_root = orcad._BACKEND_ROOT
    monkeypatch.setattr(orcad, "_BACKEND_ROOT", tmp_path)
    sys.modules["orcad_ai"] = stale_pkg
    sys.modules["orcad_ai.bootstrap"] = stale
    try:
        module = orcad._load_ai_backend()
        assert module.NAME == "fresh"
        assert sys.modules["orcad_ai.bootstrap"].VALUE == 42
    finally:
        orcad._BACKEND_ROOT = before_root
        for name in [name for name in sys.modules if name.startswith("orcad_ai")]:
            del sys.modules[name]
        sys.modules.update(before)


def test_old_oraslicer_builds_get_a_named_fallback(monkeypatch):
    classes = _load_with_orca(monkeypatch, pages=False)  # no orca.pages: the build is too old
    assert classes["OrcadNeedsPages"]().get_name() == "Mintplate (needs a newer OrcaSlicer)"
    assert "OrcadPage" not in classes
