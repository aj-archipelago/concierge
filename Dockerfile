FROM node:22.23.5-bookworm-slim AS node-runtime
# Bootstrap apt HTTPS with Node's bundled Mozilla roots. Ubuntu installs and
# maintains its own ca-certificates bundle during package installation.
RUN node -e "require('fs').writeFileSync('/tmp/ca-certificates.crt', require('tls').rootCertificates.join('\n') + '\n')"

# CVE-2026-111497: pin the upstream fix while distro Brotli packages lag.
FROM ubuntu:24.04 AS brotli-security
ARG APT_MIRROR=https://archive.ubuntu.com/ubuntu
COPY --from=node-runtime /tmp/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN sed -i -e "s|http://archive.ubuntu.com/ubuntu|${APT_MIRROR}|g" \
    -e "s|http://security.ubuntu.com/ubuntu|${APT_MIRROR}|g" /etc/apt/sources.list.d/ubuntu.sources \
    && apt-get update --error-on=any && apt-get install -y --no-install-recommends build-essential cmake curl ca-certificates
RUN curl -fsSL https://github.com/google/brotli/archive/refs/tags/v1.2.1.tar.gz -o /tmp/brotli.tgz \
    && echo "98d35d11a78dc453aebb7d10c3748f3f73ff78c8267c0dc697b8631f67bf7e8f  /tmp/brotli.tgz" | sha256sum -c - \
    && tar -xzf /tmp/brotli.tgz -C /tmp \
    && cmake -S /tmp/brotli-1.2.1 -B /tmp/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=ON -DCMAKE_INSTALL_PREFIX=/usr -DCMAKE_INSTALL_LIBDIR=lib/$(gcc -print-multiarch) \
    && cmake --build /tmp/build -j2 \
    && DESTDIR=/tmp/package cmake --install /tmp/build \
    && printf 'Brotli security round trip\n' > /tmp/plain \
    && /tmp/build/brotli -f /tmp/plain -o /tmp/plain.br \
    && /tmp/build/brotli -d /tmp/plain.br -o /tmp/decoded \
    && cmp /tmp/plain /tmp/decoded \
    && rm -rf /tmp/package/usr/bin /tmp/package/usr/include /tmp/package/usr/share/man \
    && find /tmp/package/usr/lib -name '*.a' -delete \
    && find /tmp/package/usr/lib -type d -name pkgconfig -exec rm -rf {} + \
    && mkdir -p /tmp/package/DEBIAN /tmp/package/usr/share/doc/libbrotli1 \
    && cp /tmp/brotli-1.2.1/LICENSE /tmp/package/usr/share/doc/libbrotli1/copyright \
    && printf 'Package: libbrotli1\nVersion: 1.2.1-0concierge1\nArchitecture: %s\nMulti-Arch: same\nDepends: libc6 (>= 2.39)\nMaintainer: Concierge Maintainers\nDescription: Brotli shared libraries with CVE-2026-111497 fixed\n' "$(dpkg --print-architecture)" > /tmp/package/DEBIAN/control \
    && dpkg-deb --build /tmp/package /tmp/libbrotli1-security.deb

FROM ubuntu:24.04 AS base
ARG APT_MIRROR=https://archive.ubuntu.com/ubuntu
COPY --from=node-runtime /tmp/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
RUN sed -i -e "s|http://archive.ubuntu.com/ubuntu|${APT_MIRROR}|g" \
    -e "s|http://security.ubuntu.com/ubuntu|${APT_MIRROR}|g" /etc/apt/sources.list.d/ubuntu.sources

# Keep Ubuntu for MongoDB's Ubuntu 24.04 crypt shared library, and use the
# patched official Node binary instead of an unversioned NodeSource install.
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
RUN apt-get update --error-on=any && apt-get install -y --no-install-recommends curl ca-certificates libstdc++6 \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://registry.npmjs.org/npm/-/npm-11.21.1.tgz -o /tmp/npm-11.21.1.tgz \
    && echo "dd77c48eb845f4856c2cdba347cfb52bd877a2655a1ea48ff0c4796e3df9dd7b  /tmp/npm-11.21.1.tgz" | sha256sum -c - \
    && mkdir -p /opt/npm-11.21.1 \
    && tar -xzf /tmp/npm-11.21.1.tgz -C /opt/npm-11.21.1 --strip-components=1 \
    && node /opt/npm-11.21.1/bin/npm-cli.js --version \
    && printf '%s\n' '#!/bin/sh' 'exec node /opt/npm-11.21.1/bin/npm-cli.js "$@"' > /usr/local/bin/npm \
    && printf '%s\n' '#!/bin/sh' 'exec node /opt/npm-11.21.1/bin/npx-cli.js "$@"' > /usr/local/bin/npx \
    && chmod +x /usr/local/bin/npm /usr/local/bin/npx \
    && rm /tmp/npm-11.21.1.tgz
FROM base AS deps
WORKDIR /app

