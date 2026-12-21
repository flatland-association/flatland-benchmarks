
ARG ORCHESTRATOR_DEPS_IMAGE=ghcr.io/flatland-association/fab-flatland3-benchmarks-orchestrator:latest
FROM ${ORCHESTRATOR_DEPS_IMAGE}

# switch to root again
USER root

RUN apt-get update \
 && apt-get install -y sudo

RUN usermod -a -G sudo runner

RUN echo '%sudo ALL=(ALL) NOPASSWD:ALL' >> /etc/sudoers

# configure runner
USER runner

RUN sudo ls /tmp

# DEPENDENCY SWITCH
#RUN #python -m pip install git+https://github.com/flatland-association/flatland-rl.git@main
RUN python -m pip install flatland-rl==4.3.0

# the orchestrator's current requirements on top of the (possibly older) deps image, e.g. OpenTelemetry (telemetry.py);
# a no-op where the deps image was built from the same requirements.txt
COPY evaluation/flatland3_benchmarks/orchestrator/requirements.txt /tmp/orchestrator-requirements.txt
RUN python -m pip install -r /tmp/orchestrator-requirements.txt
