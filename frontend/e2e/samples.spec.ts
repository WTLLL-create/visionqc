import { test, expect } from '@playwright/test'
import { testImage } from './support/png'

test('one sample workspace contains the gallery and blind grading', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('vqc-user', JSON.stringify({
      id: 2, username: 'inspector', displayName: '质检员', roles: ['INSPECTOR']
    }))
  })
  await page.route(/\/api\/v1\/sample-library(?:\/.*)?$/, async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/file')) return route.fulfill({ contentType: 'image/png', body: testImage() })
    if (path.endsWith('/blind')) return route.fulfill({ json: { total: 1, items: [{ id: 1, code: 'BLIND-001', categoryLabel: '蜡烛表面' }] } })
    if (path.endsWith('/score')) {
      expect(route.request().postDataJSON()).toEqual({ decisions: [{ id: 1, predicted: 'NORMAL' }] })
      return route.fulfill({ json: { answered: 1, total: 1, correct: 1, accuracy: 1, tp: 0, tn: 1, fp: 0, fn: 0, missedRate: null, falseAlarmRate: 0,
        details: [{ id: 1, predicted: 'NORMAL', expected: 'NORMAL', correct: true }] } })
    }
    return route.fulfill({ json: { total: 1, normal: 1, groups: [{ category: 'candle', title: '蜡烛表面' }], items: [{ id: 1, category: 'candle', categoryLabel: '蜡烛表面', normal: true }], source: 'https://registry.opendata.aws/visa/', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' } })
  })
  await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: {} }))
  await page.goto('/samples')
  await expect(page.getByRole('heading', { name: '公开样本库' })).toBeVisible()
  await expect(page.getByRole('button', { name: '查看样本 1' })).toBeVisible()
  await page.getByRole('link', { name: '正确率盲测' }).click()
  await expect(page).toHaveURL(/\/samples\?tab=blind$/)
  await expect(page.getByText('BLIND-001')).toBeVisible()
  await expect(page.getByText('参考：')).toHaveCount(0)
  await page.getByRole('button', { name: '正常', exact: true }).click()
  await page.getByRole('button', { name: '提交 1 张并计分' }).click()
  await expect(page.getByRole('heading', { name: '本次判定结果' })).toBeVisible()
  await expect(page.getByText('100.0%', { exact: true })).toHaveCount(2)
})
