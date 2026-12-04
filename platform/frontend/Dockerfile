FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
# 1.102.0: static pages (public/swagger - published APIs)
COPY public ./public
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
# 1.102.0: the page of published APIs (public/swagger) takes Swagger UI from swagger-ui-dist, served by nginx itself
RUN mkdir -p dist/swagger && cp node_modules/swagger-ui-dist/swagger-ui-bundle.js node_modules/swagger-ui-dist/swagger-ui.css        node_modules/swagger-ui-dist/favicon-32x32.png dist/swagger/

FROM nginx:1.29-alpine
# 1.106.2: a template (environment at start: AFTERTIME_CSP_IMG - further sources of pictures for the CSP)
ENV AFTERTIME_CSP_IMG=""
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
