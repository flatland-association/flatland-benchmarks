# based on https://github.com/codalab/codabench/blob/develop/orchestrator/orchestrator.py
import asyncio
import logging
import os
import shutil
import ssl
import subprocess
import time
from io import BytesIO, TextIOWrapper
from pathlib import Path
from typing import List, Optional

from celery import Celery
from celery.signals import after_setup_logger, after_setup_task_logger, worker_process_init
from celery.utils.log import get_task_logger

from orchestrator_common import FlatlandBenchmarksOrchestrator
from s3_utils import S3_BUCKET, S3_UPLOAD_ROOT, s3_utils
from telemetry import log_submission_id, mark_submission, setup_tracing

logger = get_task_logger(__name__)

app = Celery(
  broker=os.environ.get('BROKER_URL'),
  backend=os.environ.get('BACKEND_URL'),
  queue=os.environ.get("BENCHMARK_ID"),
  broker_use_ssl={
    'keyfile': os.environ.get("RABBITMQ_KEYFILE"),
    'certfile': os.environ.get("RABBITMQ_CERTFILE"),
    'ca_certs': os.environ.get("RABBITMQ_CA_CERTS"),
    'cert_reqs': ssl.CERT_REQUIRED
  }
)

DOCKERCOMPOSE_HOST_DIRECTORY = os.environ.get("DOCKERCOMPOSE_HOST_DIRECTORY", "/tmp/codabench/")

BENCHMARKING_NETWORK = os.environ.get("BENCHMARKING_NETWORK", None)
SUPPORTED_CLIENT_VERSION_RANGE = os.environ.get("SUPPORTED_CLIENT_VERSION_RANGE", ">=4.2.0")

FAB_API_URL = os.environ.get("FAB_API_URL")
CLIENT_ID = os.environ.get("CLIENT_ID")
CLIENT_SECRET = os.environ.get("CLIENT_SECRET")
TOKEN_URL = os.environ.get("TOKEN_URL")
BENCHMARK_ID = os.environ.get("BENCHMARK_ID")

# required only for docker in docker
DATA_VOLUME = os.environ.get("DATA_VOLUME")
SCENARIOS_VOLUME = os.environ.get("SCENARIOS_VOLUME")
SUDO = os.environ.get("SUDO", "true").lower() == "true"

DATA_VOLUME_MOUNTPATH = os.environ.get("DATA_VOLUME_MOUNTPATH", "/app/data")
SCENARIOS_VOLUME_MOUNTPATH = os.environ.get("SCENARIOS_VOLUME_MOUNTPATH", "/app/scenarios")
RAILWAY_ORCHESTRATOR_RUN_LOCAL = os.environ.get("RAILWAY_ORCHESTRATOR_RUN_LOCAL", False)


@worker_process_init.connect(weak=False)
def init_tracing(*args, **kwargs):
  # per worker process: continues the backend's trace from the task message (telemetry.py), off without OTEL_TRACES_EXPORTER
  setup_tracing()


@after_setup_logger.connect(weak=False)
def setup_logger(logger, format, colorize, *args, **kwargs):
  # Celery's format for the root logger, which the modules' loggers use, with submission_id=<id> at the end (telemetry.py)
  log_submission_id(logger, format, colorize)


# https://celery.school/custom-celery-task-logger
@after_setup_task_logger.connect
def setup_task_logger(logger, *args, **kwargs):
  log_submission_id(logger, "[%(asctime)s][%(levelname)s][%(process)d][%(pathname)s:%(funcName)s:%(lineno)d] [%(task_name)s] - [%(task_id)s] - %(message)s")


