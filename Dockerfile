FROM python:3.12-alpine

LABEL org.opencontainers.image.source="https://github.com/haikalhakimiramblie-gif/csc536-shop-and-route"
LABEL org.opencontainers.image.description="Shop-and-Route | Kedai Runcit (Form 4 Mathematics)"

WORKDIR /app

RUN addgroup -S app && adduser -S -G app app

COPY --chown=app:app . /app

USER app

EXPOSE 18536

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:18536/ || exit 1

CMD ["python", "-u", "server/serve.py", "--host", "0.0.0.0", "--port", "18536", "--no-browser"]
