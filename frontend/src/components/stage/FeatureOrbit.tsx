/**
 * A world's features (2026-12-21 AAA pass): a turning glass platform with the
 * world's hologram on it, and the features as large, readable glass tiles
 * beneath (no tiny orbiting chips, no numbered list). Each tile rises in with
 * a short stagger when the world is on screen; everything is CSS, so there is
 * no per-frame JavaScript. The tiles are a real list for screen readers.
 */
export function FeatureOrbit({ items, glyphs, active, label, children }: {
  items: string[];
  glyphs: string[];
  active: boolean;
  rtl?: boolean;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={`fo ${active ? 'is-active' : ''}`}>
      <div className="fo-stage">
        <div className="fo-platform" aria-hidden="true">
          <span className="fo-disc" />
          <span className="fo-ring" />
          <span className="fo-ring fo-ring-2" />
          <span className="fo-beam" />
        </div>
        <div className="fo-hero">{children}</div>
      </div>
      <ul className="fo-chips" aria-label={label}>
        {items.map((s, i) => (
          <li key={s} className="fo-chip" style={{ ['--i' as string]: i }}>
            <span className="fo-chip-ic" aria-hidden="true">{glyphs[i] ?? '✦'}</span>
            <span className="fo-chip-tx">{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default FeatureOrbit;
