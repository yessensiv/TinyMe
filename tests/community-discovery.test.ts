import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommunityAction, filterProducts, initialCommunity } from '../domain/community';
import { catalogHref, productFilters, readCatalogFilters, selectionCopy, selectionTemplates } from '../domain/community-discovery';
test('a catalog URL restores combined filters after a product visit and handles invalid shared parameters', () => {
    const filters = { query: 'стол & уют', category: 'Мебель', collection: 'Тихий вечер', max: '80', minRating: 4, sort: 'price-desc' };
    const url = catalogHref(filters);
    assert.deepEqual(readCatalogFilters(new URL(url, 'http://localhost').searchParams), filters);
    const invalid = readCatalogFilters(new URLSearchParams('max=-4&rating=99&sort=anything'));
    assert.equal(invalid.max, '');
    assert.equal(invalid.minRating, 0);
    assert.equal(invalid.sort, 'name');
    assert.equal(readCatalogFilters(new URLSearchParams('max=Infinity')).max, '');
    assert.equal(readCatalogFilters(new URLSearchParams('max=2000000')).max, '1000000');
    const state = initialCommunity();
    const affordable = readCatalogFilters(new URLSearchParams('category=Мебель&max=30'));
    assert.ok(filterProducts(state, productFilters(affordable)).every(p => p.category === 'Мебель' && p.price <= 30));
    assert.ok(filterProducts(state, productFilters(affordable)).length > 0);
});
test('copying a public selection creates a private selection owned by the recipient and skips unavailable products', () => {
    const state = initialCommunity();
    state.products.find(p => p.id === 'lamp-honey')!.archived = true;
    const original = { id: 'original', userId: 'alice', title: 'Уют', description: 'Идея', public: true,
        productIds: ['desk-oak', 'lamp-honey', 'missing', 'desk-oak'] };
    state.selections.push(original);
    const copy = selectionCopy(original, 'bob', 'copy', state);
    const saved = applyCommunityAction(state, { id: 'bob', name: 'Боб', admin: false }, { type: 'selection', selection: copy });
    assert.deepEqual(copy.productIds, ['desk-oak']);
    assert.equal(copy.public, false);
    assert.equal(copy.userId, 'bob');
    assert.deepEqual(saved.selections.find(s => s.id === 'original'), original);
    assert.equal(saved.selections.find(s => s.id === 'copy')?.userId, 'bob');
    assert.equal(state.selections.length, 1);
});
test('starter templates use available catalog products and can be saved through the existing action', () => {
    const state = initialCommunity();
    for (const template of selectionTemplates(state.products)) {
        assert.ok(template.productIds.length > 0);
        const saved = applyCommunityAction(state, { id: 'alice', name: 'Алиса', admin: false }, {
            type: 'selection', selection: { ...template, id: template.title, userId: 'alice', public: false },
        });
        assert.equal(saved.selections.length, 1);
        assert.equal(saved.selections[0].public, false);
    }
    assert.deepEqual(selectionTemplates([]), []);
});
