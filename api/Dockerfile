FROM python:3.12-slim
WORKDIR /app
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir fastapi==0.115.12 uvicorn==0.34.2 psycopg[binary]==3.2.9
COPY . .
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
