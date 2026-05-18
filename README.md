# Forecasting Service

This service provides production-grade forecasting endpoints for:

- `ARIMA`
- `SARIMAX`
- `XGBoost`

## Setup

```bash
cd services/forecasting
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8001
```

## Frontend connection

Create a `.env` file in the React project root:

```bash
REACT_APP_FORECAST_API_URL=http://localhost:8001
```

Then restart the React app.

## Endpoint

`POST /forecast`

Example payload:

```json
{
  "model_name": "ARIMA",
  "metric_type": "demand",
  "product_id": "product-123",
  "product_name": "Rice Bag 5kg",
  "horizon": 6,
  "history": [
    { "timestamp": "2026-01-01", "value": 25 },
    { "timestamp": "2026-02-01", "value": 28 },
    { "timestamp": "2026-03-01", "value": 30 }
  ]
}
```
