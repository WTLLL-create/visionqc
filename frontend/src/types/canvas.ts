/**
 * 标注坐标约定：三层坐标系必须分开，混用会让保存后的框位置漂移。
 *
 * 1. 原图像素坐标（PixelRect）
 *    原点在图片左上角，单位 px，x ∈ [0, imgWidth]，y ∈ [0, imgHeight]。
 *    等价于 Fabric 画布的 scene 坐标：矩形物体的 left/top 就是该坐标，
 *    画布缩放与平移只改 viewportTransform，不改变它。
 *
 * 2. 归一化坐标（NormRect）
 *    x/w 除以 imgWidth，y/h 除以 imgHeight，范围 [0, 1]。
 *    这是唯一入库的形态，后端 AnnotationBatchRequest 的校验是：
 *    0 ≤ x ≤ 0.999999、0 ≤ y ≤ 0.999999、0 < w ≤ 1、0 < h ≤ 1。
 *    好处是和展示尺寸、缩放比例、窗口大小无关，换设备回读位置一致。
 *
 * 3. 屏幕（CSS）坐标
 *    鼠标事件的 clientX/clientY，仅用于交互；经 viewportTransform 反变换得到 scene 坐标。
 *    Fabric 的 viewportTransform = [scaleX, 0, 0, scaleY, translateX, translateY]，
 *    反变换：sceneX = (clientX - canvasLeft - translateX) / scaleX。
 */

/** 原图像素坐标，单位 px */
export interface PixelRect {
  left: number
  top: number
  width: number
  height: number
}

/** 归一化坐标，取值 [0, 1] */
export interface NormRect {
  x: number
  y: number
  w: number
  h: number
}

/** 原图尺寸，单位 px */
export interface ImageSize {
  width: number
  height: number
}

/** 画布缩放上下限，与滚轮缩放保持一致 */
export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 5
/** 小于该边长的框视为误触，直接丢弃（单位 px，原图坐标） */
export const MIN_RECT_PX = 4
/** 归一化浮点比较容差：6 位小数，和后端 BigDecimal 存储精度对齐 */
export const NORM_EPS = 1e-6

/** 原图像素坐标 → 归一化坐标 */
export function toNormRect(rect: PixelRect, image: ImageSize): NormRect {
  return {
    x: round6(rect.left / image.width),
    y: round6(rect.top / image.height),
    w: round6(rect.width / image.width),
    h: round6(rect.height / image.height)
  }
}

/** 归一化坐标 → 原图像素坐标（回读时用） */
export function toPixelRect(rect: NormRect, image: ImageSize): PixelRect {
  return {
    left: rect.x * image.width,
    top: rect.y * image.height,
    width: rect.w * image.width,
    height: rect.h * image.height
  }
}

/** 把矩形夹回图片范围内，避免拖动/缩放越界 */
export function clampPixelRect(rect: PixelRect, image: ImageSize): PixelRect {
  const width = Math.min(rect.width, image.width)
  const height = Math.min(rect.height, image.height)
  return {
    left: Math.min(Math.max(rect.left, 0), image.width - width),
    top: Math.min(Math.max(rect.top, 0), image.height - height),
    width,
    height
  }
}

/** 入库前的合法性检查：范围 [0,1]，宽高为正，且右下角不出界 */
export function isValidNormRect(rect: NormRect): boolean {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.w > 0 &&
    rect.h > 0 &&
    rect.x + rect.w <= 1 + NORM_EPS &&
    rect.y + rect.h <= 1 + NORM_EPS
  )
}

/** 统一按 6 位小数取整，和数据库精度一致，避免 0.9999999 被后端判越界 */
export function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/** Fabric 矩形 + 业务字段（类别、备注、前端稳定 id） */
export interface AnnotationShape {
  categoryId: number | null
  note: string
  annoId: number
}
