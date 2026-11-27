# Music Drift API for the web version (YouTube audio + lyrics/artwork proxy). Deployed on Render (render.yaml).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
# yt-dlp needs a JavaScript runtime (Deno) to read YouTube's player
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno
RUN pip install --no-cache-dir -U "yt-dlp[default]"
WORKDIR /app
COPY server.py .
ENV CLOUD=1 PYTHONUNBUFFERED=1
CMD ["python", "server.py", "--no-browser"]
