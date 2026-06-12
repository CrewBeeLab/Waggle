FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    WAGGLE_DEPLOYMENT_ENV=release \
    WAGGLE_PROFILE=server \
    WAGGLE_STORAGE_DRIVER=postgres \
    WAGGLE_HTTP_HOST=0.0.0.0 \
    WAGGLE_HTTP_PORT=8080

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json tsconfig.base.json workspace.manifest.json ./
COPY apps ./apps
COPY packages ./packages
COPY config ./config
COPY examples ./examples
COPY scripts ./scripts

RUN corepack enable \
  && corepack prepare pnpm@11.1.2 --activate \
  && pnpm install --frozen-lockfile \
  && if [ -f apps/control-plane/src/main.ts ]; then \
    pnpm build:ts && pnpm build:contracts; \
  elif [ ! -f apps/control-plane/dist/main.js ]; then \
    echo "Missing compiled Control Plane dist. Build from source or package with compiled dist." >&2; \
    exit 1; \
  fi

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/waggle/v1/health').then((response)=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/start.mjs", "--environment", "release", "--profile", "server", "--database", "postgres", "--host", "0.0.0.0", "--port", "8080"]
