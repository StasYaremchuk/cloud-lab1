# Емулятор датчиків

Програма вдає з себе 3 датчики і надсилає їхні вимірювання на приймач.

| Датчик | Тип | Одиниця | Інтервал |
|---|---|---|---|
| temp-01 | temperature | C | 50 мс |
| hum-01 | humidity | % | 70 мс |
| light-01 | light | lux | 100 мс |

Кожне вимірювання йде окремим `POST` запитом:

```json
{
  "sensor_id": "temp-01",
  "sensor_type": "temperature",
  "value": 22.31,
  "unit": "C",
  "location": { "lat": 49.8397, "lon": 24.0297 },
  "measured_at": "2026-12-18T02:51:08.492Z"
}
```

Кожні 5 секунд емулятор пише в консоль, скільки повідомлень надіслано і скільки було помилок.

## Налаштування

Через змінні середовища:

- `INGEST_URL` - куди надсилати дані
- `API_KEY` - ключ доступу (заголовок `x-api-key`)
- `TEMP_INTERVAL_MS`, `HUM_INTERVAL_MS`, `LIGHT_INTERVAL_MS` - інтервал кожного датчика, від 20 до 100 мс
- `DURATION_SEC` - скільки секунд працювати (0 - до Ctrl+C)

## Запуск локально

```bash
# термінал 1 - локальний приймач
API_KEY=test node mock-receiver.js

# термінал 2 - емулятор
API_KEY=test DURATION_SEC=30 node emulator.js
```

## Запуск у Docker

```bash
docker build -t sensor-emulator .
docker run --rm -e INGEST_URL=https://<адреса-шлюзу>/ingest -e API_KEY=<ключ> -e DURATION_SEC=300 sensor-emulator
```