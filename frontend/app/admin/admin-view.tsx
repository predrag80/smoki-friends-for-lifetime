"use client";

import {
  adminBreakdownKeys,
  adminLabels,
  adminRateKeys,
  adminValueLabel,
  dayInZone,
  defaultStatsRange,
  formatCount,
  formatDay,
  formatShare,
  formatUsd,
  rate,
  type AdminReport,
  type StatsRange
} from "@sffl/shared";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ApiError, apiFetch } from "../lib/api";
import { getApiBaseUrl } from "../lib/api-base-url";
import styles from "./admin.module.css";

const TIME_ZONE = "Europe/Belgrade";
const PRESETS = [7, 30, 90] as const;

function query(range: StatsRange) {
  return `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
}

/** Statistics for our team: key numbers, funnel, days, breakdowns, costs and the queue; Excel and PDF downloads. */
export function AdminView() {
  const today = dayInZone(new Date(), TIME_ZONE);
  const [range, setRange] = useState<StatsRange>(() => defaultStatsRange(today));
  const report = useQuery({
    queryKey: ["admin-report", range.from, range.to],
    queryFn: () => apiFetch<AdminReport>(`/admin/report?${query(range)}`),
    retry: false,
    // The report runs a dozen queries; it is loaded again only when the range changes.
    refetchOnWindowFocus: false
  });

  if (report.error instanceof ApiError && (report.error.status === 404 || report.error.status === 401)) {
    return (
      <main className={styles.page}>
        <p className={styles.muted}>Stranica ne postoji.</p>
      </main>
    );
  }

  const data = report.data;
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Statistika</h1>
          <p className={styles.kicker}>FRIEND FOR A LIFETIME · interno</p>
        </div>
        <img className={styles.logo} src="/email/smoki-logo.png" alt="Smoki" />
      </header>

      <section className={styles.controls} aria-label="Period">
        <label>
          Od
          <input type="date" value={range.from} max={range.to} onChange={(event) => event.target.value && setRange({ ...range, from: event.target.value })} />
        </label>
        <label>
          Do
          <input type="date" value={range.to} min={range.from} max={today} onChange={(event) => event.target.value && setRange({ ...range, to: event.target.value })} />
        </label>
        <div className={styles.presets}>
          {PRESETS.map((days) => (
            <button key={days} type="button" onClick={() => setRange(defaultStatsRange(today, days))}>
              {days} dana
            </button>
          ))}
        </div>
        <div className={styles.downloads}>
          <a href={`${getApiBaseUrl()}/admin/report.xlsx?${query(range)}`}>
            <FileSpreadsheet aria-hidden="true" /> Preuzmi Excel
          </a>
          <a href={`${getApiBaseUrl()}/admin/report.pdf?${query(range)}`}>
            <Download aria-hidden="true" /> Preuzmi PDF
          </a>
          <button type="button" onClick={() => window.print()}>
            <Printer aria-hidden="true" /> Štampaj
          </button>
        </div>
      </section>

      <p className={styles.period}>
        Period: {formatDay(range.from)} – {formatDay(range.to)} ({data?.timeZone ?? TIME_ZONE})
        {report.isFetching ? " · učitavam…" : null}
      </p>
      {report.error && !(report.error instanceof ApiError && report.error.status < 500) ? (
        <p className={styles.error} role="alert">
          Statistika trenutno nije dostupna.
        </p>
      ) : null}
      {report.error instanceof ApiError && report.error.status === 400 ? (
        <p className={styles.error} role="alert">
          {report.error.code === "RANGE_TOO_LONG" ? "Period može da bude najviše 366 dana." : "Proveri datume perioda."}
        </p>
      ) : null}

      {data ? <Report report={data} /> : null}
    </main>
  );
}

function Report({ report }: { report: AdminReport }) {
  const t = adminLabels.totals;
  const tiles = [
    { label: t.registered, value: formatCount(report.totals.registered) },
    { label: t.storiesCreated, value: formatCount(report.totals.storiesCreated) },
    { label: t.photosGenerated, value: formatCount(report.totals.photosGenerated) },
    { label: t.filmsRendered, value: formatCount(report.totals.filmsRendered) },
    { label: t.sharedPhotosGenerated, value: formatCount(report.totals.sharedPhotosGenerated) },
    { label: t.costMicroUsd, value: formatUsd(report.totals.costMicroUsd) },
    { label: adminLabels.rates.photoSuccess, value: formatShare(report.rates.photoSuccess) },
    { label: adminLabels.rates.qaFirstPass, value: formatShare(report.rates.qaFirstPass) },
    { label: "Po AI fotografiji", value: formatUsd(report.costs.perPhotoMicroUsd) }
  ];

  return (
    <>
      <section className={styles.tiles} aria-label="Ključni brojevi">
        {tiles.map((tile) => (
          <div key={tile.label} className={styles.tile}>
            <span>{tile.label}</span>
            <strong>{tile.value}</strong>
          </div>
        ))}
      </section>

      <section className={styles.section}>
        <h2>Funnel</h2>
        <Funnel report={report} />
        <p className={styles.note}>
          {adminLabels.notes.funnelShare} {adminLabels.notes.cohort}
        </p>
      </section>

      <section className={styles.section}>
        <h2>AI fotografije po danu</h2>
        <DailyChart report={report} />
        <DailyTable report={report} />
      </section>

      <div className={styles.columns}>
        <section className={styles.section}>
          <h2>Ukupno u periodu</h2>
          <table className={styles.table}>
            <tbody>
              {Object.entries(adminLabels.totals).map(([key, label]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{key === "costMicroUsd" ? formatUsd(report.totals.costMicroUsd) : formatCount(report.totals[key as keyof AdminReport["totals"]])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div>
          <section className={styles.section}>
            <h2>Stope i trajanje</h2>
            <table className={styles.table}>
              <tbody>
                {adminRateKeys.map((key) => (
                  <tr key={key}>
                    <th scope="row">{adminLabels.rates[key]}</th>
                    <td>{formatShare(report.rates[key])}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">{adminLabels.photoDuration}</th>
                  <td>{report.photoDurationMs === null ? "—" : (report.photoDurationMs / 1000).toLocaleString("sr-Latn-RS", { maximumFractionDigits: 1 })}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className={styles.section}>
            <h2>{adminLabels.costs.title}</h2>
            <table className={styles.table}>
              <tbody>
                {report.costs.byType.map((item) => (
                  <tr key={item.key}>
                    <th scope="row">{adminValueLabel(item.key)}</th>
                    <td>
                      {formatUsd(item.value)} <span className={styles.muted}>{formatShare(rate(item.value, report.costs.totalMicroUsd))}</span>
                    </td>
                  </tr>
                ))}
                <tr className={styles.total}>
                  <th scope="row">{adminLabels.costs.total}</th>
                  <td>{formatUsd(report.costs.totalMicroUsd)}</td>
                </tr>
                <tr>
                  <th scope="row">{adminLabels.costs.perPhoto}</th>
                  <td>{formatUsd(report.costs.perPhotoMicroUsd)}</td>
                </tr>
                <tr>
                  <th scope="row">{adminLabels.costs.activeUsers}</th>
                  <td>{formatCount(report.costs.activeUsers)}</td>
                </tr>
                <tr>
                  <th scope="row">{adminLabels.costs.perActiveUser}</th>
                  <td>{formatUsd(report.costs.perActiveUserMicroUsd)}</td>
                </tr>
              </tbody>
            </table>
            <p className={styles.note}>{adminLabels.notes.cost}</p>
          </section>

          <section className={styles.section}>
            <h2>{adminLabels.queue.title}</h2>
            <table className={styles.table}>
              <tbody>
                {(["queued", "inProgress", "oldestQueuedMinutes", "failedLast24h", "avgWaitSeconds"] as const).map((key) => (
                  <tr key={key}>
                    <th scope="row">{adminLabels.queue[key]}</th>
                    <td>{report.queue[key] === null ? "—" : formatCount(report.queue[key])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>

      <section className={styles.section}>
        <h2>Raspodela</h2>
        <div className={styles.breakdowns}>
          {adminBreakdownKeys.map((key) => {
            const counts = report.breakdowns[key];
            const whole = counts.reduce((total, item) => total + item.value, 0);
            return (
              <div key={key} className={styles.breakdown}>
                <h3>{adminLabels.breakdowns[key]}</h3>
                {counts.length === 0 ? (
                  <p className={styles.muted}>Nema podataka u periodu.</p>
                ) : (
                  <table className={styles.table}>
                    <tbody>
                      {counts.map((item) => (
                        <tr key={item.key}>
                          <th scope="row">{adminValueLabel(item.key)}</th>
                          <td>{formatCount(item.value)}</td>
                          <td className={styles.muted}>{formatShare(rate(item.value, whole))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className={styles.section}>
        <h2>Napomene</h2>
        <ul className={styles.notes}>
          {Object.values(adminLabels.notes).map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** One bar per step, relative to the registered users; the value and the share of the previous step at the tip. */
function Funnel({ report }: { report: AdminReport }) {
  const first = report.funnel[0]?.users ?? 0;
  return (
    <ol className={styles.funnel}>
      {report.funnel.map((step, index) => {
        const previous = index > 0 ? report.funnel[index - 1]!.users : step.users;
        const share = rate(step.users, first) ?? 0;
        return (
          <li key={step.step}>
            <span className={styles.funnelLabel}>{adminLabels.funnel[step.step]}</span>
            <span className={styles.track}>
              <span className={styles.bar} style={{ width: `${Math.max(share * 100, step.users > 0 ? 0.6 : 0)}%` }} />
            </span>
            <span className={styles.funnelValue}>
              {formatCount(step.users)}
              {index > 0 ? <span className={styles.muted}> · {formatShare(rate(step.users, previous))}</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Clean axis maximum just above the busiest day whose half (the middle tick) is a whole number too. */
function niceMax(value: number): number {
  if (value <= 2) return 2;
  const power = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 1.2, 1.4, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10].map((factor) => Math.round(factor * power));
  return steps.find((max) => max >= value && max % 2 === 0) ?? 10 * power;
}

/** Anchored at the column; slides left the further right the column is, so it never leaves the chart. */
function tooltipPosition(index: number, count: number) {
  const at = (index + 0.5) / count;
  return { left: `${at * 100}%`, transform: `translateX(-${Math.round(at * 100)}%)` };
}

/** AI photos per day as columns; hover or focus shows the day's numbers, the busiest day is labelled. */
function DailyChart({ report }: { report: AdminReport }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = report.daily.reduce((best, day, index) => (day.photos > (report.daily[best]?.photos ?? -1) ? index : best), 0);
  const max = niceMax(Math.max(...report.daily.map((day) => day.photos), 0));
  const shown = active ?? null;
  const day = shown === null ? null : report.daily[shown];
  return (
    <div className={styles.chart}>
      <div className={styles.axis} aria-hidden="true">
        <span>{formatCount(max)}</span>
        <span>{formatCount(max / 2)}</span>
        <span>0</span>
      </div>
      <div className={styles.plot} onMouseLeave={() => setActive(null)}>
        <div className={styles.grid} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div
          className={styles.columnsRow}
          // Long ranges drop the 2px gaps, which would otherwise be wider than a phone screen.
          style={{ gridTemplateColumns: `repeat(${report.daily.length}, minmax(0, 1fr))`, columnGap: report.daily.length > 90 ? 0 : undefined }}
        >
          {report.daily.map((item, index) => (
            <button
              key={item.day}
              type="button"
              className={styles.slot}
              aria-label={`${formatDay(item.day)}: ${formatCount(item.photos)} AI fotografija`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
            >
              <span className={styles.column} data-active={active === index || undefined} style={{ height: `${(item.photos / max) * 100}%` }}>
                {index === peak && item.photos > 0 && active === null ? <span className={styles.peak}>{formatCount(item.photos)}</span> : null}
              </span>
            </button>
          ))}
        </div>
        {day ? (
          <div className={styles.tooltip} style={tooltipPosition(shown!, report.daily.length)} role="status">
            <strong>{formatDay(day.day)}</strong>
            <span>AI fotografije: {formatCount(day.photos)}</span>
            <span>Neuspele: {formatCount(day.photosFailed)}</span>
            <span>Priče: {formatCount(day.stories)}</span>
            <span>AI trošak: {formatUsd(day.costMicroUsd)}</span>
          </div>
        ) : null}
      </div>
      <div className={styles.xLabels} aria-hidden="true">
        <span>{formatDay(report.range.from)}</span>
        <span>{formatDay(report.range.to)}</span>
      </div>
    </div>
  );
}

function DailyTable({ report }: { report: AdminReport }) {
  const d = adminLabels.daily;
  const details = useRef<HTMLDetailsElement>(null);
  // The printed page shows the table even when it is closed on screen.
  useEffect(() => {
    const open = () => details.current?.setAttribute("open", "");
    window.addEventListener("beforeprint", open);
    return () => window.removeEventListener("beforeprint", open);
  }, []);
  return (
    <details ref={details} className={styles.details}>
      <summary>Tabela po danima</summary>
      <table className={`${styles.table} ${styles.daily}`}>
        <thead>
          <tr>
            <th scope="col">{d.day}</th>
            <th scope="col">{d.registered}</th>
            <th scope="col">{d.stories}</th>
            <th scope="col">{d.photos}</th>
            <th scope="col">{d.photosFailed}</th>
            <th scope="col">{d.films}</th>
            <th scope="col">AI trošak</th>
          </tr>
        </thead>
        <tbody>
          {report.daily.map((day) => (
            <tr key={day.day}>
              <th scope="row">{formatDay(day.day)}</th>
              <td>{formatCount(day.registered)}</td>
              <td>{formatCount(day.stories)}</td>
              <td>{formatCount(day.photos)}</td>
              <td>{formatCount(day.photosFailed)}</td>
              <td>{formatCount(day.films)}</td>
              <td>{formatUsd(day.costMicroUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
