FROM python:3.13-slim

ARG ARDUINO_CLI_VERSION=1.6.0
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
 && curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/v${ARDUINO_CLI_VERSION}/install.sh \
    | BINDIR=/usr/local/bin sh -s ${ARDUINO_CLI_VERSION} \
 && rm -rf /var/lib/apt/lists/*

RUN useradd -m compiler
USER compiler
# Cores are installed at build time; the running container has no network.
RUN arduino-cli core update-index && arduino-cli core install arduino:avr
COPY --chown=compiler libraries.txt /tmp/libraries.txt
RUN arduino-cli lib update-index \
 && grep -v -E '^\s*(#|$)' /tmp/libraries.txt | tr '\n' '\0' | xargs -0 arduino-cli lib install \
 && arduino-cli lib list

# Our own libraries (code in this repo), copied into the sketchbook libraries folder.
COPY --chown=compiler libraries-local /home/compiler/Arduino/libraries
RUN arduino-cli lib list | grep -q IoTSproutMQTT

WORKDIR /srv
COPY --chown=compiler pyproject.toml ./
RUN pip install --user --no-cache-dir "fastapi>=0.115" "uvicorn[standard]>=0.30"
COPY --chown=compiler app ./app

# Root filesystem is read-only at runtime; /tmp is the only writable mount.
ENV ARDUINO_BUILD_CACHE_PATH=/tmp/arduino-cache

EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