class DockerComposeFlatlandBenchmarksOrchestrator(FlatlandBenchmarksOrchestrator):

  def exec(self, generate_policy_args: List[str], test_id: str, scenario_id: str, submission_id: str, subdir: str, submission_data_url: str):
    """
    Run the submission container with appropriate args.
    DATA_VOLUME and SCENARIOS_VOLUME are mapped into the submission container. In local Docker/dev testing steup, no need to prevent malicious access if the full volume is mounted.

    Parameters
    ----------
    generate_policy_args
    test_id
    scenario_id
    submission_id
    subdir
    submission_data_url

    Returns
    -------

    """
    # --data-dir must exist -- TODO fix in flatland-rl instead
    args = ["docker", "run", "--rm", "-v", f"{DATA_VOLUME}:/vol", "alpine:latest", "mkdir", "-p", f"/vol/{subdir}"]
    exec_with_logging(args if not SUDO else ["sudo"] + args)
    args = ["docker", "run", "--rm", "-v", f"{DATA_VOLUME}:/vol", "alpine:latest", "chmod", "-R", "a=rwx",
            f"/vol/{submission_id}/{test_id}/{scenario_id}"]
    exec_with_logging(args if not SUDO else ["sudo"] + args)

    # update image
    args = ["docker", "pull", submission_data_url, ]
    exec_with_logging(args if not SUDO else ["sudo"] + args)
    # record the submission's Flatland version before the run, as the K8s orchestrator's print-flatland-version init container
    # does (orchestrator.py, submission_job.yaml): a failure fails the scenario there too
    args = [
      "docker", "run", "--rm",
      "-v", f"{DATA_VOLUME}:{DATA_VOLUME_MOUNTPATH}",
      "--security-opt=no-new-privileges",
      submission_data_url,
      "python", "-c", "import sys, flatland; open(sys.argv[1], 'w').write(flatland.__version__)",
      f"{DATA_VOLUME_MOUNTPATH}/{subdir}/print-flatland-version.log",
    ]
    exec_with_logging(args if not SUDO else ["sudo"] + args)

    args = [
             "docker", "run",
             # "--rm",
             "-v", f"{DATA_VOLUME}:{DATA_VOLUME_MOUNTPATH}",
             "-v", f"{SCENARIOS_VOLUME}:{SCENARIOS_VOLUME_MOUNTPATH}",
             # Don't allow subprocesses to raise privileges, see https://github.com/codalab/codabench/blob/43e01d4bc3de26e8339ddb1463eef7d960ddb3af/compute_worker/compute_worker.py#L520
             "--security-opt=no-new-privileges",
             # Don't buffer python output, so we don't lose any
             "-e", "PYTHONUNBUFFERED=1",
             # for integration tests with localhost http
             "-e", "OAUTHLIB_INSECURE_TRANSPORT=1",
             submission_data_url,
             "flatland-trajectory-generate-from-policy",
           ] + generate_policy_args
    exec_with_logging(args if not SUDO else ["sudo"] + args, log_level_stdout=logging.DEBUG)

    args = ["docker", "run", "--rm", "-v", f"{DATA_VOLUME}:/vol", "alpine:latest", "chmod", "-R", "a=rwx",
            f"/vol/{submission_id}/{test_id}/{scenario_id}"]
    start_time_running = time.time()
    exec_with_logging(args if not SUDO else ["sudo"] + args)
    end_time_running = time.time()
    return {"running_time": end_time_running - start_time_running}

  # docker implementation has volume mapped into submission container - data is uploaded to S3 by orchestrator itself
  def _run_submission_scenario_container(self,
                                         test_id,
                                         scenario_id,
                                         submission_data_url,
                                         pkl_path,
                                         **kwargs):
    submission_id = self.submission_id
    env_path = self.load_scenario_data(scenario_id)

    data_dir = f"{DATA_VOLUME_MOUNTPATH}/{submission_id}/{test_id}/{scenario_id}"

    generate_policy_args = [
      "--data-dir", data_dir,
      "--ep-id", scenario_id,
      "--env-path", f"{SCENARIOS_VOLUME_MOUNTPATH}/{env_path}",
      # TODO old debug-environments have np_random not persisted, so pass seed to have envs behave deterministically. Should do this everywhere or assume envs are reset?
      "--post-seed", "1001"
    ]
    additional_submission_args = os.environ.get("ADDITIONAL_SUBMISSION_ARGS", None)
    if additional_submission_args is not None:
      generate_policy_args += additional_submission_args.split(" ")

    logger.info(
      f"// START running submission submission_id={submission_id},test_id={test_id},scenario_id={scenario_id},env_path={self.load_scenario_data(scenario_id)}")
    ret = self.exec(generate_policy_args, test_id, scenario_id, submission_id, f"{submission_id}/{test_id}/{scenario_id}", submission_data_url)

    self.upload_and_empty_local(test_id, submission_id, scenario_id)
    logger.info(
      f"\\\\ END running submission submission_id={submission_id},test_id={test_id},scenario_id={scenario_id},env_path={self.load_scenario_data(scenario_id)}.")
    logger.debug(
      f"\\\\ END running submission submission_id={submission_id},test_id={test_id},scenario_id={scenario_id},env_path={self.load_scenario_data(scenario_id)}: {ret}")
    return ret, None

  def upload_and_empty_local(self, test_id: str, submission_id: str, scenario_id: str):
    data_volume = Path(DATA_VOLUME_MOUNTPATH)
    scenario_folder = data_volume / submission_id / test_id / scenario_id
    logger.info(f"Uploading {scenario_folder} to s3 {S3_BUCKET}/{S3_UPLOAD_ROOT}{scenario_folder.relative_to(data_volume)}")
    for f in scenario_folder.rglob("**/*"):
      if f.is_dir():
        continue
      relative_upload_key = str(f.relative_to(data_volume))

      logger.info(f"Uploading {relative_upload_key} to {self.s3_bucket}")
      s3_utils.upload_to_s3(f, relative_upload_key, s3_bucket=self.s3_bucket, s3=self.s3)
    logger.info(f"Deleting {scenario_folder} after uploading s3 {self.s3_bucket}/{S3_UPLOAD_ROOT}/{scenario_folder.relative_to(data_volume)}")
    # a bit hacky: in test_containers_railway, /app/data is mounted as root.
    # the scenario folder holds folders (serialised_state, event_logs) and files (print-flatland-version.log)
    for d in scenario_folder.iterdir():
      if d.is_dir():
        shutil.rmtree(d)
      else:
        d.unlink()

  @staticmethod
  def load_scenario_data(scenario_id: str) -> str:
    return {
      # debug environments:
      'd99f4d35-aec5-41c1-a7b0-64f78b35d7ef': "Test_0/Level_0.pkl",
      '04d618b8-84df-406b-b803-d516c7425537': "Test_0/Level_1.pkl",
      '6f3ad83c-3312-4ab3-9740-cbce80feea91': "Test_1/Level_0.pkl",
      'f954a860-e963-431e-a09d-5b1040948f2d': "Test_1/Level_1.pkl",
      'f92bfe0c-5347-4d89-bc17-b6f86d514ef8': "Test_1/Level_2.pkl",
    }[scenario_id]

  TEST_TO_SCENARIO_IDS = {
    # debug environments:
    '4ecdb9f4-e2ff-41ff-9857-abe649c19c50': [
      'd99f4d35-aec5-41c1-a7b0-64f78b35d7ef',
      '04d618b8-84df-406b-b803-d516c7425537',
    ],
    '5206f2ee-d0a9-405b-8da3-93625e169811': [
      '6f3ad83c-3312-4ab3-9740-cbce80feea91',
      'f954a860-e963-431e-a09d-5b1040948f2d',
      'f92bfe0c-5347-4d89-bc17-b6f86d514ef8',
    ],
  }


