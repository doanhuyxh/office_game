export function BotActSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bot-act-skel" aria-hidden data-testid="office-bot-skeleton">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="bot-act-skel-row">
          <span className="dot" />
          <span className="bar" style={{ width: `${[72, 54, 86, 63][i % 4]}%` }} />
        </div>
      ))}
    </div>
  );
}
