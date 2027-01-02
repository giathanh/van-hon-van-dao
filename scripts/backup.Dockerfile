# Image of the `backup` compose service: pg_dump of the same major version as the database, and rclone.
FROM node:26-alpine
RUN apk add --no-cache postgresql18-client rclone ca-certificates
WORKDIR /app
RUN echo '{"type":"module"}' > package.json && mkdir /backups && chown node:node /backups
COPY scripts/backup.ts ./
USER node
HEALTHCHECK --interval=5m --timeout=10s --start-period=10m CMD node backup.ts health
CMD ["node", "backup.ts"]
