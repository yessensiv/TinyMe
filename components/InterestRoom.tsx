'use client';
import { useRef } from 'react';
import { defaultAccentLights } from '@/domain/accent-lights';
import RoomCanvas from './RoomCanvas';
import { defaultResidentLook } from '@/domain/resident-look';
import type { ResidentScene } from '@/lib/use-room-resident';
import type { Item } from '@/domain/model';
const noop = () => {};
const spectrum = new Float32Array(32);
export default function InterestRoom({
  items,
  select,
  appearance,
}: {
  appearance?: import('@/domain/appearance').Appearance;
  items: Item[];
  select: (id: string) => void;
}) {
  const resident = useRef<ResidentScene>({
    body: null,
    geometry: '',
    commandKey: 0,
  });
  return (
    <RoomCanvas
      readOnly
      editing={false}
      disabled={false}
      selected={null}
      draft={null}
      zoom={1}
      items={items}
      appearance={appearance}
      accentLights={defaultAccentLights}
      season="summer"
      snowIntensity={0}
      raining={false}
      storming={false}
      lightning={null}
      daylight={0.7}
      motionEnabled={false}
      musicPlaying={false}
      readSpectrum={() => spectrum}
      residentLook={defaultResidentLook}
      residentScene={resident}
      residentMode="hidden"
      residentCommand={null}
      onReady={noop}
      onResidentStatus={noop}
      onDrop={async () => false}
      onRotate={noop}
      onInteract={select}
      onDragMessage={noop}
      onPlacementPreview={noop}
      onDeselect={noop}
      onSelect={select}
    />
  );
}
