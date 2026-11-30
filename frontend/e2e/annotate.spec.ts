import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createState, installMockApi, annotationAt } from './support/mock-api'
import {
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  canvasBox,
  dragOnCanvas,
  fitViewport,
  parseRectSub,
  rectSubTexts,
  sceneToScreen,
  waitForCanvas
} from './support/canvas'

const INSPECTOR = { id: 2, username: 'inspector', displayName: '质检员', roles: ['INSPECTOR'] }
const REVIEWER = { id: 3, username: 'reviewer', displayName: '审核员', roles: ['REVIEWER'] }

async function seedUser(page: Page, user: unknown): Promise<void> {
  await page.addInitScript((value) => {
    sessionStorage.setItem('vqc-user', JSON.stringify(value))
  }, user)
}

/** 读取右侧列表第一条的归一化坐标 */
async function firstRect(page: Page) {
  const text = await page.locator('.rect-sub').first().innerText()
  return parseRectSub(text)
}

test.describe('标注工作台', () => {
  test('矩形框选 → 保存 → 刷新回读，坐标一致', async ({ page }, testInfo) => {
    const state = createState()
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    const box = await canvasBox(page)
    const vp = fitViewport(box)

    await page.getByRole('button', { name: '绘制矩形' }).click()
    const start = sceneToScreen(100, 120, vp)
    const end = sceneToScreen(300, 270, vp)
    await dragOnCanvas(
      page,
      { x: box.x + start.x, y: box.y + start.y },
      { x: box.x + end.x, y: box.y + end.y }
    )

    await expect(page.locator('.rect-sub')).toHaveCount(1)
    const readout = await firstRect(page)
    expect(Math.abs(readout.x - 100 / IMAGE_WIDTH)).toBeLessThan(0.005)
    expect(Math.abs(readout.y - 120 / IMAGE_HEIGHT)).toBeLessThan(0.005)
    expect(Math.abs(readout.w - 200 / IMAGE_WIDTH)).toBeLessThan(0.005)
    expect(Math.abs(readout.h - 150 / IMAGE_HEIGHT)).toBeLessThan(0.005)

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const payload = state.savedPayloads[0][0]
    expect(payload.imgWidth).toBe(IMAGE_WIDTH)
    expect(payload.imgHeight).toBe(IMAGE_HEIGHT)
    expect(payload.categoryId).toBe(1)
    // 发出去的坐标 = 列表展示的坐标（3 位小数）
    expect(payload.x.toFixed(3)).toBe(readout.x.toFixed(3))
    expect(payload.y.toFixed(3)).toBe(readout.y.toFixed(3))
    expect(payload.w.toFixed(3)).toBe(readout.w.toFixed(3))
    expect(payload.h.toFixed(3)).toBe(readout.h.toFixed(3))

    await page.screenshot({ path: testInfo.outputPath('annotate-saved.png'), fullPage: true })

    // 刷新：从"服务端"重新读回，位置不能漂
    await page.reload()
    await waitForCanvas(page)
    const reloaded = await firstRect(page)
    expect(reloaded).toEqual(readout)
  })

  test('保存失败：提示错误、标注不丢，重试后成功', async ({ page }) => {
    const state = createState()
    state.failNextSave = true
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    const box = await canvasBox(page)
    const vp = fitViewport(box)
    await page.getByRole('button', { name: '绘制矩形' }).click()
    await dragOnCanvas(
      page,
      { x: box.x + sceneToScreen(120, 120, vp).x, y: box.y + sceneToScreen(120, 120, vp).y },
      { x: box.x + sceneToScreen(320, 270, vp).x, y: box.y + sceneToScreen(320, 270, vp).y }
    )
    await expect(page.locator('.rect-sub')).toHaveCount(1)

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect(page.locator('.el-message--error')).toContainText('数据库连接中断')
    expect(state.savedPayloads.length).toBe(0)
    // 失败后画布上的框仍在，不需要重画
    await expect(page.locator('.rect-sub')).toHaveCount(1)

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    await expect(page.locator('.el-message--success')).toBeVisible()
  })

  test('缩放 + 平移只影响显示，不改写入库坐标', async ({ page }) => {
    const state = createState({ annotations: [annotationAt(0.25, 0.25, 0.2, 0.2)] })
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const baseline = state.savedPayloads[0][0]

    const zoomButtons = page.locator('.el-button-group button')
    await zoomButtons.nth(0).click()
    await zoomButtons.nth(0).click()
    const zoomText = await page.locator('.zoom').innerText()
    expect(Number(zoomText.replace('%', ''))).toBeGreaterThan(100)

    await page.getByRole('button', { name: '拖动图片' }).click()
    const box = await canvasBox(page)
    await dragOnCanvas(
      page,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      { x: box.x + box.width / 2 + 60, y: box.y + box.height / 2 + 40 }
    )
    await page.getByRole('button', { name: '退出拖动' }).click()

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(2)
    const after = state.savedPayloads[1][0]

    expect(after.x).toBeCloseTo(baseline.x, 6)
    expect(after.y).toBeCloseTo(baseline.y, 6)
    expect(after.w).toBeCloseTo(baseline.w, 6)
    expect(after.h).toBeCloseTo(baseline.h, 6)
  })

  test('缩放 + 平移后新画的框，落点仍是正确的原图坐标', async ({ page }) => {
    const state = createState()
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    const box = await canvasBox(page)
    const fit = fitViewport(box)

    // 点一次放大（1.2 倍），中心点缩放
    await page.locator('.el-button-group button').nth(0).click()
    const cx = box.width / 2
    const cy = box.height / 2
    const scale = fit.scale * 1.2
    let tx = cx - (cx - fit.tx) * 1.2
    let ty = cy - (cy - fit.ty) * 1.2

    // 再向右下平移 60 / 40 屏幕像素
    await page.getByRole('button', { name: '拖动图片' }).click()
    await dragOnCanvas(
      page,
      { x: box.x + cx, y: box.y + cy },
      { x: box.x + cx + 60, y: box.y + cy + 40 }
    )
    await page.getByRole('button', { name: '退出拖动' }).click()
    tx += 60
    ty += 40

    const vp = { scale, tx, ty }
    await page.getByRole('button', { name: '绘制矩形' }).click()
    const start = sceneToScreen(100, 100, vp)
    const end = sceneToScreen(220, 190, vp)
    await dragOnCanvas(
      page,
      { x: box.x + start.x, y: box.y + start.y },
      { x: box.x + end.x, y: box.y + end.y }
    )

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const payload = state.savedPayloads[0][0]
    expect(Math.abs(payload.x - 100 / IMAGE_WIDTH)).toBeLessThan(0.006)
    expect(Math.abs(payload.y - 100 / IMAGE_HEIGHT)).toBeLessThan(0.006)
    expect(Math.abs(payload.w - 120 / IMAGE_WIDTH)).toBeLessThan(0.006)
    expect(Math.abs(payload.h - 90 / IMAGE_HEIGHT)).toBeLessThan(0.006)
  })

  test('拖动已有标注框：位置更新，尺寸不变', async ({ page }) => {
    const state = createState({ annotations: [annotationAt(0.25, 0.25, 0.2, 0.2)] })
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    const box = await canvasBox(page)
    const vp = fitViewport(box)
    const center = sceneToScreen(200 + 80, 150 + 60, vp)

    await page.locator('.rect-item').first().click()
    await page.mouse.move(box.x + center.x, box.y + center.y)
    await page.mouse.down()
    await page.mouse.move(box.x + center.x + 40, box.y + center.y + 30, { steps: 10 })
    await page.mouse.up()

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const payload = state.savedPayloads[0][0]
    expect(Math.abs(payload.x - (0.25 + 40 / (IMAGE_WIDTH * vp.scale)))).toBeLessThan(0.006)
    expect(Math.abs(payload.y - (0.25 + 30 / (IMAGE_HEIGHT * vp.scale)))).toBeLessThan(0.006)
    expect(Math.abs(payload.w - 0.2)).toBeLessThan(0.002)
    expect(Math.abs(payload.h - 0.2)).toBeLessThan(0.002)
  })

  test('拖拽右下角缩放：宽高变化，左上角不动', async ({ page }) => {
    const state = createState({ annotations: [annotationAt(0.25, 0.25, 0.2, 0.2)] })
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    const box = await canvasBox(page)
    const vp = fitViewport(box)
    const corner = sceneToScreen(200 + 160, 150 + 120, vp)

    await page.locator('.rect-item').first().click()
    await page.mouse.move(box.x + corner.x, box.y + corner.y)
    await page.mouse.down()
    await page.mouse.move(box.x + corner.x + 60, box.y + corner.y + 45, { steps: 12 })
    await page.mouse.up()

    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const payload = state.savedPayloads[0][0]
    expect(Math.abs(payload.x - 0.25)).toBeLessThan(0.003)
    expect(Math.abs(payload.y - 0.25)).toBeLessThan(0.003)
    expect(Math.abs(payload.w - (0.2 + 60 / (IMAGE_WIDTH * vp.scale)))).toBeLessThan(0.008)
    expect(Math.abs(payload.h - (0.2 + 45 / (IMAGE_HEIGHT * vp.scale)))).toBeLessThan(0.008)
  })

  test('换窗口尺寸后回读：归一化坐标不变', async ({ page }) => {
    const state = createState()
    await installMockApi(page, state)
    await seedUser(page, INSPECTOR)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    let box = await canvasBox(page)
    let vp = fitViewport(box)
    await page.getByRole('button', { name: '绘制矩形' }).click()
    await dragOnCanvas(
      page,
      { x: box.x + sceneToScreen(80, 80, vp).x, y: box.y + sceneToScreen(80, 80, vp).y },
      { x: box.x + sceneToScreen(400, 320, vp).x, y: box.y + sceneToScreen(400, 320, vp).y }
    )
    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    const saved = state.savedPayloads[0][0]

    const widthBefore = box.width
    await page.setViewportSize({ width: 1680, height: 960 })
    await page.reload()
    await waitForCanvas(page)
    box = await canvasBox(page)
    expect(box.width).not.toBe(widthBefore)

    const readout = await firstRect(page)
    expect(readout.x).toBeCloseTo(saved.x, 2)
    expect(readout.y).toBeCloseTo(saved.y, 2)
    expect(readout.w).toBeCloseTo(saved.w, 2)
    expect(readout.h).toBeCloseTo(saved.h, 2)
  })
})

