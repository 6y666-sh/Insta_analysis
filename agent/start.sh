#!/bin/bash
# 컨테이너 시작 스크립트: 세 프로세스를 함께 띄워요.
#   1) langgraph dev  : agent.py 의 그래프(agent, chat)를 A2A 서버로 열어요 (:2024)
#   2) listener.py    : Agora SSE 를 듣다가 메시지를 1) 로 넘기고 답장을 Agora 로 보내요
#   3) watcher.py     : 1분마다 Zabbix 문제·배포 기록을 보고 총괄 팀(team.py)에 장애·배포 확인을 맡겨요
# 셋 중 하나라도 죽으면(wait -n) 컨테이너를 끝내요 → docker 의 --restart 가 다시 띄워요.
# --allow-blocking: 하위 Agent 흐름의 파일 쓰기·모델 준비는 별도 스레드로 옮겼지만, 놓친 곳이 있어도
#   BlockingError 로 답이 끊기지 않게 하는 안전장치예요.
langgraph dev --host 0.0.0.0 --port 2024 --no-browser --no-reload --allow-blocking &
python -u listener.py &
python -u watcher.py &
wait -n
exit 1
