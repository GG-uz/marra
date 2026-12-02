/**
 * Decorative "finish line" backdrop for the homepage hero.
 * Pure CSS (see `.marra-hero-*` in globals.css): faint track lanes, two light
 * trails that dissolve as they cross a crimson finish line, and a slow ambient
 * glow. Server-rendered, zero JS, transform/opacity animation only, hidden from
 * assistive tech, and fully static under `prefers-reduced-motion: reduce`.
 */
export function HeroBackdrop() {
  return (
    <div className="marra-hero-backdrop" aria-hidden="true">
      <div className="marra-hero-glow" />
      <div className="marra-hero-lanes" />
      <div className="marra-hero-finish" />
      <div className="marra-hero-track">
        <span className="marra-hero-trail marra-hero-trail--a" />
        <span className="marra-hero-trail marra-hero-trail--b" />
      </div>
    </div>
  );
}
