#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Не найдена Python 3. Установите Python 3 и повторите запуск."
  read -r -p "Нажмите Enter для выхода..."
  exit 1
fi

# Reuse an existing Hotel One server only when it serves this project's page.
DEFAULT_PORT=8765
DEFAULT_URL="http://127.0.0.1:${DEFAULT_PORT}"
if curl -fsS --max-time 1 "$DEFAULT_URL/" 2>/dev/null | grep -q "Hotel One"; then
  open "$DEFAULT_URL"
  echo "Hotel One уже запущен: $DEFAULT_URL"
  echo "Если сайт не нужен, можно закрыть это окно Terminal."
  exit 0
fi

# Choose an available ephemeral port to avoid conflicts with other local servers.
PORT="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
URL="http://127.0.0.1:${PORT}"
LOG_FILE="${TMPDIR:-/tmp}/hotel-one-http-${PORT}.log"
python3 -m http.server "$PORT" --bind 127.0.0.1 >"$LOG_FILE" 2>&1 &
SERVER_PID=$!
cleanup() { kill "$SERVER_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

READY=0
for _ in {1..40}; do
  if curl -fsS --max-time 1 "$URL/" 2>/dev/null | grep -q "Hotel One"; then
    READY=1
    break
  fi
  sleep 0.2
done
if [[ "$READY" -ne 1 ]]; then
  echo "Не удалось запустить локальный сервер. Журнал: $LOG_FILE"
  exit 1
fi

open "$URL"
echo "Hotel One запущен: $URL"
echo "Не закрывайте это окно Terminal во время работы с сайтом."
echo "Для остановки сервера нажмите Ctrl+C."
wait "$SERVER_PID"
