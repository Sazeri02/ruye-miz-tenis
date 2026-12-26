/** Department 20 assigns champion points halved at each earlier exit. */
export function finishPoints(championPoints: number, wins: number) {
  return Math.floor(championPoints / (8 >> wins))
}

export function rankFor(total: number) {
  return Math.max(1, 100 - Math.floor(total / 9))
}
