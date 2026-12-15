# 운영 MCP 서버(server.py)와 로그 따라 적기(logtail.py)가 같이 쓰는 이미지
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
EXPOSE 8765
CMD ["python", "-u", "server.py"]
