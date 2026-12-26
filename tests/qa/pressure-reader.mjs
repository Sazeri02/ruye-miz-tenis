import assert from 'node:assert/strict'

// Pipe reads can split a double, a command or an event. Keep at most
// one incomplete packet and never buffer an entire match.
export async function consume(stream, visit) {
  let pending = Buffer.alloc(0)
  for await (const part of stream) {
    // A sliced Buffer can start on any byte boundary.
    const bytes = pending.length || part.byteOffset % 8 ? Buffer.concat([pending, part]) : part
    const data = new Float64Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 8))
    let i = 0
    while (data.length - i >= 45) {
      const count = data[i + 44]
      assert.ok(Number.isInteger(count) && count >= 0 && count <= 16, 'invalid event count')
      const width = 45 + 7 * count
      if (data.length - i < width) break
      for (let j = 0; j < width; ++j) {
        if (!Number.isFinite(data[i + j])) {
          assert.fail('nonfinite pilot field ' + j + ' at native tick ' + data[i + 8])
        }
      }
      visit(data, i, count)
      i += width
    }
    pending = bytes.subarray(i * 8)
  }
  assert.equal(pending.length, 0, 'truncated pilot packet')
}
