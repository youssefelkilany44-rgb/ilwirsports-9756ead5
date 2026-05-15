/**
 * Tiny inline SVG sparkline. Values normalized 0..1 (rates) or auto-scaled
 * when `auto` is true. Renders a smooth polyline + soft area fill.
 */
export function Sparkline({
  values,
  width = 64,
  height = 20,
  stroke = "currentColor",
  strokeWidth = 1.4,
  fill = "currentColor",
  fillOpacity = 0.15,
  auto = false,
  ariaLabel,
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fillOpacity?: number;
  auto?: boolean;
  ariaLabel?: string;
}) {
  if (!values || values.length === 0) {
    return (
      <svg width={width} height={height} aria-hidden role="presentation">
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke={stroke}
          strokeOpacity={0.25}
          strokeWidth={1}
          strokeDasharray="2 3"
        />
      </svg>
    );
  }
  const n = values.length;
  const max = auto ? Math.max(0.0001, ...values) : 1;
  const min = auto ? Math.min(0, ...values) : 0;
  const range = max - min || 1;
  const stepX = n > 1 ? width / (n - 1) : 0;
  const pad = strokeWidth;
  const points = values.map((v, i) => {
    const x = i * stepX;
    const y = height - pad - ((v - min) / range) * (height - pad * 2);
    return [x, y] as const;
  });
  const linePath = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  const areaPath =
    `M0,${height} ` +
    points.map(([x, y]) => `L${x.toFixed(2)},${y.toFixed(2)}`).join(" ") +
    ` L${width},${height} Z`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={ariaLabel ? "img" : "presentation"}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <path d={areaPath} fill={fill} fillOpacity={fillOpacity} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