test.describe('审核预览', () => {
  test('预览层标注框位置与归一化坐标一致', async ({ page }, testInfo) => {
    const state = createState({
      task: {
        id: 1,
        imageId: 500,
        inspectorId: 2,
        reviewerId: 3,
        status: 'SUBMITTED',
        version: 2,
        remark: null,
        createdAt: '2026-11-01T09:00:00',
        updatedAt: '2026-11-01T10:00:00'
      },
      annotations: [annotationAt(0.2, 0.3, 0.25, 0.15)]
    })
    await installMockApi(page, state)
    await seedUser(page, REVIEWER)
    await page.goto('/review')
    await page.getByRole('button', { name: '查看 / 审核' }).click()

    await page.waitForFunction(() => {
      const img = document.querySelector('.image-box img') as HTMLImageElement | null
      return !!img && img.naturalWidth > 0
    })
    await expect(page.locator('.defect-box')).toHaveCount(1)

    // 抽屉是滑入动画，测量要等它停稳：用轮询等比例收敛
    const ratios = async () => {
      const imgBox = await page.locator('.image-box img').boundingBox()
      const defectBox = await page.locator('.defect-box').boundingBox()
      if (!imgBox || !defectBox) throw new Error('预览元素不可见')
      return {
        x: (defectBox.x - imgBox.x) / imgBox.width,
        y: (defectBox.y - imgBox.y) / imgBox.height,
        w: defectBox.width / imgBox.width,
        h: defectBox.height / imgBox.height
      }
    }

    await expect.poll(async () => {
      const r = await ratios()
      return Math.max(Math.abs(r.x - 0.2), Math.abs(r.y - 0.3), Math.abs(r.w - 0.25), Math.abs(r.h - 0.15))
    }, { timeout: 8000 }).toBeLessThan(0.01)

    await page.screenshot({ path: testInfo.outputPath('review-preview.png'), fullPage: true })
  })

  test('驳回后质检员回到标注页，原标注还在且能继续保存', async ({ page }) => {
    const state = createState({
      task: {
        id: 1,
        imageId: 500,
        inspectorId: 2,
        reviewerId: 3,
        status: 'SUBMITTED',
        version: 2,
        remark: null,
        createdAt: '2026-11-01T09:00:00',
        updatedAt: '2026-11-01T10:00:00'
      },
      annotations: [annotationAt(0.2, 0.3, 0.25, 0.15)]
    })
    await installMockApi(page, state)
    await seedUser(page, REVIEWER)
    await page.goto('/review')
    await page.getByRole('button', { name: '查看 / 审核' }).click()
    await expect(page.locator('.el-drawer')).toBeVisible()

    await page.getByRole('button', { name: '驳回', exact: true }).click()
    await page.getByPlaceholder('请填写驳回原因（必填）').fill('框贴边了，请重新标注')
    await page.getByRole('button', { name: '确认驳回' }).click()
    await expect.poll(() => state.task.status).toBe('REJECTED')

    // 换回质检员身份，重新进入标注页。
    // 注意 addInitScript 每次导航都会重放，这里补一条后注册的脚本覆盖前面的审核员身份。
    await page.addInitScript(() => {
      sessionStorage.setItem('vqc-user', JSON.stringify({
        id: 2, username: 'inspector', displayName: '质检员', roles: ['INSPECTOR']
      }))
    })
    await page.goto('/annotate/1')
    await waitForCanvas(page)

    await expect(page.locator('.status .el-tag').first()).toContainText('REJECTED（可编辑）')
    await expect(page.locator('.rect-sub')).toHaveCount(1)

    // 补一个框再保存：确认驳回后的修改能正常落库
    const box = await canvasBox(page)
    const vp = fitViewport(box)
    await page.getByRole('button', { name: '绘制矩形' }).click()
    await dragOnCanvas(
      page,
      { x: box.x + sceneToScreen(400, 400, vp).x, y: box.y + sceneToScreen(400, 400, vp).y },
      { x: box.x + sceneToScreen(600, 520, vp).x, y: box.y + sceneToScreen(600, 520, vp).y }
    )
    await page.getByRole('button', { name: '保存标注' }).click()
    await expect.poll(() => state.savedPayloads.length).toBe(1)
    expect(state.savedPayloads[0]).toHaveLength(2)
  })
})
