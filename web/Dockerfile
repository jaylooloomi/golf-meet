FROM node:22-alpine
WORKDIR /site
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --no-audit
COPY --chown=node:node . .
RUN npx next build
USER node
CMD ["node_modules/.bin/next","start"]
