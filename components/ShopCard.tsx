import { memo, type ReactNode } from 'react';
import { Coins } from 'lucide-react';
import type { Product } from '@/domain/model';
import FurniturePreview from './FurniturePreview';

type CardProduct = Product & {
  collectionTitle?: string;
  isNew?: boolean;
  recommended?: boolean;
  limited?: boolean;
  oldPrice?: number;
};
const CardPreview = memo(FurniturePreview);

export default memo(function ShopCard({
  product,
  title,
  favorite,
  purchase,
  owned,
}: {
  product: CardProduct;
  title?: ReactNode;
  favorite?: ReactNode;
  purchase?: ReactNode;
  owned?: number;
}) {
  return (
    <article className="product-card">
      <div className="product-image">
        <div className="shop-card-preview" aria-hidden="true">
          <CardPreview product={product} softShadow />
        </div>
        {favorite}
        <div className="shop-card-badges">
          {product.isNew && <span>Новинка</span>}
          {!!product.oldPrice && (
            <span data-kind="discount">−{Math.round((1 - product.price / product.oldPrice) * 100)}%</span>
          )}
          {product.limited && <span>Лимит</span>}
          {!!owned && <span>Есть у тебя ×{owned}</span>}
        </div>
        {favorite && (
          <span className="shop-card-quick" aria-hidden="true">
            Быстрый просмотр
          </span>
        )}
        <span className="size-badge tabular-nums">
          {product.w} × {product.h}
        </span>
      </div>
      <h2>{title ?? product.name}</h2>
      <div className="shop-taxonomy">
        <span>{product.category}</span>
        {product.collectionTitle && <span>{product.collectionTitle}</span>}
        {product.recommended && <span>Рекомендуем</span>}
      </div>
      <div className="product-bottom tabular-nums">
        <span>
          <Coins size={16} aria-label="Монет" />
          {product.oldPrice && <del>{product.oldPrice}</del>} {product.price}
        </span>
        {purchase}
      </div>
    </article>
  );
});
