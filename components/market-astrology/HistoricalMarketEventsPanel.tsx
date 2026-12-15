"use client";

import HistoricalEventAlignmentPanel from "./HistoricalEventAlignmentPanel";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

type MarketPoint = {
  date: string;
  close: number;
};

type ForwardReturns = {
  "1_session"?: number | null;
  "5_session"?: number | null;
  "10_session"?: number | null;
  "20_session"?: number | null;
  "60_session"?: number | null;
};

type MarketEvent = {
  event_id: string;
  event_key?: string;
  recovery_progress?: {
    phase: "RECOVERED" | "RECOVERING" | "AT_OBSERVED_LOW";
    as_of: string;
    close: number;
    price_basis: "RECOVERY_COMPLETION_CLOSE" | "LATEST_COMPLETED_CLOSE";
    drawdown_from_peak_percent: number;
    gain_from_trough_percent: number;
    decline_retraced_percent: number | null;
    points_to_peak: number;
    sessions_since_trough: number;
    interpretation: string;
  };
  index_code: string;
  index_name: string;
  event_type:
    | "MARKET_CRASH"
    | "MAJOR_CORRECTION"
    | "SMALL_CORRECTION";
  event_label: string;
  status: "ONGOING" | "RECOVERED";
  peak: MarketPoint;
  threshold_crossed:
    | MarketPoint
    | null;
  trough: MarketPoint;
  recovery: MarketPoint | null;
  maximum_drawdown_percent: number;
  decline_magnitude_percent: number;
  peak_to_trough_sessions: number;
  recovery_sessions: number | null;
  total_event_sessions: number;
  forward_returns_from_trough:
    ForwardReturns;
};

type HistoricalEventsResponse = {
  status: string;
  generated_at?: string;
  data_through?: string | null;
  latest_completed_close?: MarketPoint | null;
  refresh_status?: Record<string, {state: string; last_success_at?: string | null; expected_through?: string | null; message?: string}>;
  index_code: string;
  instrument_key: string;
  index_name: string;
  start_date: string;
  end_date: string;
  trading_days: number;
  minimum_drawdown_percent: number;
  classification: {
    small_correction: string;
    major_correction: string;
    market_crash: string;
  };
  total_events: number;
  event_counts: {
    MARKET_CRASH: number;
    MAJOR_CORRECTION: number;
    SMALL_CORRECTION: number;
  };
  events: MarketEvent[];
  detail?: string;
};

type EventFilter =
  | "ALL"
  | "MARKET_CRASH"
  | "MAJOR_CORRECTION"
  | "SMALL_CORRECTION";

const FILTERS: {
  value: EventFilter;
  label: string;
}[] = [
  {
    value: "ALL",
    label: "All Events",
  },
  {
    value: "MARKET_CRASH",
    label: "Market Crashes",
  },
  {
    value: "MAJOR_CORRECTION",
    label: "Major Corrections",
  },
  {
    value: "SMALL_CORRECTION",
    label: "Small Corrections",
  },
];

const RETURN_PERIODS: {
  key: keyof ForwardReturns;
  label: string;
}[] = [
  {
    key: "1_session",
    label: "1 Day",
  },
  {
    key: "5_session",
    label: "5 Days",
  },
  {
    key: "10_session",
    label: "10 Days",
  },
  {
    key: "20_session",
    label: "20 Days",
  },
  {
    key: "60_session",
    label: "60 Days",
  },
];

function formatDate(
  value: string | null | undefined
) {
  if (!value) {
    return "Not available";
  }

  const parsedDate = new Date(
    `${value}T00:00:00`
  );

  return new Intl.DateTimeFormat(
    "en-IN",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }
  ).format(parsedDate);
}

function formatNumber(
  value: number | null | undefined,
  maximumFractionDigits = 2
) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "—";
  }

  return new Intl.NumberFormat(
    "en-IN",
    {
      maximumFractionDigits,
    }
  ).format(value);
}

