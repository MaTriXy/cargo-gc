# The Linux machine for bench/target-growth.ts runs of large projects: Ubuntu with the system
# libraries their builds link (GTK and WebKit for tauri, fontconfig and Vulkan for zed, GStreamer
# for servo and codex, ...), Bun, and rustup with no toolchain; each project's pinned one is
# installed when it is first needed, 1.100.0 where it pins none.
#
#   docker build -t cargo-gc-bench-linux -f bench/linux.Dockerfile bench
#   docker run -d --user "$(id -u):$(id -g)" -v /var/tmp/cargo-gc-bench:/work -e HOME=/work/home \
#     cargo-gc-bench-linux bash -c '...'
#
# Mount the work directory from the host, so du measures the host's file system.
FROM ubuntu:26.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      autoconf automake build-essential ca-certificates clang cmake curl gettext git jq libtool lld \
      llvm-dev libclang-dev m4 meson mold nasm ninja-build perl pkg-config protobuf-compiler \
      python3 python3-venv unzip xz-utils yasm \
      libssl-dev zlib1g-dev libzstd-dev libsqlite3-dev libpq-dev libmariadb-dev libcap-dev \
      libseccomp-dev libudev-dev libdbus-1-dev libunwind-dev libglib2.0-dev libpam0g-dev \
      libasound2-dev libpulse-dev libpipewire-0.3-dev \
      libfontconfig-dev libfreetype-dev libharfbuzz-dev \
      libx11-dev libx11-xcb-dev libxcb1-dev libxcb-randr0-dev libxcb-shape0-dev libxcb-xfixes0-dev \
      libxcb-render0-dev libxkbcommon-dev libxkbcommon-x11-dev libxi-dev libxrandr-dev libxcursor-dev \
      libxtst-dev libxdo-dev libxfixes-dev libxinerama-dev \
      libwayland-dev wayland-protocols libegl-dev libgl-dev libgles-dev libvulkan-dev libdrm-dev libgbm-dev \
      libgtk-3-dev libwebkit2gtk-4.1-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev \
      libayatana-appindicator3-dev librsvg2-dev \
      libgstreamer1.0-dev libgstreamer-plugins-base1.0-dev libgstreamer-plugins-bad1.0-dev \
      libvpx-dev libopus-dev libyuv-dev libaom-dev \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.4.4/bun-linux-x64.zip \
    && unzip -q /tmp/bun.zip -d /tmp && mv /tmp/bun-linux-x64/bun /usr/local/bin/bun && rm -rf /tmp/bun*

RUN curl -fsSL -o /usr/local/bin/rustup-init https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init \
    && chmod +x /usr/local/bin/rustup-init
