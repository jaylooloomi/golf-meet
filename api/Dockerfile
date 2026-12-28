FROM python:3.12-slim
WORKDIR /app
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir fastapi==0.115.12 uvicorn==0.34.2 psycopg[binary]==3.2.9 redis==5.2.1 pillow==11.3.0 websockets==15.0.1 minio==7.2.15
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir pyotp==2.9.0 httpx==0.28.1 "PyJWT[crypto]==2.10.1" pywebpush==2.0.3 imageio-ffmpeg==0.6.0
COPY . .
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