# N.B. name to be used by send_task
@app.task(name=os.environ.get("BENCHMARK_ID"), bind=True, soft_time_limit=10 * 60, time_limit=12 * 60)
def orchestrator(self,
                 submission_data_url: str,
                 tests: List[str] = None,
                 **kwargs):
  submission_id = self.request.id
  mark_submission(submission_id)
  aws_endpoint_url = os.environ.get("AWS_ENDPOINT_URL", None)
  aws_access_key_id = os.environ.get("AWS_ACCESS_KEY_ID", None)
  aws_secret_access_key = os.environ.get("AWS_SECRET_ACCESS_KEY", None)

  FAB_API_URL = os.environ.get("FAB_API_URL")
  CLIENT_ID = os.environ.get("CLIENT_ID", 'fab-client-credentials')
  CLIENT_SECRET = os.environ.get("CLIENT_SECRET")
  TOKEN_URL = os.environ.get("TOKEN_URL", "https://keycloak.flatland.cloud/realms/flatland/protocol/openid-connect/token")
  PERCENTAGE_COMPLETE_THRESHOLD = os.environ.get("PERCENTAGE_COMPLETE_THRESHOLD", None)
  RUNNING_TIME_LIMIT = os.environ.get("RUNNING_TIME_LIMIT", None)

  s3_bucket = os.environ.get("S3_BUCKET", None)
  return DockerComposeFlatlandBenchmarksOrchestrator(
    submission_id=submission_id,
    aws_endpoint_url=aws_endpoint_url,
    aws_access_key_id=aws_access_key_id,
    aws_secret_access_key=aws_secret_access_key,
    s3_bucket=s3_bucket,
    fab_api_url=FAB_API_URL,
    client_id=CLIENT_ID,
    client_secret=CLIENT_SECRET,
    token_url=TOKEN_URL,
    percentage_complete_threshold=float(PERCENTAGE_COMPLETE_THRESHOLD) if PERCENTAGE_COMPLETE_THRESHOLD is not None else None,
    running_time_limit=float(RUNNING_TIME_LIMIT) if RUNNING_TIME_LIMIT is not None else None,
  ).orchestrator(
    submission_data_url=submission_data_url,
    tests=tests,
    **kwargs
  )


