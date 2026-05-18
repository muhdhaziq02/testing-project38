import { generateForecastPreview } from './forecasting';

const FORECAST_API_URL = process.env.REACT_APP_FORECAST_API_URL;

function normalizeHistory(history) {
  return history.map((point, index) => ({
    timestamp: point.timestamp || `T${index + 1}`,
    value: Number(point.value),
  }));
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error('Forecast request timed out.')), timeoutMs);
    }),
  ]);
}

function median(values) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function boundPriceForecast(payload, normalizedHistory, forecast) {
  if (payload.metricType !== 'price' || !normalizedHistory.length) {
    return forecast;
  }

  const values = normalizedHistory
    .map((point) => Number(point.value))
    .filter((value) => Number.isFinite(value) && value >= 0);

  if (values.length < 2) {
    return forecast;
  }

  const lastValue = values[values.length - 1];
  const changes = values.slice(1).map((value, index) => Math.abs(value - values[index]));
  const typicalChange = median(changes);
  const maxChange = Math.max(lastValue * 0.08, typicalChange * 1.25, 0.5);
  const lowerBound = Math.max(0, lastValue - maxChange);
  const upperBound = lastValue + maxChange;
  const rawPrediction = Number(forecast.predictedValue || 0);
  const boundedPrediction = Number(Math.min(Math.max(rawPrediction, lowerBound), upperBound).toFixed(2));

  return {
    ...forecast,
    predictedValue: boundedPrediction,
    summary:
      rawPrediction === boundedPrediction
        ? forecast.summary
        : `${payload.modelName} forecast for ${payload.productName} was bounded to RM ${boundedPrediction.toFixed(2)} based on recent price movement.`,
    forecastPoints: (forecast.forecastPoints || []).map((point, index) => ({
      ...point,
      value: index === 0 ? boundedPrediction : point.value,
    })),
    modelMetrics: {
      ...(forecast.modelMetrics || {}),
      price_bounded: rawPrediction !== boundedPrediction,
      raw_predicted_value: rawPrediction,
    },
  };
}

export async function checkForecastServiceHealth() {
  if (!FORECAST_API_URL) {
    return false;
  }

  try {
    const response = await withTimeout(fetch(`${FORECAST_API_URL.replace(/\/$/, '')}/health`), 5000);
    return response.ok;
  } catch (error) {
    return false;
  }
}

export async function requestForecast(payload) {
  const normalizedHistory = normalizeHistory(payload.history);

  if (!FORECAST_API_URL) {
    const preview = generateForecastPreview({
      history: normalizedHistory.map((point) => point.value),
      modelName: payload.modelName,
      metricType: payload.metricType,
      horizon: 1,
    });

    return boundPriceForecast(payload, normalizedHistory, {
      ...preview,
      forecastPoints: [
        {
          period: payload.targetDate || preview.forecastPoints?.[0]?.period || 'Forecast',
          value: Number(preview.predictedValue || 0),
        },
      ],
      engine: 'frontend-preview',
      backendConnected: false,
    });
  }

  let response;
  try {
    response = await withTimeout(
      fetch(`${FORECAST_API_URL.replace(/\/$/, '')}/forecast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model_name: payload.modelName,
          metric_type: payload.metricType,
          product_id: payload.productId,
          product_name: payload.productName,
          horizon: 1,
          target_date: payload.targetDate,
          history: normalizedHistory,
        }),
      }),
      15000,
    );
  } catch (error) {
    throw new Error(
      'Could not reach the forecasting service. Please make sure the Python backend is running on REACT_APP_FORECAST_API_URL and try again.',
    );
  }

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Forecast service failed.');
  }

  const data = await response.json();
  return boundPriceForecast(payload, normalizedHistory, {
    predictedValue: Number(data.predicted_value || 0),
    confidenceScore: Number(data.confidence_score || 0),
    summary: data.summary || 'Forecast generated successfully.',
    forecastPoints: (data.forecast_points || []).map((point, index) => ({
      period: point.period || point.timestamp || `T+${index + 1}`,
      value: Number(point.value || 0),
    })),
    modelMetrics: data.model_metrics || {},
    engine: data.engine || 'python-service',
    backendConnected: true,
  });
}