COPY .npmrc package.json yarn.lock* package-lock.json* pnpm-lock.yaml* ./
RUN \
  if [ -f yarn.lock ]; then yarn --frozen-lockfile; \
  elif [ -f package-lock.json ]; then npm ci --legacy-peer-deps --no-audit --no-fund; \
  elif [ -f pnpm-lock.yaml ]; then yarn global add pnpm && pnpm i --frozen-lockfile; \
  else echo "Lockfile not found." && exit 1; \
  fi

FROM base AS builder
WORKDIR /app
RUN apt-get update --error-on=any && apt-get install -y python3 make g++ \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED 1

ARG CORTEX_GRAPHQL_API_URL
ENV CORTEX_GRAPHQL_API_URL=$CORTEX_GRAPHQL_API_URL
ARG CORTEX_GRAPHQL_API_BLUE_URL
ENV CORTEX_GRAPHQL_API_BLUE_URL=$CORTEX_GRAPHQL_API_BLUE_URL
ARG CORTEX_MEDIA_API_URL
ENV CORTEX_MEDIA_API_URL=$CORTEX_MEDIA_API_URL
ARG NEXT_PUBLIC_AMPLITUDE_API_KEY
ENV NEXT_PUBLIC_AMPLITUDE_API_KEY=$NEXT_PUBLIC_AMPLITUDE_API_KEY
ARG NEXT_PUBLIC_ATLASSIAN_CLIENT_ID
ENV NEXT_PUBLIC_ATLASSIAN_CLIENT_ID=$NEXT_PUBLIC_ATLASSIAN_CLIENT_ID
ARG NEXT_PUBLIC_BASE_PATH
ENV NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH
ARG NEXT_PUBLIC_STORAGE_ORIGINS
ENV NEXT_PUBLIC_STORAGE_ORIGINS=$NEXT_PUBLIC_STORAGE_ORIGINS
ARG NEXT_PUBLIC_AUTH_USE_EASY_AUTH
ENV NEXT_PUBLIC_AUTH_USE_EASY_AUTH=$NEXT_PUBLIC_AUTH_USE_EASY_AUTH
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

RUN npm run prebuild --legacy-peer-deps && npm run build --legacy-peer-deps

FROM base AS runner
WORKDIR /app
ENV NODE_ENV production
ARG CORTEX_MEDIA_API_URL
ENV CORTEX_MEDIA_API_URL=$CORTEX_MEDIA_API_URL

# Install system dependencies first (cached)
RUN apt-get update --error-on=any && apt-get install -y curl libssl3 && apt-get clean && rm -rf /var/lib/apt/lists/*

# Setup mongo_crypt_lib once (cached)
RUN ARCH=$(uname -m) \
    && case "$ARCH" in \
         x86_64) MONGO_ARCH="x86_64" ;; \
         aarch64|arm64) MONGO_ARCH="aarch64" ;; \
         *) echo "Unsupported architecture: $ARCH. Supported architectures are x86_64 and aarch64/arm64." >&2; exit 1 ;; \
       esac \
    && curl -O https://downloads.mongodb.com/linux/mongo_crypt_shared_v1-linux-${MONGO_ARCH}-enterprise-ubuntu2404-8.0.4.tgz \
    && mkdir -p /tmp/mongo_crypt \
    && tar -xf mongo_crypt_shared_v1-linux-${MONGO_ARCH}-enterprise-ubuntu2404-8.0.4.tgz -C /tmp/mongo_crypt \
    && mkdir -p /app/mongo_crypt_lib \
    && find /tmp/mongo_crypt -name "mongo_crypt_v1.so" -exec mv {} /app/mongo_crypt_lib/mongo_crypt_v1.so \; \
    && rm -rf /tmp/mongo_crypt mongo_crypt_shared_v1-linux-${MONGO_ARCH}-enterprise-ubuntu2404-8.0.4.tgz \
    && chmod 755 /app/mongo_crypt_lib/mongo_crypt_v1.so

RUN groupadd --system --gid 1001 nodejs
RUN useradd --system --uid 1001 --gid nodejs nextjs

# Set ownership (only needs to happen once)
RUN chown -R nextjs:nodejs /app/mongo_crypt_lib

COPY --from=builder /app/public ./public
RUN mkdir .next && chown nextjs:nodejs .next
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Widget previews use an isolated Chromium context, without account credentials.
COPY --from=deps /app/node_modules/playwright ./node_modules/playwright
COPY --from=deps /app/node_modules/playwright-core ./node_modules/playwright-core
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
RUN node node_modules/playwright/cli.js install --with-deps chromium \
    && chmod -R a+rX /opt/playwright

ENV MONGOCRYPT_PATH=/app/mongo_crypt_lib/mongo_crypt_v1.so

RUN rm -rf /opt/npm-11.21.1 && rm -f /usr/local/bin/npm /usr/local/bin/npx

COPY --from=brotli-security /tmp/libbrotli1-security.deb /tmp/libbrotli1-security.deb
RUN apt-get update --error-on=any && apt-get upgrade -y \
    && dpkg -i /tmp/libbrotli1-security.deb && rm /tmp/libbrotli1-security.deb \
    && rm -rf /var/lib/apt/lists/*

USER nextjs
EXPOSE 3000
ENV PORT 3000
ENV HOSTNAME "0.0.0.0"

CMD ["node", "server.js"]
