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
# Raspberry Pi Pico core (Earle Philhower arduino-pico, LGPL-2.1, linked into learners'
# firmware like the AVR core). The RISC-V and OpenOCD tools are only for RP2350 and uploads,
# so they are removed in the same layer to keep the image small.
ARG ARDUINO_PICO_VERSION=6.5.0
ARG RP2040_INDEX=https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json
RUN arduino-cli config init \
 && arduino-cli config add board_manager.additional_urls ${RP2040_INDEX} \
 && arduino-cli core update-index \
 && arduino-cli core install rp2040:rp2040@${ARDUINO_PICO_VERSION} \
 && rm -rf ~/.arduino15/packages/rp2040/tools/pqt-gcc-riscv ~/.arduino15/packages/rp2040/tools/pqt-openocd \
    ~/.arduino15/staging
COPY --chown=compiler libraries.txt /tmp/libraries.txt
RUN arduino-cli lib update-index \
 && grep -v -E '^\s*(#|$)' /tmp/libraries.txt | tr '\n' '\0' | xargs -0 arduino-cli lib install \
 && arduino-cli lib list

WORKDIR /srv
COPY --chown=compiler pyproject.toml ./
RUN pip install --user --no-cache-dir "fastapi>=0.115" "uvicorn[standard]>=0.30"
COPY --chown=compiler app ./app

# Root filesystem is read-only at runtime; /tmp is the only writable mount.
ENV ARDUINO_BUILD_CACHE_PATH=/tmp/arduino-cache

EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
