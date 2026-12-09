import type { PayoffPoint } from "@/lib/protection";

const W = 640;
const H = 228;
const PAD = { l: 56, r: 16, t: 16, b: 36 };

export function PayoffChart({
  points,
  spot,
  strike,
}: {
  points: PayoffPoint[];
  spot: number;
  strike: number;
}) {
  if (points.length < 2) return null;
  const prices = points.map((point) => point.price);
  const values = points.flatMap((point) => [point.unprotected, point.protected]);
  const xMin = Math.min(...prices);
  const xMax = Math.max(...prices);
  const yMin = Math.min(...values);
  const yMax = Math.max(...values);
  if (!(xMax > xMin) || !(yMax > yMin)) return null;

  const yPad = (yMax - yMin) * 0.1;
  const y0 = yMin - yPad;
  const y1 = yMax + yPad;
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const xOf = (price: number) => PAD.l + ((price - xMin) / (xMax - xMin)) * innerW;
  const yOf = (value: number) => PAD.t + ((y1 - value) / (y1 - y0)) * innerH;
  const path = (key: "unprotected" | "protected") =>
    points
      .map((point, index) => {
        const cmd = index === 0 ? "M" : "L";
        return `${cmd}${xOf(point.price).toFixed(2)} ${yOf(point[key]).toFixed(2)}`;
      })
      .join(" ");

  const yTicks = [yMin, yMin + (yMax - yMin) / 2, yMax];
  const strikeX = xOf(strike);
  const spotX = xOf(spot);
  const labelsClose = Math.abs(strikeX - spotX) < 64;
  const low = compactUsd(xMin);
  const high = compactUsd(xMax);
  const strikeLabel = compactUsd(strike);

  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label={`Bag value if price moves between ${low} and ${high}. With this put, value flattens once price falls through the strike at ${strikeLabel}. Without a put, value keeps falling with the price.`}
      >
        {yTicks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={yOf(tick)}
              y2={yOf(tick)}
              stroke="var(--line)"
            />
            <text
              x={PAD.l - 8}
              y={yOf(tick) + 4}
              textAnchor="end"
              fill="var(--muted)"
              fontSize="11"
            >
              {compactUsd(tick)}
            </text>
          </g>
        ))}
        <line
          x1={strikeX}
          x2={strikeX}
          y1={PAD.t}
          y2={PAD.t + innerH}
          stroke="var(--muted)"
          strokeDasharray="3 4"
          strokeOpacity="0.7"
        />
        <line
          x1={spotX}
          x2={spotX}
          y1={PAD.t}
          y2={PAD.t + innerH}
          stroke="var(--ink)"
          strokeOpacity="0.35"
        />
        <path d={path("unprotected")} fill="none" stroke="var(--loss)" strokeWidth="2" />
        <path d={path("protected")} fill="none" stroke="var(--protected)" strokeWidth="2.25" />
        <text
          x={labelsClose && strikeX > spotX ? strikeX + 4 : labelsClose ? strikeX - 4 : strikeX}
          y={H - 12}
          textAnchor={labelsClose ? (strikeX > spotX ? "start" : "end") : "middle"}
          fill="var(--muted)"
          fontSize="11"
        >
          Strike
        </text>
        <text
          x={labelsClose && spotX < strikeX ? spotX - 4 : labelsClose ? spotX + 4 : spotX}
          y={H - 12}
          textAnchor={labelsClose ? (spotX < strikeX ? "end" : "start") : "middle"}
          fill="var(--ink)"
          fontSize="11"
        >
          Today
        </text>
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-[var(--loss)]" />
          Without a put
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-0.5 w-4 bg-[var(--protected)]" />
          With this put
        </span>
      </figcaption>
    </figure>
  );
}

function compactUsd(value: number) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 10_000) return `${sign}$${Math.round(abs / 1000)}k`;
  if (abs >= 1000) {
    const thousands = abs / 1000;
    return `${sign}$${thousands.toFixed(thousands >= 10 ? 0 : 1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}
