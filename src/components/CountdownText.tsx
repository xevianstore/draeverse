import { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';

export function CountdownText({ target }: { target?: Timestamp | null }) {
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (!target) {
      setLabel('Scheduled');
      return;
    }
    const update = () => {
      const diff = target.toMillis() - Date.now();
      if (diff <= 0) {
        setLabel('Starting soon');
        return;
      }
      const totalSec = Math.floor(diff / 1000);
      const d = Math.floor(totalSec / 86400);
      const h = Math.floor((totalSec % 86400) / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      if (d > 0) setLabel(`${d}d ${h}h ${m}m`);
      else setLabel(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [target]);

  return <span className="font-mono tabular-nums">{label}</span>;
}
