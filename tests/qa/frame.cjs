const assert = require('node:assert/strict');

// Work in CSS pixels. Ignore the outer HUD area so a moving clock alone
// cannot make a blank or frozen central playfield look healthy.
function region({ width, height, data }, visit) {
  assert.ok(width >= 100 && height >= 100 && data.length === 4 * width * height, 'invalid RGBA frame');
  const left = Math.floor(width * .15), top = Math.floor(height * .15);
  for (let y = top; y < height - top; ++y) {
    for (let x = left; x < width - left; ++x) {
      visit(4 * (y * width + x), Math.floor(y * 4 / height) * 4 + Math.floor(x * 4 / width));
    }
  }
}

function contrast(frame) {
  const hist = new Uint32Array(256);
  let count = 0;
  region(frame, i => {
    const d = frame.data;
    hist[(54 * d[i] + 183 * d[i+1] + 19 * d[i+2]) >> 8]++;
    count++;
  });
  function percentile(p) {
    let n = 0;
    return hist.findIndex(k => (n += k) >= p * count);
  }
  return percentile(.95) - percentile(.05);
}

function motion(previous, frame) {
  assert.equal(previous.width, frame.width, 'unexpected width change');
  assert.equal(previous.height, frame.height, 'unexpected height change');
  let count = 0, changed = 0;
  const tiles = new Set();
  region(frame, (i, tile) => {
    count++;
    for (let c = i; c < i + 3; ++c) {
      if (Math.abs(previous.data[c] - frame.data[c]) >= 12) {
        changed++;
        tiles.add(tile);
        break;
      }
    }
  });
  return { fraction: changed / count, tiles: tiles.size };
}

function checkFrames(frames) {
  assert.ok(frames.length >= 3, 'need at least three playfield samples');
  const range = frames.map(contrast);
  assert.ok(Math.min(...range) >= 15, 'blank or low contrast playfield: ' + range);
  const deltas = frames.slice(1).map((f, i) => motion(frames[i], f));
  assert.ok(deltas.filter(d => d.fraction >= .0002 && d.tiles >= 2).length >= 2,
    'frozen playfield or localized HUD-only changes: ' + JSON.stringify(deltas));
  return { range, deltas };
}

module.exports = { contrast, motion, checkFrames };
