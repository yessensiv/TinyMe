'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  SlidersHorizontal,
  Heart,
  Maximize2,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { games } from '@/domain/gaming-collection';
import { canPlaceOnTop, type Product } from '@/domain/model';
import {
  defaultShopFilters,
  matchesShopFilters,
  shopCardId,
  shopHref,
  type ShopFilters,
} from '@/domain/shop';
import { interestTags } from '@/domain/interest-catalog';
import { compatibleDecor, shopCollectionTitle, shopDescriptions } from '@/domain/shop-content';
import type { WorkshopProduct } from '@/domain/workshop-catalog';
import { characterDetails } from '@/engine/character-miniatures';
import { posterArt } from '@/engine/poster-assets';
import { studioProducts, type Studio } from '@/domain/studio';
import { communityClient, communityCloud } from '@/lib/community-client';
import FurniturePreview from './FurniturePreview';
import Select from './Select';
import ShopCard from './ShopCard';

const favoritesKey = 'myroom:shop-favorites:v1';
const cartKey = 'myroom:shop-cart:v1';
type CartLine = { productId: string; quantity: number };
type ResolvedCartLine = CartLine & { product: WorkshopProduct };
const sortOptions: { value: ShopFilters['sort']; label: string }[] = [
  { value: 'order', label: 'Порядок витрины' },
  { value: 'price', label: 'Сначала дешевле' },
  { value: 'price-desc', label: 'Сначала дороже' },
  { value: 'new', label: 'Сначала новинки' },
  { value: 'popular', label: 'Чаще у тебя' },
  { value: 'name', label: 'По названию' },
];
const normalize = (value: string) => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
const descriptionOf = (product: WorkshopProduct) =>
  product.description?.trim() ||
  shopDescriptions[product.id] ||
  posterArt[product.id]?.description ||
  characterDetails[product.id];

type Props = {
  active: boolean;
  owner?: string;
  workshop: { data: Studio | null; error: string };
  productId?: string;
  filters: ShopFilters;
  returnTarget?: string;
  balance: number;
  ownedCounts: ReadonlyMap<string, number>;
  busy: boolean;
  threshold: number;
  onNavigate: (id?: string) => void;
  onFiltersChange: (filters: ShopFilters) => void;
  onPurchase: (product: Product) => Promise<boolean>;
  onInspect: (product: Product) => void;
  onNotice: (message: string) => void;
};

