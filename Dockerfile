FROM python:3.12-alpine
WORKDIR /app
COPY . .
ENV PORT=8000 HOST=0.0.0.0 DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1
RUN mkdir -p /data/gallery
EXPOSE 8000
CMD ["python3", "server.py"]
