"""Exercise the optional HID protocol without a physical SpaceMouse or OrcaSlicer."""
import importlib.util
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest


@pytest.fixture
def page(monkeypatch):
    class PagesBase:
        def post_message(self, message):
            self.messages.append(message)

    host = SimpleNamespace(pages=SimpleNamespace(PagesPluginCapabilityBase=PagesBase),
                           base=object, plugin=lambda cls: cls)
    monkeypatch.setitem(sys.modules, 'orca', host)
    spec = importlib.util.spec_from_file_location('_orcad_spacemouse_test',
                                                  Path(__file__).resolve().parents[1] / 'orcad.py')
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    instance = module.OrcadPage()
    instance.messages = []
    yield instance, module
    instance._spacemouse_close()


class FakeDevice:
    def __init__(self):
        self.reports = []
        self.closed = False
        self.failure = None

    def open(self, vendor, product):
        assert (vendor, product) == (0x256f, 0xc635)

    def set_nonblocking(self, value):
        assert value == 1

    def read(self, size):
        if self.failure:
            raise self.failure
        return self.reports.pop(0) if self.reports else []

    def close(self):
        self.closed = True


def report(group, values):
    return list(bytes([group]) + b''.join(v.to_bytes(2, 'little', signed=True) for v in values))


def test_signed_axes_and_idle_timeout(page, monkeypatch):
    instance, module = page
    device = FakeDevice()
    monkeypatch.setitem(sys.modules, 'hid', SimpleNamespace(device=lambda: device))
    clock = [1.0]
    monkeypatch.setattr(module, 'time', SimpleNamespace(monotonic=lambda: clock[0]))
    device.reports = [report(1, [-350, 123, 8]), report(2, [15, -20, 350]), [1, 2]]
    instance.on_message({'type': 'spacemouse_poll'})
    assert instance.messages[-1] == {'type': 'spacemouse_sample', 'ok': True,
                                     'axes': [-350, 123, 8, 15, -20, 350]}
    clock[0] += 0.2
    device.reports = [report(2, [1, 2, 3])]
    instance.on_message({'type': 'spacemouse_poll'})
    assert instance.messages[-1]['axes'] == [0, 0, 0, 1, 2, 3]
    instance.on_message({'type': 'spacemouse_stop'})
    assert device.closed
    assert instance._spacemouse_device is None


def test_missing_hid_is_reported(page, monkeypatch):
    instance, _ = page
    monkeypatch.setitem(sys.modules, 'hid', None)
    instance.on_message({'type': 'spacemouse_poll'})
    assert instance.messages[-1]['ok'] is False
    assert instance._spacemouse_device is None


def test_device_read_failure_closes_handle(page, monkeypatch):
    instance, _ = page
    device = FakeDevice()
    monkeypatch.setitem(sys.modules, 'hid', SimpleNamespace(device=lambda: device))
    instance.on_message({'type': 'spacemouse_poll'})
    assert instance.messages[-1]['ok'] is True
    device.failure = OSError('device disconnected')
    instance.on_message({'type': 'spacemouse_poll'})
    assert instance.messages[-1]['ok'] is False
    assert device.closed
    assert instance._spacemouse_device is None
