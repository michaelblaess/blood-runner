# Blood toolchain with clang and wasm-ld, enough to check, test and build the game.
FROM debian:trixie-slim
RUN apt-get update -qq \
 && apt-get install -y -qq --no-install-recommends clang-19 lld-19 llvm-19 libc6-dev curl ca-certificates git >/dev/null \
 && ln -s /usr/bin/clang-19 /usr/local/bin/clang \
 && ln -s /usr/bin/ld.lld-19 /usr/local/bin/ld.lld \
 && ln -s /usr/bin/wasm-ld-19 /usr/local/bin/wasm-ld
RUN useradd -m dev
USER dev
WORKDIR /home/dev
ENV PATH=/home/dev/.blood/bin:/usr/local/bin:/usr/bin:/bin BLOOD_VERSION=0.0.30
RUN curl -fsSL https://blood-lang.org/install.sh | sh
