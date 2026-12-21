import types
from subprocess import CalledProcessError
from unittest.mock import MagicMock, patch

import pytest

from docker_compose_fixture import _dump_compose_logs, _print_output, _test_containers_generator


def _fake_request():
  return types.SimpleNamespace(module=types.SimpleNamespace())


def test_print_output_prints_both_streams(capsys):
  _print_output("out-line", "err-line")
  captured = capsys.readouterr()
  assert "out-line" in captured.out
  assert "err-line" in captured.out


def test_dump_compose_logs_swallows_get_logs_errors():
  basic = MagicMock()
  basic.get_logs.side_effect = RuntimeError("boom")
  _dump_compose_logs(basic)  # must not raise


def test_fixture_skips_docker_compose_when_attended(monkeypatch):
  monkeypatch.setenv("ATTENDED", "True")
  gen = _test_containers_generator(_fake_request(), context=".")
  assert next(gen) is None
  with pytest.raises(StopIteration):
    next(gen)


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_passes_build_false_when_using_prebuilt_images(mock_docker_compose_cls, monkeypatch):
  monkeypatch.setenv("FAB_TEST_CONTAINERS_USE_PREBUILT_IMAGES", "true")
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")

  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["build"] is False


@pytest.mark.parametrize("value", ["True", "TRUE", "TrUe"])
@patch("docker_compose_fixture.DockerCompose")
def test_fixture_passes_build_false_case_insensitively(mock_docker_compose_cls, monkeypatch, value):
  monkeypatch.setenv("FAB_TEST_CONTAINERS_USE_PREBUILT_IMAGES", value)
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")

  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["build"] is False


@pytest.mark.parametrize("value", ["1", "yes", "false"])
@patch("docker_compose_fixture.DockerCompose")
def test_fixture_passes_build_true_for_non_true_values(mock_docker_compose_cls, monkeypatch, value):
  monkeypatch.setenv("FAB_TEST_CONTAINERS_USE_PREBUILT_IMAGES", value)
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")

  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["build"] is True


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_passes_build_true_by_default(mock_docker_compose_cls, monkeypatch):
  monkeypatch.delenv("FAB_TEST_CONTAINERS_USE_PREBUILT_IMAGES", raising=False)
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")

  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["build"] is True


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_decodes_bytes_on_build_failure(mock_docker_compose_cls, capsys):
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")
  basic.start.side_effect = CalledProcessError(
    returncode=1,
    cmd=["docker", "compose", "up", "--build"],
    output=b"raw-stdout-bytes",
    stderr=b"raw-stderr-bytes",
  )

  gen = _test_containers_generator(_fake_request(), context=".")
  # basic.start() raises before the fixture's first yield, so it surfaces on this first next() call
  with pytest.raises(CalledProcessError):
    next(gen)

  captured = capsys.readouterr()
  assert "raw-stdout-bytes" in captured.out
  assert "raw-stderr-bytes" in captured.out
  # regression guard for the bug fixed in this module: must be decoded text, not a bytes repr
  assert "b'raw-stdout-bytes'" not in captured.out
  assert "b'raw-stderr-bytes'" not in captured.out


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_dumps_logs_and_reraises_on_other_exceptions(mock_docker_compose_cls):
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")
  basic.stop.side_effect = RuntimeError("compose down failed")

  gen = _test_containers_generator(_fake_request(), context=".")
  with pytest.raises(RuntimeError):
    next(gen)

  basic.get_logs.assert_called_once()


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_uses_module_profiles(mock_docker_compose_cls, monkeypatch):
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")
  request = types.SimpleNamespace(module=types.SimpleNamespace(PROFILES=["full", "observability"]))

  gen = _test_containers_generator(request, context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["profiles"] == ["full", "observability"]


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_defaults_to_profile_full(mock_docker_compose_cls):
  mock_docker_compose_cls.return_value = MagicMock()

  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)

  assert mock_docker_compose_cls.call_args.kwargs["profiles"] == ["full"]


def _compose_mock(mock_docker_compose_cls, services=("fab-backend", "flyway"), containers=()):
  basic = MagicMock()
  mock_docker_compose_cls.return_value = basic
  basic.get_logs.return_value = ("log-out", "log-err")
  basic.compose_command_property = ["docker", "compose"]
  basic._run_command.return_value = types.SimpleNamespace(stdout="\n".join(services).encode())
  basic.get_containers.return_value = [types.SimpleNamespace(Service=s, State=st, ExitCode=code) for s, st, code in containers]
  return basic


def _run_fixture():
  gen = _test_containers_generator(_fake_request(), context=".")
  next(gen)
  with pytest.raises(StopIteration):
    next(gen)


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_by_default_downs_a_running_stack_ups_and_downs(mock_docker_compose_cls, monkeypatch):
  monkeypatch.delenv("KEEP_RUNNING", raising=False)
  basic = _compose_mock(mock_docker_compose_cls, containers=[("fab-backend", "running", 0), ("flyway", "exited", 0)])
  _run_fixture()
  assert basic.stop.call_count == 2
  basic.start.assert_called_once()


@patch("docker_compose_fixture.DockerCompose")
def test_fixture_keep_running_reuses_a_running_stack(mock_docker_compose_cls, monkeypatch):
  monkeypatch.setenv("KEEP_RUNNING", "true")
  basic = _compose_mock(mock_docker_compose_cls, containers=[("fab-backend", "running", 0), ("flyway", "exited", 0)])
  _run_fixture()
  basic.stop.assert_not_called()
  basic.start.assert_not_called()


@pytest.mark.parametrize("containers", [
  [],
  [("fab-backend", "running", 0)],
  [("fab-backend", "running", 0), ("flyway", "exited", 1)],
  [("fab-backend", "exited", 137), ("flyway", "exited", 0)],
], ids=["down", "service-missing", "setup-failed", "service-exited"])
@patch("docker_compose_fixture.DockerCompose")
def test_fixture_keep_running_ups_a_stack_not_fully_up_and_leaves_it_up(mock_docker_compose_cls, monkeypatch, containers):
  monkeypatch.setenv("KEEP_RUNNING", "true")
  basic = _compose_mock(mock_docker_compose_cls, containers=containers)
  _run_fixture()
  # down once to clear a partial stack before up, never afterwards
  basic.stop.assert_called_once()
  basic.start.assert_called_once()
