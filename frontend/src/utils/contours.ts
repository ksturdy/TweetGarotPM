import React from 'react';

// Work Contour types - define how work is distributed over time
export type ContourType = 'flat' | 'front' | 'back' | 'bell' | 'turtle' | 'double' | 'early' | 'late' | 'scurve' | 'rampup' | 'rampdown' | 'gradual';

export const contourOptions: { value: ContourType; label: string; icon: string }[] = [
  { value: 'flat',     label: 'Flat',     icon: '▬' },
  { value: 'front',    label: 'Front',    icon: '▼' },
  { value: 'back',     label: 'Back',     icon: '▲' },
  { value: 'bell',     label: 'Bell',     icon: '◆' },
  { value: 'turtle',   label: 'Turtle',   icon: '◈' },
  { value: 'double',   label: 'Double',   icon: '⋈' },
  { value: 'early',    label: 'Early Pk', icon: '◣' },
  { value: 'late',     label: 'Late Pk',  icon: '◢' },
  { value: 'scurve',   label: 'S-Curve',  icon: '∫' },
  { value: 'rampup',   label: 'Ramp Up',  icon: '⟋' },
  { value: 'rampdown', label: 'Ramp Dn',  icon: '⟍' },
  { value: 'gradual',  label: 'Gradual',  icon: '◠' },
];

// Generate contour multipliers for distributing work over N months.
// Uses Gaussian/floor-based formulas that are always positive — matching the
// ProjectFinancials labor distribution so both views produce the same numbers.
export const getContourMultipliers = (months: number, contour: ContourType): number[] => {
  const multipliers: number[] = [];

  for (let i = 0; i < months; i++) {
    const pos = months > 1 ? i / (months - 1) : 0.5; // 0 → 1
    let weight: number;

    switch (contour) {
      case 'front':
        weight = 2 - pos * 1.5;
        break;
      case 'back':
        weight = 0.5 + pos * 1.5;
        break;
      case 'bell':
        weight = Math.exp(-Math.pow((pos - 0.5) * 3, 2)) * 1.5 + 0.5;
        break;
      case 'turtle':
        weight = Math.exp(-Math.pow((pos - 0.5) * 2, 2)) * 0.8 + 0.6;
        break;
      case 'double': {
        const p1 = Math.exp(-Math.pow((pos - 0.25) * 5, 2));
        const p2 = Math.exp(-Math.pow((pos - 0.75) * 5, 2));
        weight = (p1 + p2) * 0.8 + 0.4;
        break;
      }
      case 'early':
        weight = Math.exp(-Math.pow((pos - 0.2) * 4, 2)) * 1.8 + 0.2;
        break;
      case 'late':
        weight = Math.exp(-Math.pow((pos - 0.8) * 4, 2)) * 1.8 + 0.2;
        break;
      case 'scurve':
        weight = Math.exp(-Math.pow((pos - 0.5) * 2.5, 2)) * 1.2 + 0.4;
        break;
      case 'rampup':
        weight = 0.1 + pos * 1.9;
        break;
      case 'rampdown':
        weight = 2.0 - pos * 1.9;
        break;
      case 'gradual':
        weight = Math.pow(Math.sin(pos * Math.PI), 2) * 1.5 + 0.2;
        break;
      case 'flat':
      default:
        weight = 1;
        break;
    }
    multipliers.push(weight);
  }

  const sum = multipliers.reduce((a, b) => a + b, 0);
  if (sum === 0) return multipliers.map(() => 1);
  return multipliers.map(w => (w / sum) * months);
};

// Get default contour based on % complete
export const getDefaultContour = (pctComplete: number): ContourType => {
  if (pctComplete < 15) {
    return 'scurve';
  } else if (pctComplete < 40) {
    return 'bell';
  } else if (pctComplete < 70) {
    return 'back';
  } else if (pctComplete < 90) {
    return 'rampdown';
  } else {
    return 'flat';
  }
};

// Mini SVG visualization — computed from actual multipliers so it matches the real distribution.
export const ContourVisual: React.FC<{ contour: ContourType }> = ({ contour }) => {
  const N = 22;
  const W = 34, H = 14, pad = 1.5;
  const mults = getContourMultipliers(N, contour);
  const maxM = Math.max(...mults, 0.001);

  const pts = mults.map((m, i) => ({
    x: (i / (N - 1)) * W,
    y: H - pad - (m / maxM) * (H - 2 * pad),
  }));

  // Smooth cubic bezier path using midpoint control points (catmull-rom style).
  let curvePath = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], c = pts[i];
    const mx = ((p.x + c.x) / 2).toFixed(1);
    curvePath += ` C ${mx},${p.y.toFixed(1)} ${mx},${c.y.toFixed(1)} ${c.x.toFixed(1)},${c.y.toFixed(1)}`;
  }

  const areaPath = `${curvePath} L${W},${H} L0,${H} Z`;

  return React.createElement('svg', {
    width: 36,
    height: 18,
    viewBox: `0 0 ${W} ${H}`,
    style: { verticalAlign: 'middle', flexShrink: 0, display: 'block' },
  },
    React.createElement('path', { d: areaPath, fill: '#bfdbfe', stroke: 'none' }),
    React.createElement('path', { d: curvePath, fill: 'none', stroke: '#2563eb', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
  );
};
