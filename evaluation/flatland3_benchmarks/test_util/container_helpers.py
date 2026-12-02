import logging
import time

from celery import Celery
from oauthlib.oauth2 import BackendApplicationClient
from requests_oauthlib import OAuth2Session

from fab_clientlib import ApiClient, Configuration, DefaultApi

logger = logging.getLogger(__name__)

# DEPENDENCY SWITCH:
# Pinned to the last :latest built before flatland-baselines#80-#90 moved flatland-baselines from flatland-rl==4.3.0 to
# flatland-rl@main (build of flatland-baselines c0efe899 on 2026-11-25). Its trajectories must be readable by the
# orchestrator's flatland-rl==4.3.0 (orchestrator/requirements.txt): flatland-rl main added Agent fields, which 4.3.0
# cannot unpickle. Move back to a tag together with the orchestrator's flatland-rl pin.
DLA_SUBMISSION_IMAGE = ("ghcr.io/flatland-association/flatland-baselines-deadlock-avoidance-heuristic"
                        "@sha256:bbf551c0af44d8db4651e4c2a2929e65287f69ed5d909211923184cf043f20e3")


def wait_for_completion(submission_id: str):
  start_time = time.time()
  app = Celery(
    broker="amqp://localhost:5672",
    backend="rpc://",
  )
  logger.info(f"/ Start waiting for submission from portal for submission_id={submission_id}.....")
  time.sleep(3)
  inspect = app.control.inspect()
  while True:
    logger.info(inspect.active().values())
    active = [e2 for e in inspect.active().values() for e2 in e]
    logger.info(active)
    if len(active) > 0:
      seconds = 5
      time.sleep(seconds)
    else:
      break
  duration = time.time() - start_time
  logger.info(
    f"\\ End waiting for submission from portal for submission_id={submission_id}. Took {duration} seconds.")


def backend_application_flow(
  client_id='fab',
  client_secret='top-secret',
  token_url='http://localhost:8081/realms/flatland/protocol/openid-connect/token'
):
  """
  Resource Owner Client Credentials Grant Type (grant_type=client_credentials) flow aka. Backend Application Flow.
  https://requests-oauthlib.readthedocs.io/en/latest/oauth2_workflow.html#backend-application-flow
  """
  # Create OAuth session
  client = BackendApplicationClient(client_id=client_id)
  oauth = OAuth2Session(client=client)
  # After user authorization, fetch token
  token = oauth.fetch_token(
    token_url,
    client_id=client_id,
    client_secret=client_secret,
  )
  return token


def authenticate() -> DefaultApi:
  token = backend_application_flow(
    client_id='fab-client-credentials',
    client_secret='top-secret',
    token_url='http://localhost:8081/realms/flatland/protocol/openid-connect/token',
  )
  return DefaultApi(ApiClient(configuration=Configuration(host="http://localhost:8000", access_token=token["access_token"])))
