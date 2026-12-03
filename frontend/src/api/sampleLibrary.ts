import request, { ensureCsrf } from './request'

export type Verdict = 'NORMAL' | 'DEFECT'
export interface SampleItem { id: number; category: string; categoryLabel: string; normal: boolean }
export interface SampleGroup { category: string; title: string; normal: number; anomaly: number; heroId: number }
export interface SampleGallery { total: number; normal: number; title: string; source: string; license: string; licenseUrl: string; groups: SampleGroup[]; items: SampleItem[] }
export interface BlindSample { id: number; code: string; categoryLabel: string }
export interface Decision { id: number; predicted: Verdict }
export interface Outcome extends Decision { expected: Verdict; correct: boolean }
export interface ScoreResult { total: number; answered: number; correct: number; accuracy: number; tp: number; tn: number; fp: number; fn: number; missedRate: number | null; falseAlarmRate: number | null; details: Outcome[] }

export const getSampleGallery = () => request.get<SampleGallery>('/sample-library')
export const getBlindSamples = () => request.get<{total: number; items: BlindSample[]}>('/sample-library/blind')
export const sampleFileUrl = (id: number) => '/api/v1/sample-library/' + id + '/file'
export async function scoreSamples(decisions: Decision[]): Promise<ScoreResult> {
  await ensureCsrf()
  return request.post<ScoreResult>('/sample-library/score', { decisions })
}
