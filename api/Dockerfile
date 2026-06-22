FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first so the pip-install layer caches across code-only
# changes. Built with repo-root context (docker build -f api/Dockerfile .);
# the root requirements.txt mirrors api/requirements.txt.
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# The spaCy model must be baked into the image — lifespan calls
# spacy.load("en_core_web_sm") at startup, which crashes without it.
RUN python -m spacy download en_core_web_sm

# Repo-root context so the `api` package and its relative imports resolve
# under `uvicorn api.main:app`. The root .dockerignore keeps
# web/node_modules, tests/, and .env files out of the image.
COPY . .

EXPOSE 8000

CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
