export function getRiskLevelDisplay({ displayRiskLevel, riskLevel }) {
  const displayLevel = displayRiskLevel?.trim().toUpperCase();

  return {
    level: displayLevel || riskLevel,
    needsReview: Boolean(displayLevel) && riskLevel?.trim().toUpperCase() === 'UNDETERMINED',
  };
}
