const SCALE = 1_000_000n;
const MINOR_UNIT = 10_000n;

function roundedDivision(numerator, denominator) {
  if (denominator === 0n) throw new RangeError('Cannot divide money by zero');
  const negative = (numerator < 0n) !== (denominator < 0n);
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  const quotient = (absoluteNumerator + absoluteDenominator / 2n) / absoluteDenominator;
  return negative ? -quotient : quotient;
}

export function toScaled(value) {
  const raw = String(value ?? 0).trim();
  const input = /e/i.test(raw) ? Number(raw).toFixed(7) : raw;
  const match = input.match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
  if (!match) throw new TypeError('Expected a finite decimal value');

  const [, sign, whole, fraction = ''] = match;
  const digits = fraction.padEnd(7, '0');
  const micros = BigInt(whole) * SCALE + BigInt(digits.slice(0, 6));
  const rounded = micros + (digits[6] >= '5' ? 1n : 0n);
  return sign === '-' ? -rounded : rounded;
}

export function multiplyScaled(left, right) {
  return roundedDivision(left * right, SCALE);
}

export function divideScaled(left, right) {
  return roundedDivision(left * SCALE, right);
}

export function percentOf(amount, percent) {
  return roundedDivision(amount * percent, SCALE * 100n);
}

export function toMinorUnits(value) {
  return roundedDivision(value, MINOR_UNIT) * MINOR_UNIT;
}

export function toMoneyNumber(value) {
  return Number(toMinorUnits(value)) / Number(SCALE);
}

export function sumScaled(values) {
  return values.reduce((total, value) => total + value, 0n);
}
