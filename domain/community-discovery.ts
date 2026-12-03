import type { CommunityState, ProductFilters, Selection, ShopProduct } from './community';
export type CatalogFilters = {
    query: string;
    category: string;
    collection: string;
    max: string;
    minRating: number;
    sort: string;
};
export const emptyCatalogFilters: CatalogFilters = { query: '', category: '', collection: '', max: '', minRating: 0, sort: 'name' };
export function readCatalogFilters(params: URLSearchParams): CatalogFilters {
    const max = params.get('max') ?? '';
    return {
        query: (params.get('q') ?? '').slice(0, 200), category: (params.get('category') ?? '').slice(0, 60),
        collection: (params.get('collection') ?? '').slice(0, 100),
        max: max !== '' && Number.isFinite(Number(max)) && Number(max) >= 0 ? String(Math.min(1000000, Number(max))) : '',
        minRating: [3, 4].includes(Number(params.get('rating'))) ? Number(params.get('rating')) : 0,
        sort: ['name', 'price-asc', 'price-desc', 'rating'].includes(params.get('sort') ?? '') ? params.get('sort')! : 'name',
    };
}
export function catalogHref(filters: CatalogFilters) {
    const params = new URLSearchParams();
    if (filters.query)
        params.set('q', filters.query);
    if (filters.category)
        params.set('category', filters.category);
    if (filters.collection)
        params.set('collection', filters.collection);
    if (filters.max !== '')
        params.set('max', filters.max);
    if (filters.minRating)
        params.set('rating', String(filters.minRating));
    if (filters.sort !== 'name')
        params.set('sort', filters.sort);
    return `/catalog${params.size ? `?${params}` : ''}`;
}
export function productFilters(filters: CatalogFilters): ProductFilters {
    return { ...filters, max: filters.max === '' ? undefined : Number(filters.max) };
}
export function selectionProducts(state: Pick<CommunityState, 'products'>, ids: string[]): ShopProduct[] {
    return [...new Set(ids)].flatMap(id => {
        const product = state.products.find(p => p.id === id && !p.archived);
        return product ? [product] : [];
    });
}
export function selectionCopy(selection: Selection, userId: string, id: string, state: Pick<CommunityState, 'products'>): Selection {
    return { ...selection, id, userId, title: `${selection.title.slice(0, 90)} · копия`, public: false,
        productIds: selectionProducts(state, selection.productIds).map(p => p.id) };
}
export function selectionTemplates(products: ShopProduct[]) {
    return [
        { title: 'Рабочий уголок', description: 'Место для спокойной работы и маленьких открытий.', kinds: ['desk', 'chair', 'lamp'] },
        { title: 'Тихий вечер', description: 'Мягкий свет, любимое кресло и немного зелени.', kinds: ['armchair', 'lamp', 'plant'] },
        { title: 'Любимые находки', description: 'Предметы с характером для твоей личной коллекции.', kinds: ['collectible', 'art', 'shelf'] },
    ].map(template => ({ ...template, productIds: template.kinds.flatMap(kind => {
            const product = products.find(p => !p.archived && p.kind === kind);
            return product ? [product.id] : [];
        }) })).filter(template => template.productIds.length > 0);
}
