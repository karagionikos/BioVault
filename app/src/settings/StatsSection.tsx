// Settings › Stats (S14, C21, D240): three plain figures with the counts behind them, worked out each
// time the section opens. No charts, goals, streaks or history.

import { useCallback, useEffect, useState } from "react";
import { commands, type Stats } from "../bindings.gen";
import { Empty } from "../components/feedback";
import { figures } from "./figures";
import { useSlow } from "../components/useSlow";

const none: Stats = { papers: 0, processed: 0, links: 0, suggested: 0, linked: 0 };

export function StatsSection() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      void commands.stats().then(
        (counts) => {
          setStats(counts);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );
  useEffect(load, [load]);
  const slow = useSlow(!stats && !failed);
  if (failed)
    return (
      <Empty
        compact
        error
        icon="error"
        title="Couldn't work out your stats"
        actions={
          <button type="button" className="button secondary small" onClick={load}>
            Retry
          </button>
        }
      >
        Your vault is fine.
      </Empty>
    );
  return (
    <>
      <dl className="stats" aria-busy={!stats || undefined}>
        {figures(stats ?? none).map(({ name, value, line }) => (
          <div key={name} className="stat">
            <dt>{name}</dt>
            {stats ? (
              <>
                <dd className={`stat-value${value === null ? " none" : ""}`}>
                  {value ?? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">No data yet</span>
                    </>
                  )}
                </dd>
                <dd className="stat-line">{line}</dd>
              </>
            ) : (
              <>
                <dd className="stat-value">{slow && <span className="still" />}</dd>
                <dd className="stat-line">{slow && <span className="still" />}</dd>
              </>
            )}
          </div>
        ))}
      </dl>
      <p className="settings-note">Worked out on this device, and never sent anywhere.</p>
    </>
  );
}