export default function RoomShop({
  active,
  owner,
  workshop,
  productId,
  filters,
  returnTarget,
  balance,
  ownedCounts,
  busy,
  threshold,
  onNavigate,
  onFiltersChange,
  onPurchase,
  onInspect,
  onNotice,
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [limit, setLimit] = useState(24);
  const [compact, setCompact] = useState(false);
  const [quick, setQuick] = useState('');
  const [pending, setPending] = useState('');
  const [recent, setRecent] = useState('');
  const [receipt, setReceipt] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartChecking, setCartChecking] = useState(false);
  useEffect(() => {
    if (!receipt) return;
    const timer = setTimeout(() => setReceipt(null), 5000);
    return () => clearTimeout(timer);
  }, [receipt]);
  const [failure, setFailure] = useState<Product | null>(null);
  const [confirming, setConfirming] = useState<Product | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const filtersPanel = useRef<HTMLDialogElement>(null);
  const confirmPanel = useRef<HTMLDialogElement>(null);
  const cartPanel = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const categories = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLElement>(null);
  const wallet = useRef<HTMLSpanElement>(null);
  const lock = useRef(false);

  useEffect(() => {
    if (!active || productId) return;
    const read = () => {
      setQuick(new URLSearchParams(location.search).get('item') ?? '');
      setDraft(null);
    };
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement).closest('input, textarea, [contenteditable], dialog')
      )
        return;
      e.preventDefault();
      field.current?.focus();
    };
    read();
    addEventListener('popstate', read);
    addEventListener('keydown', shortcut);
    return () => {
      removeEventListener('popstate', read);
      removeEventListener('keydown', shortcut);
    };
  }, [active, productId]);
  useEffect(() => {
    if (quick && !drawer.current?.open) drawer.current?.showModal();
    if (!quick) drawer.current?.close();
  }, [quick, active, productId]);
  useEffect(() => {
    if (confirming) confirmPanel.current?.showModal();
    else confirmPanel.current?.close();
  }, [confirming]);
  useEffect(() => {
    if (!recent) return;
    const timer = setTimeout(() => setRecent(''), 1500);
    return () => clearTimeout(timer);
  }, [recent]);
  const products = useMemo(() => (workshop.data ? studioProducts(workshop.data) : []), [workshop.data]);
  const categoryOptions = [
    { value: '', label: 'Все категории' },
    ...(workshop.data?.categories ?? [])
      .filter((c) => c.isVisible)
      .sort((a, b) => a.order - b.order)
      .map((c) => ({ value: c.id, label: c.name })),
  ];
  const { search: savedSearch, game, sort, affordableOnly, favoritesOnly } = filters;
  const search = draft ?? savedSearch;
  const selectedCategory = categoryOptions.find(
    (c) => c.value === filters.category || c.label === filters.category,
  );
  const category = selectedCategory?.value ?? '';
  const collection = filters.collection ?? (filters.category === 'gaming' ? 'gaming' : '');
  const groups = (workshop.data?.collections ?? [])
    .filter((group) => products.some((p) => p.collectionId === group.id))
    .sort((a, b) => a.order - b.order);
  const maxPrice = Math.max(1, ...products.map((p) => p.price));
  const chosen = collection.split(',').filter(Boolean);
  useEffect(() => {
    if (draft === null || draft === savedSearch) return;
    const timer = setTimeout(() => {
      onFiltersChange({ ...filters, search: draft });
    }, 200);
    return () => clearTimeout(timer);
  }, [draft, savedSearch, filters, onFiltersChange]);
  const newOnly = filters.newOnly ?? filters.category === 'new';
  const [savedFavorites, setFavorites] = useState<{ owner?: string; ids: Set<string> } | null>(null);
  const favorites = savedFavorites && savedFavorites.owner === owner ? savedFavorites.ids : null;
  const favoriteMutation = useRef(false);

  useEffect(() => {
    if (communityCloud) {
      if (!owner || !communityClient || !active) return;
      const client = communityClient;
      let mounted = true;
      async function read() {
        if (favoriteMutation.current) return;
        const { data, error } = await client.from('product_favorites').select('product_id').eq('user_id', owner!);
        if (mounted && !favoriteMutation.current && !error) setFavorites({ owner, ids: new Set(data.map(row => row.product_id)) });
      }
      void read();
      window.addEventListener('focus', read);
      return () => { mounted = false; window.removeEventListener('focus', read); };
    }
    const load = () => {
      let ids: unknown = [];
      try {
        ids = JSON.parse(localStorage.getItem(favoritesKey) ?? '[]');
      } catch {}
      setFavorites({ owner, ids: new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []) });
    };
    const sync = (event: StorageEvent) => {
      if (event.key === favoritesKey || event.key === null) load();
    };
    load();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [active, owner]);

  useEffect(() => {
    const load = () => {
      let lines: unknown = [];
      try {
        lines = JSON.parse(localStorage.getItem(cartKey) ?? '[]');
      } catch {}
      setCart(
        Array.isArray(lines)
          ? lines
              .filter((line): line is CartLine =>
                !!line &&
                typeof line === 'object' &&
                typeof (line as CartLine).productId === 'string' &&
                Number.isInteger((line as CartLine).quantity),
              )
              .map((line) => ({
                productId: line.productId,
                quantity: Math.max(1, Math.min(99, line.quantity)),
              }))
          : [],
      );
    };
    const sync = (event: StorageEvent) => {
      if (event.key === cartKey || event.key === null) load();
    };
    load();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const visibleProducts = useMemo(() => {
    const terms = normalize(search).split(/\s+/).filter(Boolean);
    const availableFilters = { ...filters, category: '' };
    return products
      .filter((product) => {
        if (
          (category && product.categoryId !== category) ||
          (collection && !collection.split(',').includes(product.collectionId ?? '')) ||
          (newOnly && !product.isNew) ||
          (collection === 'gaming' && game && product.game !== game)
        )
          return false;
        if (
          (filters.minPrice != null && product.price < filters.minPrice) ||
          (filters.maxPrice != null && product.price > filters.maxPrice) ||
          (filters.size && filters.size !== product.w + '×' + product.h) ||
          (filters.hideOwned && ownedCounts.has(product.id))
        )
          return false;
        if (!matchesShopFilters(product, availableFilters, balance, favorites)) return false;
        if (!terms.length) return true;
        const searchable = normalize(
          [
            product.name,
            product.category,
            ...(interestTags[product.id]??[]),
            product.game,
            shopCollectionTitle(product),
            descriptionOf(product),
          ].join(' '),
        );
        return terms.every((term) => searchable.includes(term));
      })
      .sort((a, b) => {
        const byName = a.name.localeCompare(b.name, 'ru');
        if (sort === 'order')
          return collection
            ? (a.collectionOrder ?? a.order) - (b.collectionOrder ?? b.order)
            : a.order - b.order;
        if (sort === 'new') return b.createdAt.localeCompare(a.createdAt) || byName;
        if (sort === 'popular') return (ownedCounts.get(b.id) ?? 0) - (ownedCounts.get(a.id) ?? 0) || byName;
        if (sort === 'name') return byName;
        return (sort === 'price-desc' ? b.price - a.price : a.price - b.price) || byName;
      });
  }, [balance, category, collection, newOnly, game, favorites, filters, products, search, sort, ownedCounts]);

  const hasReturnCard =
    !!returnTarget && visibleProducts.some((product) => shopCardId(product.id) === returnTarget);
  useEffect(() => {
    if (!active || productId !== undefined || !hasReturnCard || !returnTarget) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(returnTarget);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, hasReturnCard, productId, returnTarget]);

  function update(changes: Partial<ShopFilters>) {
    setLimit(24);
    onFiltersChange({ ...filters, ...changes });
  }

  async function toggleFavorite(id: string) {
    if (!favorites || favoriteMutation.current) return;
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      favoriteMutation.current = true;
      if (communityCloud) {
        if (!communityClient || !owner) return;
        const { error } = await (next.has(id)
          ? communityClient.from('product_favorites').upsert({ user_id: owner, product_id: id }, { ignoreDuplicates: true })
          : communityClient.from('product_favorites').delete().eq('user_id', owner).eq('product_id', id));
        if (error) throw error;
      } else localStorage.setItem(favoritesKey, JSON.stringify([...next]));
      setFavorites({ owner, ids: next });
    } catch {
      onNotice('Не удалось сохранить избранное.');
    } finally {
      favoriteMutation.current = false;
    }
  }

  function saveCart(next: CartLine[]) {
    setCart(next);
    try {
      localStorage.setItem(cartKey, JSON.stringify(next));
    } catch {
      onNotice('Не удалось сохранить корзину на устройстве.');
    }
  }

  function addToCart(product: Product) {
    const existing = cart.find((line) => line.productId === product.id);
    if (existing && existing.quantity >= 99) {
      onNotice('Максимум 99 копий одного товара');
      return;
    }
    saveCart(
      existing
        ? cart.map((line) =>
            line.productId === product.id ? { ...line, quantity: line.quantity + 1 } : line,
          )
        : [...cart, { productId: product.id, quantity: 1 }],
    );
    onNotice(`${product.name} добавлено в корзину`);
  }

  function changeCartQuantity(productId: string, quantity: number) {
    saveCart(
      quantity <= 0
        ? cart.filter((line) => line.productId !== productId)
        : cart.map((line) =>
            line.productId === productId
              ? { ...line, quantity: Math.max(1, Math.min(99, quantity)) }
              : line,
          ),
    );
  }

  async function checkoutCart() {
    if (lock.current || busy || cartChecking || cartTotal <= 0) return;
    if (cartTotal > balance) {
      onNotice(`Нужно ещё ${cartTotal - balance} монет`);
      return;
    }
    lock.current = true;
    setCartChecking(true);
    const remaining = [...cart];
    let purchasedCount = 0;
    try {
      for (const line of remaining) {
        const product = products.find((item) => item.id === line.productId);
        if (!product) continue;
        for (let index = 0; index < line.quantity; index++) {
          if (!(await onPurchase(product))) {
            const remainingIndex = remaining.findIndex((item) => item.productId === line.productId);
            if (remainingIndex >= 0) {
              remaining[remainingIndex] = {
                ...remaining[remainingIndex],
                quantity: line.quantity - index,
              };
            }
            for (const processed of remaining) {
              if (remaining.indexOf(processed) < remainingIndex) {
                processed.quantity = 0;
              }
            }
            saveCart(remaining.filter((item) => item.quantity > 0));
            setFailure(product);
            return;
          }
          purchasedCount++;
        }
        const completedIndex = remaining.findIndex((item) => item.productId === line.productId);
        if (completedIndex >= 0) remaining[completedIndex] = { ...remaining[completedIndex], quantity: 0 };
      }
      saveCart([]);
      setRecent('');
      setReceipt(null);
      onNotice(`Оформлено: ${purchasedCount} шт.`);
    } finally {
      lock.current = false;
      setCartChecking(false);
    }
  }

  const cartLines: ResolvedCartLine[] = [];
  for (const line of cart) {
    const product = products.find((item) => item.id === line.productId);
    if (product) cartLines.push({ ...line, product });
  }
  const cartCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cartLines.reduce((sum, line) => sum + line.quantity * line.product.price, 0);

  function favoriteButton(product: Product, withLabel = false) {
    const selected = favorites?.has(product.id) ?? false;
    return (
      <button
        type="button"
        className={withLabel ? "button secondary shop-preview-favorite" : "favorite-toggle"}
        aria-label={`Избранное: ${product.name}`}
        aria-pressed={selected}
        title={selected ? 'Убрать из избранного' : 'Добавить в избранное'}
        disabled={!favorites}
        onClick={() => toggleFavorite(product.id)}
      >
        <Heart size={18} strokeWidth={1.75} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />
        {withLabel && (selected ? 'В избранном' : 'В избранное')}
      </button>
    );
  }

  function preview(id: string) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('item', id);
    else url.searchParams.delete('item');
    if (!quick && id) history.pushState({ ...history.state, shopPreview: true }, '', url);
    else if (!id && history.state?.shopPreview) {
      history.back();
      return;
    } else history.replaceState(history.state, '', url);
    setQuick(id);
  }

  async function buy(product: Product, source?: HTMLElement) {
    if (lock.current || busy || product.price > balance) return;
    lock.current = true;
    setPending(product.id);
    setFailure(null);
    const start = source?.getBoundingClientRect();
    try {
      if (!(await onPurchase(product))) {
        setFailure(product);
        return;
      }
      setRecent(product.id);
      setReceipt(product);
      const end = wallet.current?.getBoundingClientRect();
      if (start && end && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const coin = document.createElement('span');
        coin.className = 'shop-flying-coin';
        coin.textContent = '◈';
        (drawer.current?.open ? drawer.current : document.body).append(coin);
        coin.style.left = start.left + start.width / 2 + 'px';
        coin.style.top = start.top + 'px';
        const animation = coin.animate(
          [
            { transform: 'translate(0, 0)', opacity: 1 },
            {
              transform: `translate(${end.left - start.left - start.width / 2}px, ${end.top - start.top}px) scale(.5)`,
              opacity: 0,
            },
          ],
          { duration: 450, easing: 'ease-out' },
        );
        void animation.finished.then(
          () => coin.remove(),
          () => coin.remove(),
        );
      }
    } catch {
      setFailure(product);
    } finally {
      lock.current = false;
      setPending('');
    }
  }

  function purchaseButton(product: Product) {
    const shortage = product.price - balance;
    const bought = recent === product.id;
    const loading = pending === product.id;
    const inCart = cart.some((line) => line.productId === product.id);
    return (
      <span className="shop-purchase-actions">
        <button
          type="button"
          className="button small secondary shop-cart-add"
          disabled={busy || cartChecking}
          aria-label={`${inCart ? 'Ещё добавить в корзину' : 'Добавить в корзину'}: ${product.name}`}
          onClick={() => addToCart(product)}
        >
          <ShoppingCart size={16} aria-hidden="true" />
          {inCart ? 'Ещё' : 'В корзину'}
        </button>
        <button
          type="button"
          className={shortage > 0 ? "button small secondary shop-buy" : "button small primary shop-buy"}
          disabled={busy || !!pending || bought || cartChecking}
          aria-disabled={shortage > 0 || undefined}
          title={shortage > 0 ? `Нужно ещё ${shortage} монет` : undefined}
          onClick={(e) =>
            shortage > 0
              ? onNotice(`Нужно ещё ${shortage} монет`)
              : threshold > 0 && product.price >= threshold
                ? setConfirming(product)
                : void buy(product, e.currentTarget)
          }
        >
          {loading ? (
            <>
              <i className="shop-spinner" />
              Покупаем…
            </>
          ) : bought ? (
            'Куплено ✓'
          ) : shortage > 0 ? (
            <>
              Не хватает {shortage}
              <progress aria-label="Накоплено монет" value={balance} max={product.price} />
            </>
          ) : (
            <>
              Купить
              <Plus size={16} aria-hidden="true" />
            </>
          )}
        </button>
      </span>
    );
  }

  if (!active) return null;

  if (productId !== undefined) {
    const product = products.find((item) => item.id === productId);
    return (
      <section className="shop-detail" aria-labelledby="shop-product-title">
        {product && (
          <Link href={`/catalog/${encodeURIComponent(product.id)}`} className="button secondary">
            Отзывы и обсуждение
          </Link>
        )}
        <Link
          className="shop-back"
          href={shopHref(filters, undefined, productId)}
          prefetch={false}
          onNavigate={(event) => {
            event.preventDefault();
            onNavigate();
          }}
        >
          <ArrowLeft size={18} aria-hidden="true" />К каталогу
        </Link>
        {product ? (
          <ProductDetails
            key={product.id}
            product={product}
            owned={ownedCounts.get(product.id) ?? 0}
            favorite={favoriteButton(product)}
            purchase={purchaseButton(product)}
            onInspect={onInspect}
          />
        ) : (
          <div className="page-heading">
            <div>
              <h1 id="shop-product-title">
                {productId.startsWith('workshop:') && !workshop.data ? 'Открываем товар…' : 'Товар не найден'}
              </h1>
              {workshop.data && productId.startsWith('workshop:') && workshop.error ? (
                <p role="alert">{workshop.error}</p>
              ) : null}
            </div>
          </div>
        )}
        {confirmationDialog()}
        {(receipt || failure) && feedback()}
      </section>
    );
  }

  const favoriteCount = products.filter((product) => favorites?.has(product.id)).length;
  const activeFilters: { key: keyof ShopFilters; label: string; clear: Partial<ShopFilters> }[] = [];
  if (search) activeFilters.push({ key: 'search', label: `Поиск «${search}»`, clear: { search: '' } });
  if (category)
    activeFilters.push({
      key: 'category',
      label: selectedCategory!.label,
      clear: { category: '', game: '' },
    });
  if (collection === 'gaming' && game) activeFilters.push({ key: 'game', label: game, clear: { game: '' } });
  if (filters.size) activeFilters.push({ key: 'size', label: filters.size, clear: { size: undefined } });
  if (filters.minPrice != null || filters.maxPrice != null)
    activeFilters.push({
      key: 'minPrice',
      label: `Цена: ${filters.minPrice ?? 0}–${filters.maxPrice ?? maxPrice}`,
      clear: { minPrice: undefined, maxPrice: undefined },
    });
  if (filters.hideOwned)
    activeFilters.push({ key: 'hideOwned', label: 'Без купленных', clear: { hideOwned: false } });
  if (collection)
    activeFilters.push({
      key: 'collection',
      label:
        groups
          .filter((g) => chosen.includes(g.id))
          .map((g) => g.name)
          .join(', ') || 'Подборки',
      clear: { category, collection: '', game: '' },
    });
  if (newOnly) activeFilters.push({ key: 'newOnly', label: 'Новинки', clear: { category, newOnly: false } });
  if (favoritesOnly)
    activeFilters.push({ key: 'favoritesOnly', label: 'Избранное', clear: { favoritesOnly: false } });
  if (affordableOnly)
    activeFilters.push({ key: 'affordableOnly', label: 'Хватает монет', clear: { affordableOnly: false } });
  if (sort !== defaultShopFilters.sort)
    activeFilters.push({
      key: 'sort',
      label: sortOptions.find((option) => option.value === sort)!.label,
      clear: { sort: defaultShopFilters.sort },
    });
  const fresh = products
    .filter((p) => p.isNew)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);
  const selected = products.find((p) => p.id === quick);
  const sequence = visibleProducts.some((p) => p.id === quick) ? visibleProducts : products;
  const index = sequence.findIndex((p) => p.id === quick);
  const step = (offset: number) => {
    const next = sequence[index + offset];
    if (next) preview(next.id);
  };
  function reset() {
    setDraft(null);
    setLimit(24);
    onFiltersChange(defaultShopFilters);
  }
  function card(product: WorkshopProduct, shelf = false) {
    return (
      <ShopCard
        key={product.id}
        product={product}
        favorite={favoriteButton(product)}
        purchase={purchaseButton(product)}
        owned={ownedCounts.get(product.id) ?? 0}
        title={
          <Link
            id={shelf ? undefined : shopCardId(product.id)}
            href={
              shopHref(filters) +
              (shopHref(filters).includes('?') ? '&' : '?') +
              'item=' +
              encodeURIComponent(product.id)
            }
            prefetch={false}
            onNavigate={(event) => {
              event.preventDefault();
              preview(product.id);
            }}
          >
            {product.name}
          </Link>
        }
      />
    );
  }
  const categoryChips = [
    { value: '', label: 'Все', amount: products.length, icon: '✦' },
    ...(workshop.data?.settings.showNew
      ? [{ value: 'new', label: 'Новинки', amount: products.filter((p) => p.isNew).length, icon: '✧' }]
      : []),
    ...categoryOptions.slice(1).map((option) => ({
      ...option,
      amount: products.filter((p) => p.categoryId === option.value).length,
      icon: workshop.data?.categories.find((c) => c.id === option.value)?.icon || '◆',
    })),
  ];
  const enabledBlocks = workshop.data?.settings.blocks ?? [];
  return (
    <section className="shop-showcase" aria-labelledby="shop-title">
      <header className="shop-heading">
        <div>
          <h1 id="shop-title">Магазин</h1><p>Мебель, свет и декор для твоей комнаты.</p></div>
        <div className="shop-heading-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => cartPanel.current?.showModal()}
          >
            <ShoppingCart size={18} /> Корзина <b>{cartCount}</b>
          </button>
          <button
            type="button"
            className="button secondary"
            aria-pressed={favoritesOnly}
            onClick={() => update({ favoritesOnly: !favoritesOnly })}
          >
            <Heart size={18} fill={favoritesOnly ? 'currentColor' : 'none'} /> Избранное{' '}
            <b>{favoriteCount}</b>
          </button>
          <span className="shop-heading-wallet" ref={wallet}>
            <small>Твои монеты</small>
            <strong key={balance}>
              <Coins size={18} />
              {balance}
            </strong>
          </span>
        </div>
      </header>
      <section className="shop-controls" aria-label="Поиск и фильтры">
        <div className="shop-control-row">
          <div className="shop-search">
            <Search size={18} />
            <input
              ref={field}
              type="search"
              aria-label="Поиск товаров"
              placeholder="Найти мебель, свет или декор"
              value={search}
              onChange={(e) => { setDraft(e.target.value); setLimit(24); }}
            />
            {search ? (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={() => {
                  setDraft(null);
                  update({ search: '' });
                  field.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => filtersPanel.current?.showModal()}
          >
            <SlidersHorizontal size={16} />
            Фильтры{activeFilters.length > 0 && <b>{activeFilters.length}</b>}
          </button>
          <Select
            aria-label="Порядок товаров"
            value={sort}
            options={sortOptions}
            onValueChange={(value) => update({ sort: value as ShopFilters['sort'] })}
          />
          <div className="shop-density" role="group" aria-label="Размер карточек">
            <button type="button" aria-pressed={!compact} onClick={() => setCompact(false)}>
              Крупно
            </button>
            <button type="button" aria-pressed={compact} onClick={() => setCompact(true)}>
              Компактно
            </button>
          </div>
        </div>
        <div className="shop-category-rail">
          <button
            type="button"
            className="shop-rail-arrow"
            aria-label="Категории влево"
            onClick={() => categories.current?.scrollBy({ left: -240, behavior: 'smooth' })}
          >
            <ChevronLeft size={18} />
          </button>
          <div
            className="shop-category-chips"
            ref={categories}
            role="group"
            aria-label="Категории"
            onKeyDown={(event) => {
              if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
              const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
              const at = buttons.indexOf(event.target as HTMLButtonElement);
              if (at < 0) return;
              event.preventDefault();
              buttons[(at + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
            }}
          >
            {categoryChips.map((chip) => (
              <button
                key={chip.value}
                type="button"
                className="shop-filter-chip"
                aria-pressed={newOnly ? chip.value === 'new' : category === chip.value}
                onClick={() =>
                  update({
                    category: chip.value === 'new' ? '' : chip.value,
                    newOnly: chip.value === 'new',
                    game: '',
                  })
                }
              >
                <span aria-hidden="true">{chip.icon}</span>
                {chip.label}
                <small>{chip.amount}</small>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="shop-rail-arrow"
            aria-label="Категории вправо"
            onClick={() => categories.current?.scrollBy({ left: 240, behavior: 'smooth' })}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        {category && <div className="interest-subcategories" aria-label="Темы категории">
          {Array.from(new Set(products.filter(p=>p.categoryId===category).flatMap(p=>interestTags[p.id]??[]))).map(tag=>
            <button type="button" key={tag} className="shop-filter-chip" aria-pressed={search===tag} onClick={()=>{setDraft(null);update({search:search===tag?'':tag});}}>{tag}</button>)}
        </div>}
      </section>
      <dialog
        ref={filtersPanel}
        className="shop-dialog shop-filter-dialog"
        aria-labelledby="shop-filters-title"
        onCancel={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="shop-dialog-body">
          <header>
            <h2 id="shop-filters-title">Фильтры</h2>
            <button
              className="icon-button"
              aria-label="Закрыть фильтры"
              onClick={() => filtersPanel.current?.close()}
            >
              <X size={20} />
            </button>
          </header>
          {!!groups.length && (
            <fieldset>
              <legend>Подборки</legend>
              {groups.map((group) => (
                <label className="shop-check" key={group.id}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(group.id)}
                    onChange={(e) =>
                      update({
                        collection: (e.target.checked
                          ? [...chosen, group.id]
                          : chosen.filter((id) => id !== group.id)
                        ).join(','),
                        category,
                        game: '',
                      })
                    }
                  />
                  {group.name}
                </label>
              ))}
            </fieldset>
          )}
          {collection === 'gaming' && (
            <div role="group" aria-label="Игра">
              {['', ...games].map((value) => (
                <button
                  key={value}
                  type="button"
                  className="shop-filter-chip"
                  aria-pressed={game === value}
                  onClick={() => update({ game: games.find((entry) => entry === value) ?? '' })}
                >
                  {value || 'Все игры'}
                </button>
              ))}
            </div>
          )}
          <fieldset>
            <legend>Цена в монетах</legend>
            <label>
              От {filters.minPrice ?? 0}
              <input
                type="range"
                min={0}
                max={maxPrice}
                value={filters.minPrice ?? 0}
                onChange={(e) =>
                  update({ minPrice: Math.min(+e.target.value, filters.maxPrice ?? maxPrice) || undefined })
                }
              />
            </label>
            <label>
              До {filters.maxPrice ?? maxPrice}
              <input
                type="range"
                min={0}
                max={maxPrice}
                value={filters.maxPrice ?? maxPrice}
                onChange={(e) =>
                  update({
                    maxPrice:
                      Math.max(+e.target.value, filters.minPrice ?? 0) === maxPrice
                        ? undefined
                        : Math.max(+e.target.value, filters.minPrice ?? 0),
                  })
                }
              />
            </label>
          </fieldset>
          <fieldset className="shop-size-filters">
            <legend>Размер на сетке</legend>
            {[...new Set(products.map((p) => p.w + '×' + p.h))].map((size) => (
              <button
                key={size}
                type="button"
                className="shop-filter-chip"
                aria-pressed={size === filters.size}
                onClick={() => update({ size: size === filters.size ? undefined : size })}
              >
                {size}
              </button>
            ))}
          </fieldset>
          {(
            [
              ['affordableOnly', 'Хватает монет'],
              ['favoritesOnly', 'Только избранное'],
              ['hideOwned', 'Скрыть купленные'],
            ] as const
          ).map(([name, label]) => (
            <label key={name} className="shop-check">
              <input
                type="checkbox"
                role="switch"
                checked={!!filters[name]}
                onChange={(e) => update({ [name]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          <footer>
            <button className="button secondary" onClick={reset}>
              Сбросить
            </button>
            <button className="button primary" onClick={() => filtersPanel.current?.close()}>
              Показать вещи · {visibleProducts.length}
            </button>
          </footer>
        </div>
      </dialog>
      <dialog
        ref={cartPanel}
        className="shop-dialog shop-cart-dialog"
        aria-labelledby="shop-cart-title"
        onCancel={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="shop-dialog-body">
          <header>
            <h2 id="shop-cart-title">Корзина · {cartCount}</h2>
            <button
              className="icon-button"
              aria-label="Закрыть корзину"
              onClick={() => cartPanel.current?.close()}
            >
              <X size={20} />
            </button>
          </header>
          {cartLines.length ? (
            <>
              <div className="shop-cart-list">
                {cartLines.map(({ product, quantity }) => (
                  <article className="shop-cart-line" key={product.id}>
                    <div className="shop-cart-preview"><FurniturePreview product={product} /></div>
                    <div className="shop-cart-copy">
                      <h3>{product.name}</h3>
                      <span><Coins size={15} /> {product.price} мон. за шт.</span>
                    </div>
                    <div className="shop-cart-quantity" aria-label={`Количество: ${product.name}`}>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Уменьшить количество: ${product.name}`}
                        disabled={cartChecking}
                        onClick={() => changeCartQuantity(product.id, quantity - 1)}
                      >
                        −
                      </button>
                      <b>{quantity}</b>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Увеличить количество: ${product.name}`}
                        disabled={cartChecking || quantity >= 99}
                        onClick={() => changeCartQuantity(product.id, quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="icon-button shop-cart-remove"
                      aria-label={`Удалить ${product.name} из корзины`}
                      disabled={cartChecking}
                      onClick={() => changeCartQuantity(product.id, 0)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </article>
                ))}
              </div>
              <footer>
                <div className="shop-cart-total">
                  <span>Итого</span>
                  <strong><Coins size={18} /> {cartTotal}</strong>
                  <small>{balance < cartTotal ? `Не хватает ${cartTotal - balance} монет` : `У тебя ${balance} монет`}</small>
                </div>
                <button
                  type="button"
                  className="button primary"
                  disabled={busy || cartChecking || cartTotal > balance}
                  onClick={() => void checkoutCart()}
                >
                  {cartChecking ? <><i className="shop-spinner" /> Оформляем…</> : 'Оформить'}
                </button>
              </footer>
            </>
          ) : (
            <div className="shop-cart-empty">
              <ShoppingCart size={28} />
              <p>Корзина пуста.</p>
              <button className="button secondary" onClick={() => cartPanel.current?.close()}>
                Вернуться в каталог
              </button>
            </div>
          )}
        </div>
      </dialog>
      {!activeFilters.length && enabledBlocks.includes('Новинки') && !!fresh.length && (
        <section className="shop-feature">
          <h2>Новинки</h2>
          <div className="shop-horizontal">{fresh.map((p) => card(p, true))}</div>
        </section>
      )}
      {!activeFilters.length && enabledBlocks.includes('Коллекции') && !!groups.length && (
        <section className="shop-feature shop-collections-strip">
          <h2>Подборки</h2>
          <div className="shop-horizontal">
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className="shop-collection-tile"
                onClick={() => {
                  update({ collection: group.id, game: '' });
                  requestAnimationFrame(() =>
                    results.current?.scrollIntoView({
                      block: 'start',
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                    }),
                  );
                }}
              >
                <span className="shop-mosaic">
                  {group.cover ? (
                    <img src={group.cover} loading="lazy" alt="" width={192} height={96} />
                  ) : (
                    products
                      .filter((p) => p.collectionId === group.id)
                      .slice(0, 2)
                      .map((p) => <FurniturePreview key={p.id} product={p} />)
                  )}
                </span>
                <span className="shop-collection-label"><strong>{group.name}</strong>
                <small>
                  Вещей: {products.filter((p) => p.collectionId === group.id).length}

                </small></span><ArrowRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
      <section ref={results} className="shop-results" aria-labelledby="shop-results-title">
        <div className="shop-results-toolbar">
          <h2 id="shop-results-title" tabIndex={-1}>{activeFilters.length ? 'Результаты' : 'Все вещи'}</h2>
          <p className="search-count" role="status">
            Найдено: <b key={visibleProducts.length}>{visibleProducts.length}</b>
          </p>
        </div>
        {!!activeFilters.length && (
          <div className="shop-active-filters" aria-label="Активные фильтры">
            {activeFilters.map((tag) => (
              <button
                key={tag.key}
                className="shop-filter-chip"
                aria-label={`Убрать: ${tag.label}`}
                onClick={() => {
                  if (tag.key === 'search') setDraft(null);
                  update(tag.clear);
                }}
              >
                {tag.label}
                <X size={14} />
              </button>
            ))}
            <button className="shop-reset-filters" onClick={reset}>
              Сбросить всё
            </button>
          </div>
        )}
        {workshop.error && <p role="alert">{workshop.error}</p>}
        {!workshop.data && !workshop.error ? (
          <div className="product-grid" aria-label="Загружаем вещи" aria-busy="true">
            {Array.from({ length: 8 }, (_, i) => (
              <div className="shop-skeleton" key={i} />
            ))}
          </div>
        ) : !visibleProducts.length ? (
          <div className="search-empty">
            <Search size={28} />
            <h2>{favoritesOnly && !favoriteCount ? 'Избранное пока пусто' : 'Ничего не нашли'}</h2>
            <p>Попробуй изменить запрос или убрать фильтры.</p>
            <button className="button secondary" onClick={reset}>
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <>
            <div className="product-grid" data-compact={compact}>
              {visibleProducts
                .slice(
                  0,
                  Math.max(
                    limit,
                    returnTarget
                      ? visibleProducts.findIndex((p) => shopCardId(p.id) === returnTarget) + 1
                      : 0,
                  ),
                )
                .map((p) => card(p))}
            </div>
            {limit < visibleProducts.length && (
              <button
                type="button"
                className="button secondary shop-load"
                onClick={() => setLimit((n) => n + 24)}
              >
                Показать ещё · {Math.min(24, visibleProducts.length - limit)}
              </button>
            )}
          </>
        )}
      </section>

      {!activeFilters.length && enabledBlocks.includes('Новинки') && !!fresh.length && (
        <section className="shop-feature">
          <h2>Новинки</h2>
          <div className="shop-horizontal">{fresh.map((p) => card(p, true))}</div>
        </section>
      )}
      <dialog
        ref={drawer}
        className="shop-dialog shop-preview-dialog"
        aria-label={selected?.name ?? 'Быстрый просмотр'}
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          preview('');
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) preview('');
        }}
        onKeyDown={(e) => {
          if (e.target instanceof HTMLInputElement) return;
          if (e.key === 'ArrowLeft') step(-1);
          if (e.key === 'ArrowRight') step(1);
        }}
      >
        <div className="shop-dialog-body">
          <header>
            <div className="shop-preview-step">
              <button
                className="icon-button"
                aria-label="Предыдущая вещь"
                disabled={index <= 0}
                onClick={() => step(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="icon-button"
                aria-label="Следующая вещь"
                disabled={index < 0 || index >= sequence.length - 1}
                onClick={() => step(1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <button className="icon-button" aria-label="Закрыть быстрый просмотр" onClick={() => preview('')}>
              <X size={20} />
            </button>
          </header>
          {selected ? (
            <>
              <ProductDetails
                key={selected.id}
                product={selected}
                owned={ownedCounts.get(selected.id) ?? 0}
                inline
                favorite={favoriteButton(selected, true)}
                purchase={purchaseButton(selected)}
              />
              <Link className="button secondary" href={shopHref(filters, selected.id)}>
                Страница вещи
              </Link>
              {selected.collectionId && (
                <section className="shop-related">
                  <h2>Из этой подборки</h2>
                  <div>
                    {products
                      .filter((p) => p.collectionId === selected.collectionId && p.id !== selected.id)
                      .slice(0, 4)
                      .map((p) => (
                        <button key={p.id} className="shop-related-card" onClick={() => preview(p.id)}>
                          <FurniturePreview product={p} />
                          <span>{p.name}</span>
                        </button>
                      ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            <p>{workshop.data ? 'Вещь больше недоступна.' : 'Загружаем вещь…'}</p>
          )}
          {quick && (receipt || failure) && feedback()}
        </div>
      </dialog>
      {confirmationDialog()}
      {!quick && (receipt || failure) && feedback()}
    </section>
  );

  function confirmationDialog() {
    return (
      <dialog
        ref={confirmPanel}
        className="shop-dialog shop-confirm"
        aria-label="Подтверждение покупки"
        onCancel={(e) => {
          e.stopPropagation();
          setConfirming(null);
        }}
      >
        <div className="shop-dialog-body">
          <h2>Подтвердить покупку?</h2>
          {confirming && (
            <>
              <p>
                {confirming.name} · {confirming.price} мон.
              </p>
              <footer>
                <button className="button secondary" onClick={() => setConfirming(null)}>
                  Отмена
                </button>
                <button
                  className="button primary"
                  onClick={(e) => {
                    const product = confirming;
                    void buy(product, e.currentTarget);
                    setConfirming(null);
                  }}
                >
                  Купить
                </button>
              </footer>
            </>
          )}
        </div>
      </dialog>
    );
  }
  function feedback() {
    return (
      <aside className="shop-feedback" role="status">
        {failure ? (
          <>
            <span>Покупку не удалось завершить</span>
            <button
              className="button secondary"
              onClick={() =>
                threshold > 0 && failure.price >= threshold ? setConfirming(failure) : void buy(failure)
              }
            >
              Повторить
            </button>
          </>
        ) : (
          <>
            <span>Куплено · {receipt?.name}</span>
            <Link className="button secondary" href="/room">
              В комнату
            </Link>
          </>
        )}
        <button
          className="icon-button"
          aria-label="Закрыть уведомление"
          onClick={() => {
            setReceipt(null);
            setFailure(null);
          }}
        >
          <X size={16} />
        </button>
      </aside>
    );
  }
}

function ProductDetails({
  product,
  owned,
  favorite,
  purchase,
  onInspect,
  inline = false,
}: {
  product: ReturnType<typeof studioProducts>[number];
  owned: number;
  favorite: React.ReactNode;
  purchase: React.ReactNode;
  onInspect?: (product: Product) => void;
  inline?: boolean;
}) {
  const [imageIndex, setImageIndex] = useState(0);
  const image = product.images?.[imageIndex] ?? product.image;
  const poster = posterArt[product.id];
  const description = descriptionOf(product);
  const collection = product.collectionTitle || shopCollectionTitle(product);
  const decor = compatibleDecor(product);
  const placement =
    product.surface === 'wall'
      ? 'На стене'
      : product.surface === 'rug'
        ? 'На полу, в том числе под мебелью'
        : canPlaceOnTop(product)
          ? 'На полу, столе, комоде или подходящей полке'
          : 'На полу';
  const decorLocation =
    product.kind === 'desk'
      ? 'На переднем краю столешницы'
      : product.kind === 'shelf'
        ? 'На полках и сверху'
        : 'На верхней поверхности';

  return (
    <div className="shop-detail-layout">
      <div className="shop-detail-gallery">
        <div className="shop-detail-art">
          <FurniturePreview product={image === product.image ? product : { ...product, image }} />
          {!inline && favorite}
        </div>
        {product.images && product.images.length > 1 && (
          <div className="shop-gallery-thumbs" role="group" aria-label="Изображения товара">
            {product.images.map((image, index) => (
              <button
                type="button"
                key={index}
                aria-label={`Фото ${index + 1}`}
                aria-pressed={imageIndex === index}
                onClick={() => setImageIndex(index)}
              >
                <div aria-hidden="true">
                  <FurniturePreview product={{ ...product, image }} />
                </div>
              </button>
            ))}
          </div>
        )}
        {onInspect && (poster || product.kind === 'collectible') && (
          <button
            type="button"
            className="button secondary"
            aria-haspopup="dialog"
            onClick={() => onInspect(product)}
          >
            <Maximize2 size={16} aria-hidden="true" />
            Рассмотреть ближе
          </button>
        )}
      </div>
      <div className="shop-detail-info">
        <div className="page-heading">
          <div>
            <p className="shop-detail-category">{product.category}</p>
            <h1 id="shop-product-title">{product.name}</h1>
          </div>
        </div>
        {description && <p className="shop-detail-description">{description}</p>}
        <dl className="shop-details-specs">
          <div>
            <dt>Размер</dt>
            <dd>
              {product.w} × {product.h} кл.
            </dd>
          </div>
          <div>
            <dt>Размещение</dt>
            <dd>{placement}</dd>
          </div>
          {decor && (
            <div>
              <dt>{decorLocation}</dt>
              <dd>
                {decor}
                {product.kind === 'shelf' && <small>Высокий декор можно ставить на верх стеллажа.</small>}
              </dd>
            </div>
          )}
          {collection && (
            <div>
              <dt>Коллекция</dt>
              <dd>{collection}</dd>
            </div>
          )}
          {product.game && (
            <div>
              <dt>Игра</dt>
              <dd>{product.game}</dd>
            </div>
          )}
          <div>
            <dt>У тебя</dt>
            <dd>{owned} шт.</dd>
          </div>
        </dl>
        <div className="shop-detail-purchase tabular-nums">
          <span>
            <Coins size={20} aria-hidden="true" />
            {product.oldPrice && <del>{product.oldPrice}</del>}
            {product.price} мон.
          </span>
          {purchase}
          {inline && favorite}
        </div>
      </div>
    </div>
  );
}
