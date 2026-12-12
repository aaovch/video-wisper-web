FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates tar && rm -rf /var/lib/apt/lists/*
COPY requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt
WORKDIR /app
COPY *.mjs *.py report-format.json ./
USER node
RUN node -e "import('./cloud-job.mjs').then(()=>process.exit(1)).catch(e=>{if(e.message!=='Cloud job configuration missing')throw e})"
CMD ["node", "cloud-job.mjs"]
