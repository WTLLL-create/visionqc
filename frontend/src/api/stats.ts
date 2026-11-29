import request from './request'
import type { CategoryCount, DailyCount, StatsOverview } from './types'

// 质量统计：控制台概览与统计看板的数据来源
export const getStatsOverview = (): Promise<StatsOverview> => request.get('/stats/overview')
export const getDefectDistribution = (): Promise<CategoryCount[]> => request.get('/stats/defect-distribution')
export const getDefectTrend = (days: number): Promise<DailyCount[]> =>
  request.get('/stats/defect-trend', { params: { days } })
