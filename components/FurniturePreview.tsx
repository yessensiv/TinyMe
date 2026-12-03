"use client";
import { useEffect, useRef } from "react";
import type { Product } from "@/domain/model";
import { furniturePreview } from "@/engine/isometric";
import {subscribePosterArt} from '@/engine/poster-assets';
import Image from 'next/image';

const visiblePreviews = new Map<Element, () => void>();
let previewObserver: IntersectionObserver | undefined;

function paintNearViewport(canvas: HTMLCanvasElement, paint: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    paint();
    return;
  }
  const observer = previewObserver ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      const paint = visiblePreviews.get(target);
      visiblePreviews.delete(target);
      previewObserver?.unobserve(target);
      paint?.();
    }
  }, { rootMargin: '180px' });
  visiblePreviews.set(canvas, paint);
  observer.observe(canvas);
  return () => {
    visiblePreviews.delete(canvas);
    observer.unobserve(canvas);
  };
}

export default function FurniturePreview({ product, color, softShadow = false }: { product: Product; color?: string | null; softShadow?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (product.image || !canvas) return;
    let unsubscribe: (() => void) | undefined;
    const draw = () => {
      const g = canvas.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, 192, 192);
      g.drawImage(furniturePreview(product, color, 0, 192, !softShadow), 0, 0, 192, 192);
    };
    const unobserve = paintNearViewport(canvas, () => {
      draw();
      if (product.game && product.kind === 'art') unsubscribe = subscribePosterArt(draw);
    });
    return () => {
      unobserve?.();
      unsubscribe?.();
    };
  }, [product, color, softShadow]);
  return (
    product.image ? <Image unoptimized src={product.image} alt={product.name} width={192} height={192} style={{objectFit:'contain'}}/> :
    <canvas
      ref={ref}
      width={192}
      height={192}
      aria-label={product.name}
      role="img"
    />
  );
}