function formatPercent(
  value: number | null | undefined,
  showPositiveSign = false
) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "—";
  }

  const sign =
    showPositiveSign && value > 0
      ? "+"
      : "";

  return `${sign}${value.toFixed(2)}%`;
}

function phaseLabel(event: MarketEvent) {
  if (event.status === "RECOVERED") return "Recovered";
  if (event.recovery_progress?.phase === "RECOVERING") return "Recovering";
  if (event.recovery_progress?.phase === "AT_OBSERVED_LOW") return "At observed low";
  return "Below previous peak";
}

function getEventColours(
  eventType: MarketEvent["event_type"]
) {
  if (eventType === "MARKET_CRASH") {
    return {
      badge:
        "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-300",
      accent: "text-red-800 dark:text-red-300",
      border: "border-red-500/30",
    };
  }

  if (
    eventType === "MAJOR_CORRECTION"
  ) {
    return {
      badge:
        "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
      accent: "text-amber-800 dark:text-amber-300",
      border: "border-amber-500/30",
    };
  }

  return {
    badge:
      "border-orange-500/40 bg-orange-500/10 text-orange-800 dark:text-orange-300",
    accent: "text-orange-800 dark:text-orange-300",
    border: "border-orange-500/30",
  };
}

export default function HistoricalMarketEventsPanel() {
  const [
    data,
    setData,
  ] = useState<
    HistoricalEventsResponse | null
  >(null);

  const [
    selectedEventId,
    setSelectedEventId,
  ] = useState<string | null>(null);

  const [
    activeFilter,
    setActiveFilter,
  ] = useState<EventFilter>("ALL");

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState<string | null>(null);

  const loadEvents = useCallback(
    async () => {
      setLoading(true);
      setError(null);

      try {
        const searchParams =
          new URLSearchParams({
            index_code: "NIFTY_50",
            start_date: "2000-01-01",
          });

        const response = await fetch(
          `/api/astro/historical-market-events?${searchParams.toString()}`,
          {
            cache: "no-store",
          }
        );

        const payload =
          (await response.json()) as
            HistoricalEventsResponse;

        if (
          !response.ok ||
          payload.status !== "success"
        ) {
          throw new Error(
            payload.detail ??
              "Unable to load historical market events."
          );
        }

        setData(payload);

        setSelectedEventId(
          (currentSelection) =>
            (payload.events.some(event => (event.event_key ?? event.event_id) === currentSelection) ? currentSelection : null) ??
            (payload.events[0]?.event_key ?? payload.events[0]?.event_id) ??
            null
        );
      } catch (caughtError) {
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "Unable to load historical market events."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadEvents();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadEvents();
    }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [loadEvents]);

  const filteredEvents =
    useMemo(() => {
      if (!data) {
        return [];
      }

      if (activeFilter === "ALL") {
        return data.events;
      }

      return data.events.filter(
        (event) =>
          event.event_type ===
          activeFilter
      );
    }, [activeFilter, data]);

  useEffect(() => {
    if (
      filteredEvents.length === 0
    ) {
      return;
    }

    const selectionIsVisible =
      filteredEvents.some(
        (event) =>
          (event.event_key ?? event.event_id) ===
          selectedEventId
      );

    if (!selectionIsVisible) {
      setSelectedEventId(
        filteredEvents[0].event_key ?? filteredEvents[0].event_id
      );
    }
  }, [
    filteredEvents,
    selectedEventId,
  ]);

  const selectedEvent =
    useMemo(() => {
      if (!data) {
        return null;
      }

      return (
        data.events.find(
          (event) =>
            (event.event_key ?? event.event_id) ===
            selectedEventId
        ) ?? null
      );
    }, [data, selectedEventId]);

  if (loading && !data) {
    return (
      <section className="rounded-3xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-800 dark:text-emerald-400">
          Historical market evidence
        </p>

        <h2 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
          Loading Market Events
        </h2>

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
          Analysing documented Nifty 50
          drawdowns…
        </p>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="rounded-3xl border border-red-500/30 bg-red-500/5 p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-red-800 dark:text-red-300">
          Historical market evidence
        </p>

        <h2 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">
          Data Temporarily Unavailable
        </h2>

        <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
          {error}
        </p>

        <button
          type="button"
          onClick={() => {
            void loadEvents();
          }}
          className="mt-5 rounded-xl border border-red-400/40 px-4 py-2 text-sm font-semibold text-red-800 dark:text-red-200 transition hover:bg-red-500/10"
        >
          Try again
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-300 dark:border-slate-800 bg-white text-slate-900 dark:bg-slate-950/50 dark:text-slate-100">
      <div className="border-b border-slate-300 dark:border-slate-800 p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-800 dark:text-emerald-400">
          Historical market evidence
        </p>

        <div className="mt-4 text-sm text-slate-600 dark:text-slate-400" role="status">
          <p>Evaluated through <span className="font-semibold">{data.data_through ? formatDate(data.data_through) : "Unavailable"}</span> · Completed daily closes</p>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer">Update details</summary>
            <p className="mt-2">Last successful refresh: {data.refresh_status?.["market:NIFTY_50"]?.last_success_at ? new Date(data.refresh_status["market:NIFTY_50"].last_success_at!).toLocaleString("en-IN", {timeZone: "Asia/Kolkata"}) + " IST" : "Not recorded"}</p>
            <p>Latest attempt: {data.refresh_status?.["market:NIFTY_50"]?.state ?? "Status unavailable"}</p>
            <p>{data.refresh_status?.["market:NIFTY_50"]?.message ?? data.refresh_status?.configuration?.message ?? "Refresh status has not been recorded."}</p>
            <p>Historical session coverage may be incomplete. An ongoing event’s lowest close can change as new data arrives.</p>
          </details>
        </div>
        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              Nifty 50 Correction &
              Crash History
            </h2>

            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 dark:text-slate-400">
              Explore objectively detected
              market declines before
              examining the planetary
              configuration present at each
              peak, trough and recovery.
              These records describe history;
              they do not predict future
              market movements.
            </p>
          </div>

          <div className="text-sm text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-white">
              {formatNumber(
                data.trading_days,
                0
              )}
            </span>{" "}
            trading sessions analysed
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard
            label="Total Events"
            value={data.total_events}
            colour="text-slate-900 dark:text-white"
          />

          <SummaryCard
            label="Market Crashes"
            value={
              data.event_counts
                .MARKET_CRASH
            }
            colour="text-red-800 dark:text-red-300"
          />

          <SummaryCard
            label="Major Corrections"
            value={
              data.event_counts
                .MAJOR_CORRECTION
            }
            colour="text-amber-800 dark:text-amber-300"
          />

          <SummaryCard
            label="Small Corrections"
            value={
              data.event_counts
                .SMALL_CORRECTION
            }
            colour="text-orange-800 dark:text-orange-300"
          />
        </div>
      </div>

      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((filter) => {
            const isActive =
              activeFilter ===
              filter.value;

            return (
              <button
                key={filter.value}
                type="button"
                aria-pressed={isActive}
                onClick={() =>
                  setActiveFilter(
                    filter.value
                  )
                }
                className={[
                  "rounded-full border px-4 py-2 text-sm font-semibold transition",
                  isActive
                    ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-800 dark:text-emerald-300"
                    : "border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-500 hover:text-slate-900 dark:text-white",
                ].join(" ")}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div className="mt-7 grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <div className="max-h-[720px] space-y-3 overflow-y-auto pr-1">
            {filteredEvents.map(
              (event) => {
                const colours =
                  getEventColours(
                    event.event_type
                  );

                const isSelected =
                  (event.event_key ?? event.event_id) ===
                  selectedEventId;

                return (
                  <button
                    key={event.event_key ?? event.event_id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedEventId(
                        event.event_key ?? event.event_id
                      )
                    }
                    className={[
                      "w-full rounded-2xl border p-4 text-left transition",
                      isSelected
                        ? `${colours.border} bg-slate-100 dark:bg-slate-900`
                        : "border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950/40 hover:border-slate-600",
                    ].join(" ")}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p
                          className={[
                            "text-lg font-bold",
                            colours.accent,
                          ].join(" ")}
                        >
                          {formatPercent(
                            -event
                              .decline_magnitude_percent
                          )}
                        </p>

                        <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                          {
                            event.event_label
                          }
                        </p>
                      </div>

                      <span
                        className={[
                          "rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider",
                          event.status ===
                          "ONGOING"
                            ? "border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-300"
                            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
                        ].join(" ")}
                      >
                        {phaseLabel(event)}
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-5 text-slate-600 dark:text-slate-400">
                      Peak{" "}
                      {formatDate(
                        event.peak.date
                      )}
                      <br />
                      Lowest close{" "}
                      {formatDate(
                        event.trough.date
                      )}
                    </p>
                  </button>
                );
              }
            )}
          </div>

          {selectedEvent && (
            <EventDetails
              event={selectedEvent}
              evaluatedThrough={data.data_through ?? null}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function SummaryCard({
  label,
  value,
  colour,
}: {
  label: string;
  value: number;
  colour: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
        {label}
      </p>

      <p
        className={[
          "mt-2 text-2xl font-bold",
          colour,
        ].join(" ")}
      >
        {value}
      </p>
    </div>
  );
}

function EventDetails({
  event,
  evaluatedThrough,
}: {
  event: MarketEvent;
  evaluatedThrough: string | null;
}) {
  const colours =
    getEventColours(
      event.event_type
    );

  return (
    <article className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/30 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={[
                "rounded-full border px-3 py-1 text-xs font-semibold",
                colours.badge,
              ].join(" ")}
            >
              {event.event_label}
            </span>

            <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              {phaseLabel(event)}
            </span>
          </div>

          <h3 className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">
            {event.status === "RECOVERED" ? "Previous peak regained" : phaseLabel(event) === "Recovering" ? "Recovering toward the previous peak" : phaseLabel(event) === "At observed low" ? "At the lowest close observed so far" : "Below the previous peak"}
          </h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {event.event_label} from {formatDate(event.peak.date)}. Lowest close: {formatDate(event.trough.date)} · Evaluated through: {evaluatedThrough ? formatDate(evaluatedThrough) : "Unavailable"}
          </p>
          {event.recovery && <p className="mt-1 text-sm text-emerald-800 dark:text-emerald-400">Peak closing level regained on {formatDate(event.recovery.date)}</p>}

        </div>

        <div className="sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Maximum decline
          </p>

          <p
            className={[
              "mt-1 text-3xl font-bold",
              colours.accent,
            ].join(" ")}
          >
            {formatPercent(
              -event
                .decline_magnitude_percent
            )}
          </p>
        </div>
      </div>

      {event.recovery_progress ? (
        <section className="mt-6 rounded-2xl border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900" aria-label="Recovery progress">
          <p className="font-semibold">{event.status === "RECOVERED" ? "At recovery completion" : "Latest completed daily close"}: {formatNumber(event.recovery_progress.close)} on {formatDate(event.recovery_progress.as_of)}</p>
          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div><dt className="text-sm">{event.status === "RECOVERED" ? "Distance below peak at recovery" : "Currently below original peak"}</dt><dd className="font-bold">{formatPercent(event.recovery_progress.drawdown_from_peak_percent)}</dd></div>
            <div><dt className="text-sm">Rise from observed low</dt><dd className="font-bold">{formatPercent(event.recovery_progress.gain_from_trough_percent, true)}</dd></div>
            <div><dt className="text-sm">Original decline retraced</dt><dd className="font-bold">{formatPercent(event.recovery_progress.decline_retraced_percent)}</dd></div>
            <div><dt className="text-sm">Points to regain original peak</dt><dd className="font-bold">{formatNumber(event.recovery_progress.points_to_peak)}</dd></div>
          </dl>
          {event.recovery_progress.decline_retraced_percent !== null && <progress aria-label="Percentage of original decline retraced" className="mt-4 h-3 w-full accent-emerald-700" value={event.recovery_progress.decline_retraced_percent} max={100} />}
          <p className="mt-3 text-xs">{event.status === "RECOVERED" ? "These values are frozen at the first qualifying recovery close, not today's index level." : "Recovering describes a close above the observed low but below the original peak. It does not confirm an uninterrupted upward trend."}</p>
        </section>
      ) : <p className="mt-4 text-sm" role="status">Recovery metrics unavailable. Update the backend to show progress.</p>}

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <StageCard
          stage="Peak"
          point={event.peak}
          description="The closing high from which the measured decline began."
        />

        <StageCard
          stage="Lowest close"
          point={event.trough}
          description={event.status === "ONGOING" ? "Lowest closing value observed so far in this ongoing event." : "Lowest closing value during the event, before recovery."}
        />

        <StageCard
          stage="Full recovery"
          point={event.recovery}
          description={
            event.recovery
              ? "The market regained its previous peak closing level."
              : "The previous peak has not yet been regained in the available data."
          }
        />
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Metric
          label="Peak to Trough"
          value={`${event.peak_to_trough_sessions} sessions`}
        />

        <Metric
          label={event.status === "RECOVERED" ? "Low to full recovery" : "Sessions since observed low"}
          value={
            event.recovery_sessions !==
            null
              ? `${event.recovery_sessions} sessions`
              : event.recovery_progress ? `${event.recovery_progress.sessions_since_trough} sessions` : "Awaiting full recovery"
          }
        />

        <Metric
          label={event.status === "ONGOING" ? "Sessions elapsed so far" : "Peak to recovery"}
          value={`${event.total_event_sessions} sessions`}
        />
      </div>

      <div className="mt-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800 dark:text-emerald-400">
            Market behaviour
          </p>

          <h4 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
            Returns From the Trough
          </h4>

          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
            These returns start at a retrospectively identified low. They are historical outcomes, not a signal available at the time, and have not yet been compared with a market baseline.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {RETURN_PERIODS.map(
            (period) => {
              const value =
                event
                  .forward_returns_from_trough[
                  period.key
                ];

              const valueColour =
                value === null ||
                value === undefined
                  ? "text-slate-600 dark:text-slate-400"
                  : value >= 0
                    ? "text-emerald-800 dark:text-emerald-300"
                    : "text-red-800 dark:text-red-300";

              return (
                <div
                  key={period.key}
                  className="rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-3"
                >
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {period.label}
                  </p>

                  <p
                    className={[
                      "mt-2 font-bold",
                      valueColour,
                    ].join(" ")}
                  >
                    {formatPercent(
                      value,
                      true
                    )}
                  </p>
                </div>
              );
            }
          )}
        </div>
      </div>

      <HistoricalEventAlignmentPanel
  peakDate={event.peak.date}
  troughDate={event.trough.date}
  recoveryDate={
    event.recovery?.date ?? null
  }
/>
    </article>
  );
}

function StageCard({
  stage,
  point,
  description,
}: {
  stage: string;
  point: MarketPoint | null;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
        {stage}
      </p>

      <p className="mt-2 font-bold text-slate-900 dark:text-white">
        {point
          ? formatDate(point.date)
          : "Not available"}
      </p>

      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
        {point
          ? formatNumber(
              point.close,
              2
            )
          : "—"}
      </p>

      <p className="mt-3 text-xs leading-5 text-slate-600 dark:text-slate-400">
        {description}
      </p>
    </div>
  );
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-slate-300 dark:border-slate-800 px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-400">
        {label}
      </p>

      <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
        {value}
      </p>
    </div>
  );
}