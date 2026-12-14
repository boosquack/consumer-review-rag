# Web app (web/server.py). Needs GROQ_API_KEY set on the host at run time.
FROM python:3.11-slim
WORKDIR /app
ENV HF_HOME=/app/.hf PYTHONUNBUFFERED=1

# CPU-only torch first, so pip does not pull the much larger GPU build.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY web/requirements.txt web/requirements.txt
RUN pip install --no-cache-dir -r web/requirements.txt

COPY src src
COPY web web
COPY eval/answers.json eval/faithfulness.json eval/
COPY data/processed data/processed

# Download the embedding model and build the index now, so starting is fast.
RUN python -m src.index

EXPOSE 8000
CMD ["sh", "-c", "uvicorn web.server:app --host 0.0.0.0 --port ${PORT:-8000}"]
