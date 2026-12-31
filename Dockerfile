# The image contains licensed GRID data from work/. Keep it in a private registry and delete it after judging.
FROM node:24-alpine
WORKDIR /app
COPY outputs outputs
COPY tools tools
COPY work work
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node","outputs/Demo.mjs"]
