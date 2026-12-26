FROM node:22-alpine

WORKDIR /app

COPY package.json LICENSE README.md server.json glama.json ./
COPY bin ./bin

USER node

ENTRYPOINT ["node", "/app/bin/apps66-mcp.mjs"]