# https://stackoverflow.com/questions/21953835/run-subprocess-and-print-output-to-logging
def exec_with_logging(exec_args: List[str], log_level_stdout=logging.INFO, log_level_stderr=logging.WARNING, collect: bool = False):
  logger.info(f"/ Start %s", exec_args)
  try:
    proc = subprocess.Popen(exec_args, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    stdout, stderr = proc.communicate()
    stdo = log_subprocess_output(TextIOWrapper(BytesIO(stdout)), level=log_level_stdout, label=str(exec_args), collect=collect)
    stde = log_subprocess_output(TextIOWrapper(BytesIO(stderr)), level=log_level_stderr, label=str(exec_args), collect=collect)
    logger.info("\\ End %s with code %s", exec_args, proc.returncode)
    if proc.returncode != 0:
      logger.info(stdo)
      logger.error(stde)
      raise RuntimeError(f"Failed to run {exec_args}. Stdout={stdo}. Stderr={stde}")
    return stdo, stde
  except (OSError, subprocess.CalledProcessError) as exception:
    raise RuntimeError(f"Failed to run {exec_args}.") from exception


# https://stackoverflow.com/questions/21953835/run-subprocess-and-print-output-to-logging
def log_subprocess_output(pipe, level=logging.DEBUG, label="", collect: bool = False) -> Optional[List[str]]:
  s = []
  for line in pipe.readlines():
    logger.log(level, "[from subprocess %s] %s", label, line.rstrip("\n"))
    if collect:
      s.append(line)
  if collect:
    return s
  return None


# based on https://github.com/codalab/codabench/blob/develop/orchestrator/orchestrator.py:_run_container_engine_cmd
# no live WebSocket communication
async def run_async_and_catch_output(future, exec_args):
  logger.info(f"/ Start run async %s", exec_args)
  # TODO pipe to logger as well
  proc = await  asyncio.create_subprocess_exec(
    *exec_args,
    stdout=asyncio.subprocess.PIPE,
    stderr=asyncio.subprocess.PIPE
  )
  stdout, stderr = await proc.communicate()
  # simulate interface as in k8s
  _ret = {}
  _ret["job_status"] = "Complete" if proc.returncode == 0 else proc.returncode
  _ret["image_id"] = ""
  _ret["log"] = stdout + stderr
  _ret["job"] = ""
  _ret["pod"] = ""
  future.set_result(_ret)
  logger.info(f"task rc=%s (for %s)", proc.returncode, exec_args)
  logger.debug(f"task stdout=%s", stdout)
  logger.debug(f"task stderr=%s", stderr)
  logger.info(f"\\ End run async %s", exec_args)
  if proc.returncode != 0:
    raise Exception(f"Failed execution {exec_args}")


# https://superfastpython.com/asyncio-gather-cancel-all-if-one-fails/
async def run_all_fail_fast(*group):
  gathered_tasks = asyncio.gather(*group)
  try:
    # wait for the group of tasks to complete
    await gathered_tasks
  except Exception as e:
    # report failure
    logger.error(f'A task failed with: {e}, canceling all tasks')
    # cancel all tasks
    cancel_all_tasks()
    # wait a while
    await asyncio.sleep(2)
    raise e


# cancel all tasks except the current task
def cancel_all_tasks():
  # get all running tasks
  tasks = asyncio.all_tasks()
  # get the current task
  current = asyncio.current_task()
  # remove current task from all tasks
  tasks.remove(current)
  # cancel all remaining running tasks
  for task in tasks:
    task.cancel()
