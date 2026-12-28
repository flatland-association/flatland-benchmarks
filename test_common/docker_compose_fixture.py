import logging
import os
import time
import uuid
from subprocess import CalledProcessError
from typing import Callable, Generator

import pytest
from testcontainers.compose import DockerCompose

logger = logging.getLogger(__name__)

_USE_PREBUILT_IMAGES_ENV_VAR = "FAB_TEST_CONTAINERS_USE_PREBUILT_IMAGES"
# Lifecycle of the stack (profiles and env file of the test module):
# - default ("up and down"): down first (also when it is already up), up, test, down;
# - KEEP_RUNNING=true ("keep running"): reuse the stack if it is fully up, else down and up; never down afterwards,
#   e.g. to explore the results in Grafana (observability/README.md). Stop it by hand with `docker compose ... down`;
# - ATTENDED=true: never touches docker compose (the stack is started by hand).
_KEEP_RUNNING_ENV_VAR = "KEEP_RUNNING"


def _print_output(stdout: str, stderr: str) -> None:
  print(f"stdout: {stdout}")
  print(f"stderr: {stderr}")


def _dump_compose_logs(basic: DockerCompose) -> None:
  try:
    stdout, stderr = basic.get_logs()
    _print_output(stdout, stderr)
  except Exception as e:
    print(f"Could not get logs from docker compose: {e}")


def _is_up(basic: DockerCompose) -> bool:
  """
  Whether every service of the selected profiles has a container that is running, or has exited with 0 (the one-shot
  setup services such as flyway or minio_setup).
  """
  services = set(basic._run_command(cmd=[*basic.compose_command_property, "config", "--services"]).stdout.decode().split())
  ok = {c.Service for c in basic.get_containers(include_all=True)
        if c.State == "running" or (c.State == "exited" and str(c.ExitCode) == "0")}
  missing = services - ok
  if missing:
    logger.info(f"docker compose is not fully up, missing or failed: {sorted(missing)}")
  return bool(services) and not missing


def _test_containers_generator(request: pytest.FixtureRequest, context: str) -> Generator[str, None, None]:
  """Plain generator with the fixture's actual logic, kept separate from @pytest.fixture so it's directly unit-testable."""

  # set env var ATTENDED to True if docker-compose.yml is already up and running
  if os.environ.get("ATTENDED", "False").lower() == "true":
    yield
    return

  # test modules may set a module-level ENV_FILE to pass to DockerCompose's env_file, and PROFILES (default ["full"])
  env_file = getattr(request.module, "ENV_FILE", None)
  profiles = getattr(request.module, "PROFILES", ["full"])
  use_prebuilt_images = os.environ.get(_USE_PREBUILT_IMAGES_ENV_VAR, "false").lower() == "true"
  keep_running = os.environ.get(_KEEP_RUNNING_ENV_VAR, "false").lower() == "true"
  basic = DockerCompose(context=context, profiles=profiles, env_file=env_file, build=not use_prebuilt_images)

  try:
    if keep_running and _is_up(basic):
      logger.warning(f"{_KEEP_RUNNING_ENV_VAR}=true: reusing the running docker compose (profiles {profiles}, env file {env_file}).")
    else:
      start_time = time.time()
      logger.info("/ start docker compose down")
      basic.stop()
      duration = time.time() - start_time
      logger.info(f"\\ end docker compose down. Took {duration:.2f} seconds.")
      start_time = time.time()
      logger.info("/ start docker compose up")
      basic.start()
      duration = time.time() - start_time
      logger.info(f"\\ end docker compose up. Took {duration:.2f} seconds.")

    submission_id = str(uuid.uuid4())
    yield submission_id

    # TODO workaround for testcontainers not supporting streaming to logger
    start_time = time.time()
    logger.info("/ start get docker compose logs")
    stdout, stderr = basic.get_logs()
    logger.info("stdout from docker compose")
    logger.info(stdout)
    logger.warning("stderr from docker compose")
    logger.warning(stderr)
    duration = time.time() - start_time
    logger.info(f"\\ end get docker compose logs. Took {duration:.2f} seconds.")

    if keep_running:
      logger.warning(f"{_KEEP_RUNNING_ENV_VAR}=true: leaving docker compose up (profiles {profiles}, env file {env_file}).")
      return
    start_time = time.time()
    logger.info("/ start docker compose down")
    basic.stop()
    duration = time.time() - start_time
    logger.info(f"\\ end docker down. Took {duration:.2f} seconds.")
  except CalledProcessError as e:
    print(f"Failure: {e}")
    _print_output(e.stdout.decode(errors="ignore"), e.stderr.decode(errors="ignore"))
    _dump_compose_logs(basic)
    raise e
  except BaseException as e:
    print(f"An exception occurred during running docker compose: {e}")
    _dump_compose_logs(basic)
    raise e


def make_test_containers_fixture(context: str) -> Callable[[pytest.FixtureRequest], Generator[str, None, None]]:
  """Build a module-scoped pytest fixture that brings up the docker-compose stack rooted at `context`."""

  @pytest.fixture(scope="module")
  def test_containers_fixture(request: pytest.FixtureRequest) -> Generator[str, None, None]:
    yield from _test_containers_generator(request, context)

  return test_containers_fixture
