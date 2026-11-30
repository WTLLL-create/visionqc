import type { Locator, Page } from '@playwright/test'

/** 画布视口变换：与原图坐标换算有关的三个量 */
export interface Viewport {
  scale: number
  tx: number
  ty: number
}

export const IMAGE_WIDTH = 800
export const IMAGE_HEIGHT = 600

/**
 * 复刻 AnnotateView.fitView 的算法：
 * scale = min(cw/800, ch/600) * 0.95，居中放置。
 * 只在"刚加载完、还没缩放/平移"时成立。
 */
export function fitViewport(canvas: { width: number; height: number }): Viewport {
  const scale = Math.min(canvas.width / IMAGE_WIDTH, canvas.height / IMAGE_HEIGHT) * 0.95
  return {
    scale,
    tx: (canvas.width - IMAGE_WIDTH * scale) / 2,
    ty: (canvas.height - IMAGE_HEIGHT * scale) / 2
  }
}

/** 原图像素坐标 → 屏幕坐标（相对画布左上角） */
export function sceneToScreen(x: number, y: number, vp: Viewport): { x: number; y: number } {
  return { x: vp.tx + x * vp.scale, y: vp.ty + y * vp.scale }
}

export interface NormRectReadout {
  x: number
  y: number
  w: number
  h: number
}

/** 解析右侧列表的 "x=0.125, y=0.167, w=0.150, h=0.150" */
export function parseRectSub(text: string): NormRectReadout {
  const grab = (key: string): number => {
    const match = text.match(new RegExp(`${key}=([0-9.]+)`))
    if (!match) throw new Error(`解析失败: ${text}`)
    return Number(match[1])
  }
  return { x: grab('x'), y: grab('y'), w: grab('w'), h: grab('h') }
}

/** 等画布就绪：组件在底图与标注都加载完后才把 data-ready 置为 yes */
export async function waitForCanvas(page: Page): Promise<void> {
  await page.locator('.canvas-wrap[data-ready="yes"]').waitFor({ state: 'visible' })
  // 再等两帧，让容器尺寸观测触发的 fitView 落到 viewportTransform 上
  await page.evaluate(
    () => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
  )
}

export async function canvasBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator('.canvas-wrap canvas.upper-canvas').boundingBox()
  if (!box) throw new Error('画布不可见')
  return box
}

/** 在画布的屏幕坐标上拖出一个框 */
export async function dragOnCanvas(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 12
): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await page.mouse.up()
}

export async function rectSubTexts(page: Page): Promise<string[]> {
  const items: Locator = page.locator('.rect-sub')
  return items.allInnerTexts()
}

export function expectClose(actual: number, expected: number, tolerance: number, label: string): void {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${label} 偏差过大: 实际 ${actual}，期望 ${expected}（容差 ${tolerance}）`)
  }
}
