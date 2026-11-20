/**
 * 2D Flat-Vector Articulated Football Player & Curved Ball Flight Scene
 * (Homepage Hero Background Only).
 *
 * - Positioned in the open center-left hero stage (viewBox 0 0 1280 680) so the
 *   entire 2D human footballer (head, torso, jersey #10, both arms, shorts, socks,
 *   cleated boots) and the entire curved ball trajectory are clearly visible without
 *   clipping or obscuring hero typography.
 * - Multi-joint 2D kick animation sequence (stance -> backswing -> foot contact ->
 *   follow-through -> settle & subtle fade) plays ONCE per initial page load.
 * - 2D flat-vector football launches at contact along a curved parabolic trajectory
 *   across the hero background while rotating, settling in the open upper-right stage
 *   above the Match Center card as a subtle, slowly rotating 2D background element.
 * - Strictly decorative (`aria-hidden="true"`, `pointer-events-none`), behind all hero
 *   content, and respects `prefers-reduced-motion: reduce`.
 */
export function HeroFootballScene() {
  return (
    <div
      aria-hidden="true"
      data-testid="hero-football-scene"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 1280 680"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Subtle 2D tactical pitch baseline and curved trajectory arc */}
        <line
          x1="410"
          y1="556"
          x2="720"
          y2="556"
          stroke="var(--color-rule)"
          strokeWidth="1.5"
          strokeOpacity="0.4"
        />
        <ellipse
          cx="532"
          cy="556"
          rx="78"
          ry="7"
          fill="var(--color-paper-2)"
          fillOpacity="0.5"
        />
        <path
          d="M 578 536 Q 790 110 1085 104"
          stroke="var(--color-accent)"
          strokeWidth="1.35"
          strokeDasharray="5 7"
          strokeOpacity="0.2"
          fill="none"
        />

        {/* Contact ripple at the ball launch spot (triggers at foot impact ~1.15s) */}
        <circle
          cx="578"
          cy="536"
          r="15"
          stroke="var(--color-accent)"
          strokeWidth="2"
          fill="none"
          className="bsl-kick-impact"
        />

        {/* ===================================================================
            2D VECTOR HUMAN FOOTBALL PLAYER (Articulated Flat-Vector Illustration)
            =================================================================== */}
        <g className="bsl-player-stage" data-testid="hero-football-player">
          {/* 1. LEFT (PLANTED SUPPORTING) LEG — Thigh, Knee, Calf/Sock, Cleated Boot */}
          <g className="bsl-plant-leg">
            {/* Left shorts leg */}
            <path
              d="M 496 382 L 527 386 L 519 438 L 486 434 Z"
              fill="var(--color-paper-2)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.3"
            />
            {/* Left exposed knee / upper shin */}
            <path
              d="M 489 434 L 516 437 L 511 468 L 485 465 Z"
              fill="var(--color-subtle)"
              fillOpacity="0.78"
            />
            {/* Left team sock (anatomical calf contour) */}
            <path
              d="M 485 464 C 482 488 482 514 482 534 L 504 534 C 507 512 510 488 511 467 Z"
              fill="var(--color-paper-3)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.2"
            />
            {/* Crimson sock turnover band */}
            <path
              d="M 485 466 L 511 469 L 510 477 L 484 474 Z"
              fill="var(--color-accent)"
            />
            {/* Left planted football boot + studs */}
            <path
              d="M 479 532 L 506 532 L 521 543 L 520 550 L 477 550 Z"
              fill="var(--color-paper)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.3"
            />
            <path
              d="M 481 538 L 498 538 L 495 544 L 480 544 Z"
              fill="var(--color-accent)"
            />
            <rect x="481" y="550" width="4" height="4" rx="1" fill="var(--color-subtle)" />
            <rect x="490" y="550" width="4" height="4" rx="1" fill="var(--color-subtle)" />
            <rect x="509" y="550" width="4" height="4" rx="1" fill="var(--color-subtle)" />
          </g>

          {/* 2. ARTICULATED KICKING (RIGHT) LEG — Pivots at Hip (530, 386) */}
          <g className="bsl-kick-leg" data-testid="hero-kicking-leg">
            {/* Right upper thigh & shorts with crimson side stripe */}
            <path
              d="M 512 380 L 547 382 L 553 440 L 517 440 Z"
              fill="var(--color-paper-3)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.3"
            />
            <path
              d="M 541 382 L 548 382 L 552 439 L 545 439 Z"
              fill="var(--color-accent)"
            />

            {/* Articulated lower kicking leg — Pivots at Knee (535, 440) */}
            <g className="bsl-kick-lower">
              {/* Right knee & upper shin */}
              <path
                d="M 521 438 L 549 438 L 547 468 L 521 468 Z"
                fill="var(--color-subtle)"
                fillOpacity="0.82"
              />
              {/* Right contoured calf & football sock */}
              <path
                d="M 520 466 C 518 490 522 516 525 532 L 546 532 C 549 512 550 488 548 466 Z"
                fill="var(--color-paper-2)"
                stroke="var(--color-rule-strong)"
                strokeWidth="1.3"
              />
              {/* Crimson sock top band */}
              <rect
                x="520"
                y="468"
                width="28"
                height="8"
                rx="1"
                fill="var(--color-accent)"
              />
              {/* Right football boot (striking cleat with crimson stripe & studs) */}
              <path
                d="M 522 530 L 548 530 L 568 539 C 571 541 571 547 567 548 L 521 548 Z"
                fill="var(--color-paper)"
                stroke="var(--color-accent)"
                strokeWidth="1.5"
              />
              <path
                d="M 528 535 L 550 536 L 557 542 L 527 542 Z"
                fill="var(--color-accent)"
              />
              <rect x="525" y="548" width="4" height="4" rx="1" fill="var(--color-subtle)" />
              <rect x="535" y="548" width="4" height="4" rx="1" fill="var(--color-subtle)" />
              <rect x="555" y="548" width="4" height="4" rx="1" fill="var(--color-subtle)" />
            </g>
          </g>

          {/* 3. ATHLETIC TORSO, HEAD & BALANCE ARMS — Pivots at Waist (522, 380) */}
          <g className="bsl-player-upper">
            {/* Back (Left) Balance Arm — pivots at left shoulder (498, 286) */}
            <g className="bsl-arm-balance">
              {/* Left jersey sleeve */}
              <path
                d="M 498 282 L 474 302 L 486 318 L 508 300 Z"
                fill="var(--color-paper-2)"
                stroke="var(--color-rule-strong)"
                strokeWidth="1.2"
              />
              {/* Forearm & hand */}
              <path
                d="M 476 303 L 448 328 L 456 338 L 485 315 Z"
                fill="var(--color-subtle)"
                fillOpacity="0.78"
              />
              <circle cx="448" cy="333" r="6" fill="var(--color-subtle)" fillOpacity="0.84" />
            </g>

            {/* Athletic Torso / Football Jersey (#10 BSL Kit) */}
            <path
              d="M 494 276 C 508 270 536 270 551 278 L 547 382 L 496 382 Z"
              fill="var(--color-paper-3)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.5"
            />
            {/* Crimson chest sash & shoulder panel */}
            <path
              d="M 496 277 L 550 278 L 549 298 L 495 310 Z"
              fill="var(--color-accent)"
              fillOpacity="0.9"
            />
            {/* Jersey V-collar */}
            <path
              d="M 512 272 L 532 272 L 524 286 Z"
              fill="var(--color-paper)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.1"
            />
            {/* Waistband trim */}
            <rect
              x="496"
              y="376"
              width="51"
              height="6"
              rx="1"
              fill="var(--color-accent)"
            />
            {/* Jersey Number 10 */}
            <text
              x="522"
              y="348"
              textAnchor="middle"
              fill="var(--color-ink)"
              fillOpacity="0.9"
              fontFamily="var(--font-display)"
              fontWeight="700"
              fontSize="24"
            >
              10
            </text>

            {/* Neck & Anatomically Proportioned Head with Athletic Hair Profile */}
            <path
              d="M 515 256 L 531 256 L 530 274 L 514 274 Z"
              fill="var(--color-subtle)"
              fillOpacity="0.84"
            />
            {/* Head contour */}
            <path
              d="M 509 228 C 509 217 518 211 529 212 C 539 213 545 221 544 233 C 543 246 537 258 526 258 C 515 258 509 246 509 228 Z"
              fill="var(--color-subtle)"
              fillOpacity="0.88"
            />
            {/* Short athletic hair profile */}
            <path
              d="M 508 230 C 507 216 517 208 531 209 C 541 210 546 217 545 225 C 538 220 527 220 517 225 C 513 228 511 233 509 237 Z"
              fill="var(--color-paper)"
              stroke="var(--color-rule-strong)"
              strokeWidth="1.1"
            />

            {/* Front (Right) Counter-Swing Arm — pivots at right shoulder (542, 286) */}
            <g className="bsl-arm-swing">
              <path
                d="M 538 280 L 562 300 L 550 316 L 530 298 Z"
                fill="var(--color-paper-3)"
                stroke="var(--color-rule-strong)"
                strokeWidth="1.3"
              />
              <path
                d="M 540 280 L 560 297 L 557 302 L 537 285 Z"
                fill="var(--color-accent)"
              />
              <path
                d="M 559 302 L 580 330 L 570 338 L 549 313 Z"
                fill="var(--color-subtle)"
                fillOpacity="0.82"
              />
              <circle cx="576" cy="335" r="6" fill="var(--color-subtle)" fillOpacity="0.88" />
            </g>
          </g>
        </g>

        {/* ===================================================================
            2D FLAT-VECTOR FOOTBALL (Curved Parabolic Trajectory + 2D Rotation)
            =================================================================== */}
        <g className="bsl-ball-flight" data-testid="hero-football-ball">
          <g className="bsl-ball-spin">
            {/* Outer 2D football shell */}
            <circle
              cx="0"
              cy="0"
              r="17"
              fill="var(--color-ink)"
              fillOpacity="0.92"
              stroke="var(--color-accent)"
              strokeWidth="1.6"
            />
            {/* Flat 2D center pentagon panel */}
            <polygon
              points="0,-6 6,-2 4,5 -4,5 -6,-2"
              fill="var(--color-paper)"
            />
            {/* Flat 2D outer seam panels */}
            <polygon points="-3,-16 3,-16 2,-10 -2,-10" fill="var(--color-paper)" />
            <polygon points="11,-10 16,-4 10,-2 8,-6" fill="var(--color-paper)" />
            <polygon points="13,8 7,14 4,9 8,5" fill="var(--color-paper)" />
            <polygon points="-13,8 -7,14 -4,9 -8,5" fill="var(--color-paper)" />
            <polygon points="-11,-10 -16,-4 -10,-2 -8,-6" fill="var(--color-paper)" />
            {/* 2D panel seam lines */}
            <line x1="0" y1="-6" x2="0" y2="-11" stroke="var(--color-paper)" strokeWidth="1.35" />
            <line x1="6" y1="-2" x2="10" y2="-4" stroke="var(--color-paper)" strokeWidth="1.35" />
            <line x1="4" y1="5" x2="7" y2="9" stroke="var(--color-paper)" strokeWidth="1.35" />
            <line x1="-4" y1="5" x2="-7" y2="9" stroke="var(--color-paper)" strokeWidth="1.35" />
            <line x1="-6" y1="-2" x2="-10" y2="-4" stroke="var(--color-paper)" strokeWidth="1.35" />
          </g>
        </g>
      </svg>
    </div>
  );
}
