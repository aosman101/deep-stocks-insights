import { motion } from 'motion/react'
import { EASE } from '../../lib/motion'

// Ridges drawn like price lines, far to near. Decoration only: they show no real prices.
const RIDGES = [
  { fill: '#4b4a86', opacity: 0.55, line: 'M0 610 L90 588 L150 600 L240 545 L310 566 L400 505 L470 528 L560 470 L640 498 L730 452 L820 486 L900 440 L990 474 L1080 418 L1160 452 L1250 402 L1330 436 L1440 380' },
  { fill: '#2b3260', opacity: 0.85, line: 'M0 700 L70 676 L160 692 L230 640 L330 668 L410 618 L500 650 L590 596 L690 634 L770 584 L860 622 L960 566 L1050 604 L1140 548 L1240 590 L1330 534 L1440 556' },
  { fill: '#111730', opacity: 1, line: 'M0 772 L100 752 L180 768 L280 722 L370 748 L470 706 L570 738 L660 694 L760 730 L860 690 L950 722 L1060 670 L1150 706 L1250 662 L1350 694 L1440 650' },
]

const STARS = [[90, 90], [210, 180], [330, 60], [450, 150], [560, 250], [690, 80], [780, 190], [880, 50], [1010, 140], [1130, 70], [1260, 170], [1370, 90], [140, 300], [390, 270], [1190, 260]]

/** First light over a range of price lines, filling the screen behind the sign-in form. */
export default function DawnScene() {
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="dawn-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0f1e" /><stop offset=".34" stopColor="#18204a" />
          <stop offset=".52" stopColor="#4a4a92" /><stop offset=".66" stopColor="#a578b8" />
          <stop offset=".78" stopColor="#e58fa0" /><stop offset=".9" stopColor="#f9c27a" />
        </linearGradient>
        <radialGradient id="dawn-sun">
          <stop offset="0" stopColor="#ffe9c4" /><stop offset=".22" stopColor="#f9c27a" stopOpacity=".75" />
          <stop offset=".55" stopColor="#f29fb0" stopOpacity=".28" /><stop offset="1" stopColor="#f29fb0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="dawn-edge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6ea0ff" /><stop offset=".4" stopColor="#b597f2" />
          <stop offset=".7" stopColor="#f29fb0" /><stop offset="1" stopColor="#f9c27a" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#dawn-sky)" />
      {STARS.map(([x, y], index) => (
        <motion.circle
          key={x} cx={x} cy={y} r={index % 3 ? 1.1 : 1.7} fill="#e8ebf7"
          initial={{ opacity: 0 }} animate={{ opacity: index % 2 ? 0.35 : 0.65 }} transition={{ duration: 1.6, delay: index * 0.06 }}
        />
      ))}
      <motion.circle
        cx="850" cy="520" r="330" fill="url(#dawn-sun)"
        initial={{ y: 130, opacity: 0.35 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 2.4, ease: EASE }}
      />
      {RIDGES.map(({ fill, opacity, line }, index) => (
        <motion.g key={fill} initial={{ y: 50 + index * 30 }} animate={{ y: 0 }} transition={{ duration: 1.5, delay: index * 0.08, ease: EASE }}>
          <path d={`${line} V960 H0 Z`} fill={fill} fillOpacity={opacity} />
          {index === 2 && (
            <motion.path
              d={line} fill="none" stroke="url(#dawn-edge)" strokeWidth="2.5" strokeLinejoin="round"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2, delay: 0.5, ease: 'easeInOut' }}
            />
          )}
        </motion.g>
      ))}
    </svg>
  )
}
