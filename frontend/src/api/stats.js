import request from './request'

// 质量统计：控制台概览与统计看板的数据来源
export const getStatsOverview = () => request.get('/stats/overview')
export const getDefectDistribution = () => request.get('/stats/defect-distribution')
export const getDefectTrend = (days) => request.get('/stats/defect-trend', { params: { days } })
