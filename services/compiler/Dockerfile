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
# ATtiny85 core for the Franzininho board (ATTinyCore by Spence Konde, LGPL-2.1, compiled into
# learners' firmware like the AVR core). It reuses the arduino:avr compiler installed above.
ARG ATTINYCORE_VERSION=1.5.2
ARG ATTINYCORE_INDEX=https://drazzy.com/package_drazzy.com_index.json
RUN arduino-cli core update-index --additional-urls ${ATTINYCORE_INDEX} \
 && arduino-cli core install ATTinyCore:avr@${ATTINYCORE_VERSION} --additional-urls ${ATTINYCORE_INDEX} \
 && printf '%s\n' \
    'recipe.hooks.savehex.presavehex.1.pattern.linux=true' \
    'recipe.hooks.savehex.presavehex.2.pattern.linux=true' \
    'recipe.hooks.savehex.presavehex.3.pattern.linux=true' \
    'recipe.hooks.savehex.presavehex.4.pattern.linux=true' \
    'recipe.hooks.savehex.presavehex.5.pattern.linux=true' \
    > ~/.arduino15/packages/ATTinyCore/hardware/avr/${ATTINYCORE_VERSION}/platform.local.txt
# Those ATTinyCore hooks chmod scripts in the (read-only) core and write a disassembly listing
# next to the sketch; neither is needed to produce the .hex, so platform.local.txt skips them.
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

# Our own libraries (code in this repo), copied into the sketchbook libraries folder.
COPY --chown=compiler libraries-local /home/compiler/Arduino/libraries
RUN arduino-cli lib list | grep -q IoTSproutMQTT

WORKDIR /srv
COPY --chown=compiler pyproject.toml uv.lock ./
# Exactly the versions in uv.lock (hash-checked), so the image matches what pip-audit checked.
RUN pip install --user --no-cache-dir uv==0.11.27 \
 && ~/.local/bin/uv export --locked --no-dev --no-emit-project --format requirements-txt -o /tmp/req.txt \
 && pip install --user --no-cache-dir --require-hashes -r /tmp/req.txt \
 && pip uninstall -y uv && rm /tmp/req.txt
COPY --chown=compiler app ./app

# Root filesystem is read-only at runtime; /tmp is the only writable mount.
ENV ARDUINO_BUILD_CACHE_PATH=/tmp/arduino-cache

EXPOSE 8000
# Keep idle connections open longer than clients do (Node's fetch drops them after 4 s), so a
# client never reuses a socket the server has just closed.
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-keep-alive", "65"]
