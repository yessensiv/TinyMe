"use client";
import { useEffect, useRef } from "react";
import { Product } from "@/domain/model";
import { furniturePreview } from "@/engine/isometric";
import {subscribePosterArt} from '@/engine/poster-assets';
import Image from 'next/image';
export default function FurniturePreview({ product, color, softShadow = false }: { product: Product; color?: string | null; softShadow?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (product.image) return;
    const draw=()=>{
      const g = ref.current?.getContext("2d");
      g?.clearRect(0, 0, 192, 192);
      g?.drawImage(furniturePreview(product, color, 0, 192, !softShadow), 0, 0, 192, 192);
    };
    const unsubscribe=product.game&&product.kind==='art'?subscribePosterArt(draw):undefined;
    draw();
    return unsubscribe;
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
