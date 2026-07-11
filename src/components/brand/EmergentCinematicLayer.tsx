const NODES = [
  { left: "14%", top: "22%", delay: "0s" },
  { left: "32%", top: "12%", delay: "0.7s" },
  { left: "54%", top: "30%", delay: "1.4s" },
  { left: "76%", top: "18%", delay: "2.1s" },
  { left: "22%", top: "70%", delay: "2.8s" },
  { left: "68%", top: "78%", delay: "3.5s" },
];

const PLOTS = [
  { left: "8%", top: "14%", width: "24rem", height: "12rem", delay: "0s" },
  { left: "42%", top: "8%", width: "30rem", height: "14rem", delay: "1.2s" },
  { left: "18%", top: "58%", width: "28rem", height: "13rem", delay: "2.4s" },
  { left: "62%", top: "52%", width: "26rem", height: "12rem", delay: "3.2s" },
];

export function EmergentCinematicLayer() {
  return (
    <div className="cinematic-field pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      <div className="cinematic-horizon" />
      <div className="cinematic-grid">
        {PLOTS.map((plot, index) => (
          <span
            key={index}
            className="cinematic-plot"
            style={{
              left: plot.left,
              top: plot.top,
              width: plot.width,
              height: plot.height,
              animationDelay: plot.delay,
            }}
          />
        ))}
      </div>
      <svg className="cinematic-network" viewBox="0 0 1000 560" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cinematic-network-gradient" x1="0%" x2="100%">
            <stop offset="0%" stopColor="#C9A84C" />
            <stop offset="55%" stopColor="#E8A020" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
        <path d="M140 124 C280 90 370 170 540 168 S760 122 860 92" />
        <path d="M220 392 C360 290 520 350 680 436" />
        <path d="M140 124 C190 260 174 318 220 392" />
        <path d="M540 168 C590 258 640 340 680 436" />
      </svg>
      {NODES.map((node, index) => (
        <span
          key={index}
          className="cinematic-node"
          style={{ left: node.left, top: node.top, animationDelay: node.delay }}
        />
      ))}
    </div>
  );
}
