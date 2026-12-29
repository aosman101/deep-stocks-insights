/** True when an asset was scored from indicators alone, because its LightGBM model is not trained yet. */
export const withoutModel = (row) => row.model_used === 'indicators'

/** The scanner's text. Without a model there is no forecast, so the sentence claiming one is left out. */
export function insightText(row) {
  const text = row.insight ?? ''
  return withoutModel(row) ? text.replace(/The LightGBM model forecasts .*? in the next session\.\s*/, '') : text
}
