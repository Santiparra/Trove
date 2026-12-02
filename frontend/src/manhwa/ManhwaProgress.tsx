export default function ManhwaProgress({
  chapter,
  total,
  notes,
}: {
  chapter: number;
  total?: number | null;
  notes?: string;
}) {
  if (!total || total < 1) return null;
  const seasons = (notes ?? "").split("\n").flatMap((line) => {
    const match =
      /^\s*(?:season\s*|s)(\d+)\s*:\s*.*?(\d+)\s*(?:[-–~]|to)\s*(\d+)/i.exec(
        line,
      );
    if (!match) return [];
    const [, season, start, end] = match;
    return +start < +end && +end <= total
      ? [{ season, start: +start, end: +end }]
      : [];
  });
  return (
    <section
      className="manhwa-progress"
      aria-label="Progreso respecto al original"
    >
      <strong>
        Progreso · {chapter} / {total} capítulos
      </strong>
      <div className="manhwa-progress-track">
        <progress
          aria-label="Capítulos leídos del original"
          value={Math.min(chapter, total)}
          max={total}
        />
        {seasons
          .filter(({ end }) => end < total)
          .map(({ season, end }, i) => (
            <span
              key={i}
              style={{ left: `${(end / total) * 100}%` }}
              title={`Fin de temporada ${season}: capítulo ${end}`}
            />
          ))}
      </div>
      {!!seasons.length && (
        <ul>
          {seasons.map(({ season, start, end }, i) => (
            <li key={i}>
              T{season} · {start}–{end}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
