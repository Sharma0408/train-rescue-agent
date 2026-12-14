import type { RouteOption } from "../types";
import { city, fmtDateTime, rupees } from "../format";

const RISK: Record<RouteOption["connectionRisk"], { label: string; tone: string }> = {
  NONE: { label: "No change needed", tone: "good" },
  LOW: { label: "Safe change", tone: "good" },
  MEDIUM: { label: "Tight change", tone: "warn" },
  HIGH: { label: "Risky change", tone: "bad" },
};

type Props = {
  option: RouteOption;
  deadline: string;
  budget: number;
  disabled: boolean;
  onChoose: (option: RouteOption) => void;
};

export default function OptionCard({ option, deadline, budget, disabled, onChoose }: Props) {
  const risk = RISK[option.connectionRisk];
  const first = option.legs[0];
  const last = option.legs[option.legs.length - 1];

  return (
    <article className={`option ${option.rank === 1 ? "top" : ""}`}>
      <header>
        <span className="rank">#{option.rank}</span>
        <h3>{option.title}</h3>
      </header>

      <div className="route">
        <div>
          <strong>{first ? city(first.from) : ""}</strong>
          <span>{fmtDateTime(option.departure)}</span>
        </div>
        <span className="arrow" aria-hidden="true">→</span>
        <div>
          <strong>{last ? city(last.to) : ""}</strong>
          <span>{fmtDateTime(option.arrival)}</span>
        </div>
        <div className="fare">{rupees(option.totalFare)}</div>
      </div>

      <ul className="legs">
        {option.legs.map((leg, i) => (
          <li key={i}>
            Train {leg.trainId} · {city(leg.from)} → {city(leg.to)} · {leg.travelClass}
          </li>
        ))}
      </ul>

      <div className="badges">
        <span className={`badge ${risk.tone}`}>{risk.label}</span>
        <span className="badge neutral">Seats: {option.seatStatus}</span>
        {deadline && (
          <span className={`badge ${option.meetsDeadline ? "good" : "bad"}`}>
            {option.meetsDeadline ? "Arrives in time" : "Arrives too late"}
          </span>
        )}
        {budget > 0 && (
          <span className={`badge ${option.withinBudget ? "good" : "bad"}`}>
            {option.withinBudget ? "Within budget" : "Over budget"}
          </span>
        )}
      </div>

      <p className="reason">{option.reason}</p>

      <button className="secondary" disabled={disabled} onClick={() => onChoose(option)}>
        Choose this option
      </button>
    </article>
  );
}
