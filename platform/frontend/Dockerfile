FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
# 1.87.0: external plugins (build context «plugins» of compose.yaml): only their plugin.json and frontend/
COPY --from=plugins . ./external-plugins/
RUN find ./external-plugins -mindepth 2 -maxdepth 2 ! -name plugin.json ! -name frontend -exec rm -rf {} +
# 1.92.0: a plugin's own dependencies (frontend/package.json + package-lock.json, e.g. monaco-editor of «EDT (веб)»)
RUN for dir in ./external-plugins/*/frontend; do \
      if [ -f "$dir/package.json" ]; then rm -rf "$dir/node_modules" && (cd "$dir" && npm ci --omit=dev --no-audit --no-fund); fi; \
    done
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
