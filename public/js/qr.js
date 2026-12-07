// Render a short ticket token as a standard Version 4-L QR code on a canvas.
// The rest of the app treats this encoder as a black box and calls renderQrCode.
const SIZE = 33;
const DATA_CODEWORDS = 80;
const ECC_CODEWORDS = 20;

// Multiply two QR field values using the standard GF(256) polynomial.
function multiplyField(left, right) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    if (((right >>> bit) & 1) !== 0) product ^= left;
  }
  return product;
}

// Build the error-correction bytes that let scanners recover small QR damage.
function makeErrorCorrection(data) {
  let generator = [1];
  let root = 1;
  for (let index = 0; index < ECC_CODEWORDS; index += 1) {
    const next = new Array(generator.length + 1).fill(0);
    for (let position = 0; position < generator.length; position += 1) {
      next[position] ^= generator[position];
      next[position + 1] ^= multiplyField(generator[position], root);
    }
    generator = next;
    root = multiplyField(root, 2);
  }

  const remainder = new Array(ECC_CODEWORDS).fill(0);
  for (const value of data) {
    const factor = value ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let index = 0; index < ECC_CODEWORDS; index += 1) {
      remainder[index] ^= multiplyField(generator[index + 1], factor);
    }
  }
  return remainder;
}

// Turn the input text into the fixed-size byte-mode stream for Version 4-L.
function makeCodewords(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 78) throw new RangeError("Ticket QR text is too long.");
  const bits = [];
  const appendBits = (value, count) => {
    for (let index = count - 1; index >= 0; index -= 1) bits.push((value >>> index) & 1);
  };

  appendBits(0b0100, 4);
  appendBits(bytes.length, 8);
  for (const value of bytes) appendBits(value, 8);
  for (let index = 0; index < Math.min(4, DATA_CODEWORDS * 8 - bits.length); index += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let index = 0; index < bits.length; index += 8) {
    data.push(bits.slice(index, index + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0; data.length < DATA_CODEWORDS; pad += 1) data.push(pad % 2 === 0 ? 0xec : 0x11);
  return data.concat(makeErrorCorrection(data));
}

// Place one fixed QR function pattern and mark its modules as unavailable to data.
function makeFunctionPatterns() {
  const modules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const reserved = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const setFunction = (row, column, dark) => {
    if (row < 0 || row >= SIZE || column < 0 || column >= SIZE) return;
    modules[row][column] = dark;
    reserved[row][column] = true;
  };

  // Draw three finder squares with their one-module white separators.
  for (const [top, left] of [[0, 0], [0, SIZE - 7], [SIZE - 7, 0]]) {
    for (let rowOffset = -1; rowOffset <= 7; rowOffset += 1) {
      for (let columnOffset = -1; columnOffset <= 7; columnOffset += 1) {
        const distance = Math.max(Math.abs(rowOffset - 3), Math.abs(columnOffset - 3));
        setFunction(top + rowOffset, left + columnOffset, distance === 3 || distance <= 1);
      }
    }
  }

  // Add the timing lines and Version 4 alignment square.
  for (let index = 8; index < SIZE - 8; index += 1) {
    setFunction(6, index, index % 2 === 0);
    setFunction(index, 6, index % 2 === 0);
  }
  for (let row = -2; row <= 2; row += 1) {
    for (let column = -2; column <= 2; column += 1) {
      const distance = Math.max(Math.abs(row), Math.abs(column));
      setFunction(26 + row, 26 + column, distance !== 1);
    }
  }

  // Reserve format bits; the real values are written after choosing a mask.
  for (let index = 0; index < 6; index += 1) setFunction(index, 8, false);
  setFunction(7, 8, false);
  setFunction(8, 8, false);
  setFunction(8, 7, false);
  for (let index = 9; index < 15; index += 1) setFunction(8, 14 - index, false);
  for (let index = 0; index < 8; index += 1) setFunction(8, SIZE - 1 - index, false);
  for (let index = 8; index < 15; index += 1) setFunction(SIZE - 15 + index, 8, false);
  setFunction(SIZE - 8, 8, true);
  return { modules, reserved };
}

// Calculate the format bits for error level L and the selected mask number.
function formatBits(mask) {
  const data = (1 << 3) | mask;
  let remainder = data << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if (((remainder >>> bit) & 1) !== 0) remainder ^= 0x537 << (bit - 10);
  }
  return ((data << 10) | remainder) ^ 0x5412;
}

