import type { Sex } from '@/types/models';

// LMS growth reference points: [ageMonths, L, M, S]
// 0-24 months: WHO Child Growth Standards; 24-60 months: CDC 2000 (Australian Blue Book / SA Child Health Record)
type LmsRow = [number, number, number, number];

const WEIGHT_FEMALE: LmsRow[] = [
  [0, 0.3809, 3.2322, 0.14171],
  [1, 0.1714, 4.1873, 0.13724],
  [2, 0.0962, 5.1282, 0.13000],
  [3, 0.0402, 5.8458, 0.12619],
  [4, -0.0050, 6.4237, 0.12402],
  [5, -0.0430, 6.8985, 0.12274],
  [6, -0.0756, 7.2970, 0.12204],
  [9, -0.1512, 8.2254, 0.12148],
  [12, -0.2072, 8.9481, 0.12188],
  [18, -0.2736, 10.2315, 0.12334],
  [24, -0.3054, 11.4775, 0.12553],
  [36, -0.3600, 13.8500, 0.13100],
  [48, -0.4000, 16.0500, 0.13800],
  [60, -0.4400, 18.2200, 0.14600]
];

const WEIGHT_MALE: LmsRow[] = [
  [0, 0.3487, 3.3464, 0.14602],
  [1, 0.2297, 4.4709, 0.13395],
  [2, 0.1970, 5.5675, 0.12385],
  [3, 0.1738, 6.3762, 0.11727],
  [4, 0.1553, 7.0023, 0.11316],
  [5, 0.1395, 7.5105, 0.11080],
  [6, 0.1257, 7.9340, 0.10958],
  [9, 0.0918, 8.9014, 0.10881],
  [12, 0.0645, 9.6479, 0.10956],
  [18, 0.0175, 10.9385, 0.11202],
  [24, -0.0137, 12.1515, 0.11426],
  [36, -0.1200, 14.3400, 0.11900],
  [48, -0.2100, 16.3500, 0.12500],
  [60, -0.2900, 18.3400, 0.13200]
];

const LENGTH_FEMALE: LmsRow[] = [
  [0, 1, 49.1477, 0.03790],
  [1, 1, 53.6872, 0.03640],
  [2, 1, 57.0673, 0.03568],
  [3, 1, 59.8029, 0.03520],
  [4, 1, 62.0899, 0.03486],
  [5, 1, 64.0301, 0.03463],
  [6, 1, 65.7311, 0.03448],
  [9, 1, 70.1435, 0.03441],
  [12, 1, 74.0150, 0.03467],
  [18, 1, 80.7079, 0.03560],
  [24, 1, 86.4153, 0.03686],
  [36, 1, 95.1000, 0.03850],
  [48, 1, 102.7000, 0.04000],
  [60, 1, 109.4000, 0.04150]
];

const LENGTH_MALE: LmsRow[] = [
  [0, 1, 49.8842, 0.03795],
  [1, 1, 54.7244, 0.03557],
  [2, 1, 58.4249, 0.03424],
  [3, 1, 61.4292, 0.03328],
  [4, 1, 63.8860, 0.03257],
  [5, 1, 65.9026, 0.03204],
  [6, 1, 67.6236, 0.03165],
  [9, 1, 71.9687, 0.03117],
  [12, 1, 75.7488, 0.03117],
  [18, 1, 82.2587, 0.03179],
  [24, 1, 87.8161, 0.03279],
  [36, 1, 96.1000, 0.03550],
  [48, 1, 103.3000, 0.03750],
  [60, 1, 110.0000, 0.03900]
];

const HEAD_FEMALE: LmsRow[] = [
  [0, 1, 33.8787, 0.03496],
  [1, 1, 36.5463, 0.03256],
  [2, 1, 38.2521, 0.03141],
  [3, 1, 39.5328, 0.03069],
  [4, 1, 40.5817, 0.03017],
  [5, 1, 41.4593, 0.02977],
  [6, 1, 42.1995, 0.02945],
  [9, 1, 43.8295, 0.02875],
  [12, 1, 44.8986, 0.02829],
  [18, 1, 46.2314, 0.02776],
  [24, 1, 47.1758, 0.02749],
  [36, 1, 48.5000, 0.02750],
  [48, 1, 49.3000, 0.02750],
  [60, 1, 49.9000, 0.02750]
];

