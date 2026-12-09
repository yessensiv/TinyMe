'use client';
import { useState } from 'react';
import type { Interest } from '@/domain/interests';
import styles from './interest-shelf.module.css';

export default function InterestMap({
  entries,
  open,
  openShelf,
  play,
}: {
  entries: Interest[];
  open: (entry: Interest) => void;
  openShelf: (id: string) => void;
  play?: (id: string) => void;
}) {
  const [filter, setFilter] = useState(''),
    [focus, setFocus] = useState(''),
    [zoom, setZoom] = useState(1);
  const filtered = entries.filter(
    (e) =>
      !filter ||
      e.category === filter ||
      e.tags
        .split(',')
        .map((t) => t.trim())
        .includes(filter),
  );
  const active = filtered.find((e) => e.id === focus) ?? filtered[0];
  if (!active) return <p>Здесь появятся связи твоей первой записи.</p>;
  const next = entries.filter(
    (e) => e.id === active.related || e.related === active.id,
  );
  const connections = [
    {
      kind: 'Увлечение',
      label: active.category,
      action: () => setFilter(active.category),
    },
    ...active.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((tag) => ({
        kind: 'Также относится к',
        label: tag,
        action: () => setFilter(tag),
      })),
    ...(active.shelfName
      ? [
          {
            kind: 'В комнате',
            label: active.shelfName,
            action: () => openShelf(active.shelf),
          },
        ]
      : []),
    ...(active.track
      ? [
          {
            kind: 'Музыка',
            label: active.track,
            action: () =>
              active.trackId && play ? play(active.trackId) : open(active),
          },
        ]
      : []),
    ...next.map((e) => ({
      kind: e.id === active.related ? 'Связанная запись' : 'Продолжение',
      label: e.title,
      action: () => open(e),
    })),
  ];
  const height = Math.max(190, connections.length * 64 + 28);
  return (
    <div className={styles.map}>
      <div className={styles.filters}>
        <label>
          Интерес
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Все интересы</option>
            {Array.from(
              new Set(
                entries.flatMap((e) => [
                  e.category,
                  ...e.tags
                    .split(',')
                    .map((t) => t.trim())
                    .filter(Boolean),
                ]),
              ),
            ).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          В центре карты
          <select value={active.id} onChange={(e) => setFocus(e.target.value)}>
            {filtered.map((e) => (
              <option value={e.id} key={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </label>
        <button
          aria-label="Увеличить карту"
          disabled={zoom >= 1.6}
          onClick={() => setZoom((z) => Math.min(1.6, z + 0.2))}
        >
          +
        </button>
        <button
          aria-label="Уменьшить карту"
          disabled={zoom <= 0.8}
          onClick={() => setZoom((z) => Math.max(0.8, z - 0.2))}
        >
          −
        </button>
      </div>
      <div className={styles.plot}>
        <div
          style={{
            width: zoom * 100 + '%',
            minWidth: 290,
            height,
            position: 'relative',
          }}
        >
          <svg
            width="100%"
            height={height}
            preserveAspectRatio="none"
            viewBox={'0 0 100 ' + height}
            aria-hidden="true"
          >
            {connections.map((_, i) => {
              const y = ((i + 0.5) * height) / connections.length;
              return (
                <path
                  key={i}
                  d={`M28 ${height / 2} C48 ${height / 2},50 ${y},72 ${y}`}
                  fill="none"
                  stroke="#a78f72"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2"
                />
              );
            })}
          </svg>
          <button
            className={styles.node}
            data-root="true"
            style={{ left: '24%', top: '50%' }}
            onClick={() => open(active)}
          >
            <small>{active.medium}</small>
            {active.title}
          </button>
          {connections.map((node, i) => (
            <button
              className={styles.node}
              key={i}
              style={{
                left: '76%',
                top: ((i + 0.5) * 100) / connections.length + '%',
              }}
              onClick={node.action}
            >
              <small>{node.kind}</small>
              {node.label}
            </button>
          ))}
        </div>
      </div>
      <details>
        <summary>Все записи списком · {filtered.length}</summary>
        <div className={styles.tools}>
          {filtered.map((e) => (
            <button key={e.id} onClick={() => open(e)}>
              {e.title}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