// Draw the two protected copies of the format information for a candidate mask.
function drawFormatBits(modules, mask) {
  const value = formatBits(mask);
  const set = (row, column, bit) => { modules[row][column] = ((value >>> bit) & 1) !== 0; };
  for (let index = 0; index < 6; index += 1) set(index, 8, index);
  set(7, 8, 6);
  set(8, 8, 7);
  set(8, 7, 8);
  for (let index = 9; index < 15; index += 1) set(8, 14 - index, index);
  for (let index = 0; index < 8; index += 1) set(8, SIZE - 1 - index, index);
  for (let index = 8; index < 15; index += 1) set(SIZE - 15 + index, 8, index);
  modules[SIZE - 8][8] = true;
}

// Decide whether one QR mask toggles the module at this row and column.
function maskApplies(mask, row, column) {
  const product = row * column;
  switch (mask) {
    case 0: return (row + column) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return column % 3 === 0;
    case 3: return (row + column) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(column / 3)) % 2 === 0;
    case 5: return (product % 2) + (product % 3) === 0;
    case 6: return ((product % 2) + (product % 3)) % 2 === 0;
    default: return ((row + column) % 2 + (product % 3)) % 2 === 0;
  }
}

// Add the encoded data bits in the QR standard's alternating vertical stripes.
function placeData(modules, reserved, codewords) {
  const bits = [];
  for (const value of codewords) {
    for (let bit = 7; bit >= 0; bit -= 1) bits.push((value >>> bit) & 1);
  }
  let position = 0;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let offset = 0; offset < SIZE; offset += 1) {
      const upward = ((right + 1) & 2) === 0;
      const row = upward ? SIZE - 1 - offset : offset;
      for (let side = 0; side < 2; side += 1) {
        const column = right - side;
        if (reserved[row][column]) continue;
        modules[row][column] = position < bits.length && bits[position] === 1;
        position += 1;
      }
    }
  }
}

// Measure visual patterns and select the QR mask with the lowest penalty.
function scoreMask(modules) {
  let penalty = 0;
  const lines = [...modules, ...modules[0].map((_, column) => modules.map((row) => row[column]))];
  for (const line of lines) {
    let runColor = line[0];
    let runLength = 1;
    for (let index = 1; index < line.length; index += 1) {
      if (line[index] === runColor) runLength += 1;
      else {
        if (runLength >= 5) penalty += 3 + runLength - 5;
        runColor = line[index];
        runLength = 1;
      }
    }
    if (runLength >= 5) penalty += 3 + runLength - 5;
    const text = line.map((dark) => dark ? "1" : "0").join("");
    for (let index = 0; index <= text.length - 11; index += 1) {
      const pattern = text.slice(index, index + 11);
      if (pattern === "10111010000" || pattern === "00001011101") penalty += 40;
    }
  }
  for (let row = 0; row < SIZE - 1; row += 1) {
    for (let column = 0; column < SIZE - 1; column += 1) {
      const color = modules[row][column];
      if (modules[row][column + 1] === color && modules[row + 1][column] === color
        && modules[row + 1][column + 1] === color) penalty += 3;
    }
  }
  const darkCount = modules.flat().filter(Boolean).length;
  penalty += Math.floor(Math.abs((darkCount * 100) / (SIZE * SIZE) - 50) / 5) * 10;
  return penalty;
}

// Encode and draw one ticket token; callers do not need the QR internals.
export function renderQrCode(canvas, text) {
  if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("A canvas is required for a ticket QR code.");
  const codewords = makeCodewords(text);
  const patterns = makeFunctionPatterns();
  placeData(patterns.modules, patterns.reserved, codewords);

  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = patterns.modules.map((row) => row.slice());
    for (let row = 0; row < SIZE; row += 1) {
      for (let column = 0; column < SIZE; column += 1) {
        if (!patterns.reserved[row][column] && maskApplies(mask, row, column)) {
          candidate[row][column] = !candidate[row][column];
        }
      }
    }
    drawFormatBits(candidate, mask);
    const score = scoreMask(candidate);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  const quietZone = 4;
  const modulePixels = 6;
  const fullSize = (SIZE + quietZone * 2) * modulePixels;
  canvas.width = fullSize;
  canvas.height = fullSize;
  canvas.setAttribute("aria-label", "Signed ticket QR code");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas drawing is unavailable.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, fullSize, fullSize);
  context.fillStyle = "#111111";
  for (let row = 0; row < SIZE; row += 1) {
    for (let column = 0; column < SIZE; column += 1) {
      if (best[row][column]) {
        context.fillRect(
          (column + quietZone) * modulePixels,
          (row + quietZone) * modulePixels,
          modulePixels,
          modulePixels,
        );
      }
    }
  }
}
