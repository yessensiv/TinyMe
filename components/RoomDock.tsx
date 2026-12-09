"use client";
import { useRouter } from 'next/navigation';
import { shopPath } from '@/domain/shop';
import { Home, LibraryBig, Armchair, Package, Music2, ChartNoAxesCombined, ShieldCheck } from 'lucide-react';
import styles from './room-dock.module.css';

const sections = [
  { id: 'room', label: 'Комната', icon: Home },
  { id: 'progress', label: 'Увлечения', icon: LibraryBig },
  { id: 'shop', label: 'Магазин', icon: Armchair },
  { id: 'inventory', label: 'Мои вещи', icon: Package },
  { id: 'music', label: 'Музыка', icon: Music2 },
  { id: 'stats', label: 'Статистика', icon: ChartNoAxesCombined },
  { id: 'admin', label: 'Мастерская', icon: ShieldCheck },
];

export default function RoomDock({ active, onNavigate, showAdmin = true, embedded = false }: { active: string; onNavigate?: (section: string) => void; showAdmin?: boolean; embedded?: boolean }) {
  const router = useRouter();
  return <nav className={styles.dock} data-embedded={embedded} aria-label="Основное меню">
    {sections.filter(section => showAdmin || section.id !== 'admin').map(({ id, label, icon: Icon }) => <button key={id} type="button" className={styles.item}
      aria-label={label} aria-current={active === id ? 'page' : undefined}
      onClick={() => {
        if (id === 'admin') router.push('/admin');
        else if (onNavigate) onNavigate(id);
        else router.push(id === 'shop' ? shopPath : id === 'room' ? '/room' : `/room?view=${id}`);
      }}>
      <Icon aria-hidden="true" size={20} strokeWidth={1.75}/>
      <span className={styles.label}>{label}</span>
      <span className={styles.tooltip} aria-hidden="true">{label}</span>
    </button>)}
  </nav>;
}