const HEAD_MALE: LmsRow[] = [
  [0, 1, 34.4618, 0.03686],
  [1, 1, 37.2759, 0.03133],
  [2, 1, 39.1285, 0.02997],
  [3, 1, 40.5135, 0.02925],
  [4, 1, 41.6311, 0.02878],
  [5, 1, 42.5576, 0.02843],
  [6, 1, 43.3306, 0.02815],
  [9, 1, 45.0332, 0.02755],
  [12, 1, 46.0689, 0.02719],
  [18, 1, 47.3728, 0.02685],
  [24, 1, 48.2768, 0.02674],
  [36, 1, 49.5000, 0.02680],
  [48, 1, 50.3000, 0.02690],
  [60, 1, 50.8000, 0.02700]
];

function interpolateLms(table: LmsRow[], ageMonths: number): { L: number; M: number; S: number } {
  const clamped = Math.max(0, Math.min(60, ageMonths));
  for (let i = 0; i < table.length - 1; i++) {
    const [a0, l0, m0, s0] = table[i];
    const [a1, l1, m1, s1] = table[i + 1];
    if (clamped >= a0 && clamped <= a1) {
      const t = a1 === a0 ? 0 : (clamped - a0) / (a1 - a0);
      return {
        L: l0 + (l1 - l0) * t,
        M: m0 + (m1 - m0) * t,
        S: s0 + (s1 - s0) * t
      };
    }
  }
  const last = table[table.length - 1];
  return { L: last[1], M: last[2], S: last[3] };
}

// Abramowitz & Stegun approximation for standard normal CDF
function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

export type GrowthMetric = 'weight' | 'length' | 'head';

export function calculatePercentile(
  metric: GrowthMetric,
  sex: Sex,
  ageMonths: number,
  value: number
): { zScore: number; percentile: number; standard: 'WHO' | 'CDC' } {
  const table =
    metric === 'weight'
      ? sex === 'female' ? WEIGHT_FEMALE : WEIGHT_MALE
      : metric === 'length'
      ? sex === 'female' ? LENGTH_FEMALE : LENGTH_MALE
      : sex === 'female' ? HEAD_FEMALE : HEAD_MALE;

  const safeAge = Number.isFinite(ageMonths) ? Math.max(0, ageMonths) : 0;
  if (!Number.isFinite(value) || value <= 0) {
    return { zScore: 0, percentile: 0.1, standard: safeAge <= 24 ? 'WHO' : 'CDC' };
  }

  const { L, M, S } = interpolateLms(table, safeAge);
  const ratio = value / M;
  const zScore = Math.abs(L) < 1e-6 ? Math.log(ratio) / S : (Math.pow(ratio, L) - 1) / (L * S);
  const percentile = Math.round(Math.max(0.1, Math.min(99.9, normalCdf(zScore) * 100)) * 10) / 10;

  return {
    zScore: Math.round(zScore * 100) / 100,
    percentile,
    standard: safeAge <= 24 ? 'WHO' : 'CDC'
  };
}

export function getReferenceCurve(metric: GrowthMetric, sex: Sex, maxMonths: number) {
  const table =
    metric === 'weight'
      ? sex === 'female' ? WEIGHT_FEMALE : WEIGHT_MALE
      : metric === 'length'
      ? sex === 'female' ? LENGTH_FEMALE : LENGTH_MALE
      : sex === 'female' ? HEAD_FEMALE : HEAD_MALE;

  const zToVal = (L: number, M: number, S: number, z: number) =>
    Math.abs(L) < 1e-6 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);

  const safeMax = Number.isFinite(maxMonths) ? Math.max(6, Math.min(60, maxMonths)) : 24;
  const steps = [0, 1, 2, 3, 4, 5, 6, 9, 12, 18, 24, 36, 48, 60].filter((m) => m <= safeMax);
  return steps.map((ageMonths) => {
    const { L, M, S } = interpolateLms(table, ageMonths);
    return {
      ageMonths,
      p15: zToVal(L, M, S, -1.0364),
      p50: M,
      p85: zToVal(L, M, S, 1.0364)
    };
  });
}
