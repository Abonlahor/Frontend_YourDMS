FROM node:22-alpine
WORKDIR /app
RUN addgroup -S yourdms && adduser -S yourdms -G yourdms
COPY --chown=yourdms:yourdms package.json server.js ./
COPY --chown=yourdms:yourdms public ./public
USER yourdms
ENV NODE_ENV=production \
    PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/healthz || exit 1
CMD ["node", "server.js"]
