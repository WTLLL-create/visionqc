import { deflateSync } from 'node:zlib'

/**
 * 生成固定尺寸的 PNG，作为 E2E 的测试图片。
 * 不引第三方依赖：手写 PNG 头 + IDAT（filter=0），保证每次运行像素完全一致。
 */
export function makePng(
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number]
): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  let offset = 0
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0 // filter type: None
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y)
      raw[offset++] = r
      raw[offset++] = g
      raw[offset++] = b
    }
  }

  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length, 0)
    const typeBuf = Buffer.from(type, 'ascii')
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
    return Buffer.concat([length, typeBuf, data, crc])
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: truecolor
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** 测试底图：深色网格 + 四角标记，方便人眼核对框的位置 */
export function testImage(width = 800, height = 600): Buffer {
  return makePng(width, height, (x, y) => {
    const grid = x % 100 === 0 || y % 100 === 0
    if (grid) return [70, 80, 95]
    const corner = (x < 40 && y < 40) || (x > width - 41 && y < 40) ||
      (x < 40 && y > height - 41) || (x > width - 41 && y > height - 41)
    if (corner) return [235, 235, 235]
    return [32, 34, 38]
  })
}
