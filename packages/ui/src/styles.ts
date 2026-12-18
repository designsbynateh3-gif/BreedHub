import { T, FONT_BODY, FONT_DISPLAY } from "./tokens";

/**
 * Global stylesheet injected once by the web root layout.
 * Ported and extended from the original BreedHub prototype.
 */
export const GlobalCss = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --void: ${T.void}; --panel: ${T.panel}; --surface: ${T.surface};
    --border: ${T.border}; --cyan: ${T.cyan}; --cyan-dim: ${T.cyanDim};
    --gold: ${T.gold}; --gold-dim: ${T.goldDim}; --violet: ${T.violet};
    --rose: ${T.rose}; --green: ${T.green}; --text: ${T.text}; --muted: ${T.muted};
  }

  html, body { height: 100%; }
  body {
    background: ${T.void};
    color: ${T.text};
    font-family: ${FONT_BODY};
    min-height: 100vh;
    overflow-x: hidden;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; text-decoration: none; }
  button { font-family: ${FONT_BODY}; }
  input, select, textarea { font-family: ${FONT_BODY}; }

  ::-webkit-scrollbar { width: 4px; height: 4px; }
  ::-webkit-scrollbar-track { background: ${T.void}; }
  ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 2px; }

  .font-display { font-family: ${FONT_DISPLAY}; }

  .glow-cyan { box-shadow: ${""}0 0 20px rgba(0,212,255,0.3); }
  .glow-gold { box-shadow: 0 0 20px rgba(245,200,66,0.3); }
  .glow-violet { box-shadow: 0 0 20px rgba(139,92,246,0.3); }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    padding: 10px 20px; border-radius: 10px; border: none;
    font-weight: 600; font-size: 14px;
    cursor: pointer; transition: all 0.2s ease; text-decoration: none;
    white-space: nowrap; line-height: 1.2;
  }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none !important; }
  .btn-cyan { background: linear-gradient(135deg, ${T.cyan}, ${T.cyanDim}); color: ${T.void}; }
  .btn-cyan:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 20px rgba(0,212,255,0.4); }
  .btn-gold { background: linear-gradient(135deg, ${T.gold}, ${T.goldDim}); color: ${T.void}; }
  .btn-gold:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 20px rgba(245,200,66,0.4); }
  .btn-ghost { background: transparent; color: ${T.text}; border: 1px solid ${T.border}; }
  .btn-ghost:hover:not(:disabled) { border-color: ${T.cyan}; color: ${T.cyan}; }
  .btn-violet { background: linear-gradient(135deg, ${T.violet}, ${T.violetDim}); color: white; }
  .btn-violet:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 20px rgba(139,92,246,0.4); }
  .btn-rose { background: linear-gradient(135deg, ${T.rose}, #CC3066); color: white; }
  .btn-rose:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 20px rgba(255,77,139,0.4); }
  .btn-green { background: linear-gradient(135deg, ${T.green}, #00A870); color: ${T.void}; }
  .btn-sm { padding: 6px 14px; font-size: 13px; }
  .btn-lg { padding: 14px 28px; font-size: 16px; }
  .btn-block { width: 100%; }

  .card {
    background: ${T.panel};
    border: 1px solid ${T.border};
    border-radius: 16px;
    overflow: hidden;
  }

  .input, .select, .textarea {
    background: ${T.surface};
    border: 1px solid ${T.border};
    border-radius: 10px;
    color: ${T.text};
    font-size: 14px;
    padding: 10px 14px;
    width: 100%;
    outline: none;
    transition: border-color 0.2s;
  }
  .input:focus, .select:focus, .textarea:focus { border-color: ${T.cyan}; }
  .input::placeholder, .textarea::placeholder { color: ${T.muted}; }
  .select { appearance: none; cursor: pointer; }
  .textarea { resize: vertical; min-height: 80px; }
  label.field { display: block; margin-bottom: 6px; font-size: 13px; color: ${T.muted}; font-weight: 500; }

  .badge {
    display: inline-flex; align-items: center;
    padding: 3px 10px; border-radius: 20px;
    font-size: 12px; font-weight: 600;
  }
  .badge-cyan { background: rgba(0,212,255,0.15); color: ${T.cyan}; border: 1px solid rgba(0,212,255,0.3); }
  .badge-gold { background: rgba(245,200,66,0.15); color: ${T.gold}; border: 1px solid rgba(245,200,66,0.3); }
  .badge-violet { background: rgba(139,92,246,0.15); color: ${T.violet}; border: 1px solid rgba(139,92,246,0.3); }
  .badge-green { background: rgba(0,229,160,0.15); color: ${T.green}; border: 1px solid rgba(0,229,160,0.3); }
  .badge-rose { background: rgba(255,77,139,0.15); color: ${T.rose}; border: 1px solid rgba(255,77,139,0.3); }
  .badge-muted { background: rgba(107,122,158,0.15); color: ${T.muted}; border: 1px solid rgba(107,122,158,0.3); }

  .tab {
    padding: 8px 16px; border-radius: 8px; cursor: pointer;
    font-size: 14px; font-weight: 500; color: ${T.muted};
    border: none; background: none; transition: all 0.2s; white-space: nowrap;
  }
  .tab.active { background: rgba(0,212,255,0.1); color: ${T.cyan}; }
  .tab:hover:not(.active) { color: ${T.text}; }

  .avatar-circle {
    border-radius: 50%; object-fit: cover;
    background: linear-gradient(135deg, ${T.violet}, ${T.cyan});
    display: flex; align-items: center; justify-content: center;
    font-weight: 700; color: white; flex-shrink: 0;
  }
  .avatar-circle.avatar-img { background-size: cover; }

  .modal-overlay {
    position: fixed; inset: 0; z-index: 1000;
    background: rgba(5,8,16,0.85); backdrop-filter: blur(8px);
    display: flex; align-items: center; justify-content: center; padding: 16px;
  }
  .modal {
    background: ${T.panel}; border: 1px solid ${T.border};
    border-radius: 24px; width: 100%; max-width: 520px;
    max-height: 90vh; overflow-y: auto; position: relative;
  }

  .grid-masonry { columns: 3; column-gap: 12px; }
  .grid-masonry > * { break-inside: avoid; margin-bottom: 12px; }
  @media (max-width: 768px) { .grid-masonry { columns: 2; } }
  @media (max-width: 480px) { .grid-masonry { columns: 1; } }

  .grid-responsive {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px;
  }

  .shimmer {
    background: linear-gradient(90deg, ${T.surface} 25%, ${T.panel} 50%, ${T.surface} 75%);
    background-size: 200% 100%;
    animation: shimmer 1.5s infinite;
  }
  @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

  .pulse { animation: pulse 2s infinite; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }

  .slide-up { animation: slideUp 0.3s ease; }
  @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

  .story-ring { padding: 2px; background: linear-gradient(135deg, ${T.cyan}, ${T.violet}, ${T.gold}); border-radius: 50%; }

  .nav-icon {
    display: flex; flex-direction: column; align-items: center; gap: 4px;
    cursor: pointer; color: ${T.muted}; font-size: 11px; font-weight: 500;
    padding: 8px 12px; border-radius: 10px; transition: all 0.2s;
    border: none; background: none;
  }
  .nav-icon.active { color: ${T.cyan}; background: rgba(0,212,255,0.1); }
  .nav-icon:hover:not(.active) { color: ${T.text}; }

  .dog-card {
    position: relative; overflow: hidden; border-radius: 16px;
    cursor: pointer; transition: transform 0.2s;
    background: ${T.panel}; border: 1px solid ${T.border};
  }
  .dog-card:hover { transform: translateY(-4px); }
  .dog-card:hover .dog-card-overlay { opacity: 1; }
  .dog-card-overlay {
    position: absolute; inset: 0;
    background: linear-gradient(to top, rgba(5,8,16,0.9), transparent);
    opacity: 0.6; transition: opacity 0.2s;
  }

  .price-tag {
    background: linear-gradient(135deg, ${T.gold}, ${T.goldDim});
    color: ${T.void}; font-weight: 700; border-radius: 8px;
    padding: 4px 10px; font-size: 14px; white-space: nowrap;
  }

  .verified-star {
    display: inline-flex; align-items: center; justify-content: center;
    width: 16px; height: 16px; background: ${T.cyan};
    border-radius: 50%; font-size: 9px;
  }
  .rating-stars { color: ${T.gold}; font-size: 14px; }

  .toggle {
    position: relative; width: 44px; height: 24px;
    background: ${T.border}; border-radius: 12px; cursor: pointer;
    border: none; transition: background 0.2s; flex-shrink: 0;
  }
  .toggle.on { background: ${T.cyan}; }
  .toggle::after {
    content: ''; position: absolute; top: 2px; left: 2px;
    width: 20px; height: 20px; background: white;
    border-radius: 50%; transition: transform 0.2s;
  }
  .toggle.on::after { transform: translateX(20px); }

  .scanner-frame { border-radius: 16px; border: 2px dashed ${T.cyan}; }

  .glass {
    background: ${T.panel}EE; backdrop-filter: blur(20px);
    border: 1px solid ${T.border};
  }

  .divider { height: 1px; background: ${T.border}; }

  .empty-state { text-align: center; padding: 60px 24px; color: ${T.muted}; }
  .empty-state .icon { font-size: 48px; margin-bottom: 12px; }

  .skeleton { border-radius: 12px; }

  .error-text { color: ${T.rose}; font-size: 13px; }
  .success-text { color: ${T.green}; font-size: 13px; }

  .hero-gradient-text {
    background: linear-gradient(135deg, ${T.white}, ${T.cyan});
    -webkit-background-clip: text; background-clip: text;
    -webkit-text-fill-color: transparent; color: transparent;
  }

  .scrollbar-hide::-webkit-scrollbar { display: none; }
  .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }

  .quote-card { border-left: 3px solid ${T.cyan}; }

  .show-mobile { display: none; }
  @media (max-width: 768px) {
    .show-mobile { display: flex; }
  }

  /*
   * Desktop-only chrome (the header nav row, the message-list column). The app
   * shell already used this class but no rule defined it, so on a phone the
   * header nav row rendered and pushed the layout off-screen.
   */
  @media (max-width: 768px) {
    .hide-mobile { display: none !important; }
  }

  /*
   * Two-pane screens (Messages, Inquiries). On a phone the detail pane takes
   * over once a row is selected, so the list is hidden and a back control is
   * shown instead of squeezing both panes onto a 375px screen.
   */
  .split-pane { display: flex; gap: 16px; align-items: flex-start; }
  @media (max-width: 768px) {
    .split-pane { flex-direction: column; gap: 12px; }
    .split-pane .pane-list { max-width: none !important; width: 100%; }
    .split-pane .pane-detail { width: 100%; }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }
  }
`;

export const fontLinks = [
  "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap",
];