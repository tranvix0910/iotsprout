FROM python:3.13-slim

# Espressif's QEMU fork (GPL-2.0), the official prebuilt release, unmodified. It runs as a
# separate program; the service only talks to it over unix sockets. Source for this exact
# release: https://github.com/espressif/qemu/releases/tag/esp-develop-9.2.2-20261109
# (qemu-esp_develop_9.2.2_20261109-src.tar.xz, sha256 8de22e32...bdc4).
ARG QEMU_RELEASE=esp-develop-9.2.2-20261109
ARG QEMU_FILE_VERSION=esp_develop_9.2.2_20261109
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl ca-certificates xz-utils libpixman-1-0 libgcrypt20 libsdl2-2.0-0 libslirp0 libglib2.0-0 \
 && case "${TARGETARCH:-$(dpkg --print-architecture)}" in \
      amd64) arch=x86_64; xt=fbc3bffa9fa71192847969a627a584aabe2e86d85bed4902a096ff06c2b8a815; \
             rv=afa59465495295b8aa4f804768983fa30b0bbf33d0f68a047f9caa436b9164c0 ;; \
      arm64) arch=aarch64; xt=dad4a8f44b5649b1f110963d479a77edb0ad2484cde79403e3a19c50efdd5281; \
             rv=4038e03d6e312b2372106516855a2c72eda02b49f6480917c55e56e04d958781 ;; \
      *) echo "unsupported arch" >&2; exit 1 ;; \
    esac \
 && base=https://github.com/espressif/qemu/releases/download/${QEMU_RELEASE} \
 && mkdir -p /opt/qemu && cd /tmp \
 && curl -fsSLo xt.tar.xz ${base}/qemu-xtensa-softmmu-${QEMU_FILE_VERSION}-${arch}-linux-gnu.tar.xz \
 && curl -fsSLo rv.tar.xz ${base}/qemu-riscv32-softmmu-${QEMU_FILE_VERSION}-${arch}-linux-gnu.tar.xz \
 && echo "${xt}  xt.tar.xz" | sha256sum -c - && echo "${rv}  rv.tar.xz" | sha256sum -c - \
 && tar xJf xt.tar.xz -C /opt/qemu --strip-components=1 \
 && tar xJf rv.tar.xz -C /opt/qemu --strip-components=1 \
 && rm -rf xt.tar.xz rv.tar.xz /opt/qemu/lib /opt/qemu/include \
 && apt-get purge -y curl xz-utils && apt-get autoremove -y && rm -rf /var/lib/apt/lists/* \
 && /opt/qemu/bin/qemu-system-xtensa --version && /opt/qemu/bin/qemu-system-riscv32 --version

RUN useradd -m sim
USER sim
WORKDIR /srv
COPY --chown=sim pyproject.toml uv.lock ./
# Exactly the versions in uv.lock (hash-checked), so the image matches what pip-audit checked.
RUN pip install --user --no-cache-dir uv==0.11.27 \
 && ~/.local/bin/uv export --locked --no-dev --no-emit-project --format requirements-txt -o /tmp/req.txt \
 && pip install --user --no-cache-dir --require-hashes -r /tmp/req.txt \
 && pip uninstall -y uv && rm /tmp/req.txt
COPY --chown=sim app ./app

# Root filesystem is read-only at runtime; /tmp (flash images, sockets) is the only writable mount.
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--ws-max-size", "6291456"]
