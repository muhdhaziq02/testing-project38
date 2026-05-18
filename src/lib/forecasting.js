function average(numbers) {
  if (!numbers.length) {
    return 0;
  }
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

function linearTrend(points) {
  if (points.length < 2) {
    return 0;
  }
  return (points[points.length - 1] - points[0]) / (points.length - 1);
}

function seasonalAdjustment(index, history) {
  if (history.length < 4) {
    return 0;
  }
  const seasonalWindow = history.slice(-4);
  return seasonalWindow[index % seasonalWindow.length] - average(seasonalWindow);
}

function buildForecastPoints(history, horizon, modelName) {
  const base = average(history);
  const trend = linearTrend(history);

  return Array.from({ length: horizon }, (_, index) => {
    const step = index + 1;
    let value = base;

    if (modelName === 'ARIMA') {
      value = history[history.length - 1] + trend * step;
    }

    if (modelName === 'SARIMAX') {
      value = history[history.length - 1] + trend * step + seasonalAdjustment(index, history);
    }

    if (modelName === 'XGBoost') {
      value = base * 0.55 + history[history.length - 1] * 0.35 + trend * step * 1.2;
    }

    return {
      period: `T+${step}`,
      value: Number(Math.max(value, 0).toFixed(2)),
    };
  });
}

export function generateForecastPreview({ history, modelName, metricType, horizon }) {
  const cleanedHistory = history
    .map((point) => Number(point))
    .filter((point) => Number.isFinite(point) && point >= 0);

  const forecastPoints = buildForecastPoints(cleanedHistory, horizon, modelName);
  const predictedValue = forecastPoints[forecastPoints.length - 1]?.value || 0;
  const baseline = average(cleanedHistory) || 1;
  const confidenceScore = Math.max(0.55, Math.min(0.96, 0.7 + cleanedHistory.length * 0.01));

  return {
    predictedValue,
    confidenceScore: Number(confidenceScore.toFixed(2)),
    summary:
      metricType === 'price'
        ? `${modelName} estimates a future price around ${predictedValue.toFixed(2)} based on recent price movement.`
        : `${modelName} estimates stock need around ${predictedValue.toFixed(2)} units on the selected date based on order trend.`,
    forecastPoints,
    modelMetrics: {
      mae: Number((Math.abs(predictedValue - baseline) * 0.08).toFixed(2)),
      rmse: Number((Math.abs(predictedValue - baseline) * 0.12).toFixed(2)),
    },
  };
}
