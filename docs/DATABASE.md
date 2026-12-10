# Где TinyMe хранит данные

[Открыть карту базы TinyMe Fresh в Supabase](https://supabase.com/dashboard/project/jjizcqsojsgtkbltcxtf/editor/18591?schema=public). В другом экземпляре проекта открой **Table Editor → public → 00_database_guide**. В столбце **Раздел** выбери, например, **Увлечения**. В каждой строке указаны схема, таблица, назначение и поле для поиска. Чтобы перейти из карты к записям, выбери указанную схему над списком таблиц слева и введи название таблицы в поиск.

## Что показать преподавателю за три минуты

1. **Найди свой профиль.** В `public.community_profiles` отфильтруй `username` по своему нику или `name` по отображаемому имени. Скопируй `user_id`. Это идентификатор игрока, общий для профиля, кошелька и инвентаря. В полке он называется `owner`, в уведомлениях получатель называется `recipient`.
2. **Покажи увлечение.** На сайте добавь на полку запись с узнаваемым названием, например любимую книгу. В схеме `tinyme_interests` открой `entries`, отфильтруй по `owner` и обнови таблицу. Раскрой `entry`: в `title` будет название книги, в `category` — «Игры и книги», в `medium` — «Книга», в `caption` — твоя заметка. Страницы дневника хранятся здесь же. Если привязал запись к мебели, значение `entry.shelf` совпадёт с `inventory_items.id`. Связь между двумя записями для карты хранится в `entry.related`. Для показа гостю важны два поля — `entries.shared` и `community_profiles.is_public`.
3. **Проследи покупку.** Найди в `public.catalog_items` модель по `name` и скопируй её `id`. Сравни баланс своего аккаунта до и после покупки в `public.accounts.balance`. В `public.wallet_ledger` последняя покупка даст отрицательное `delta` и остаток `balance_after`. Магазин берёт опубликованную карточку из `studio_catalog_state`, строка `storefront`, и учитывает действующие скидки. Уплаченную цену можно показать в `inventory_items.product_snapshot.price`.
4. **Поставь покупку в комнату.** В `public.inventory_items` используй два фильтра — свой `user_id` и `product_id` модели. До размещения у нового экземпляра пустые `x` и `y`. Поставь вещь, поверни её и обнови таблицу: у той же строки появятся координаты и угол `rotation`. При повторной покупке той же модели у двух экземпляров общий `product_id`, но разные `id`.

## Частые вопросы

| Вопрос | Где показать |
|---|---|
| Кто ответил или поставил лайк на полке? | `tinyme_interests.responses`: `entry` указывает на запись, `author` — на участника. У ответа на комментарий заполнен `parent_id`. Лайки конкретного комментария лежат в `tinyme_interests.comment_likes`. |
| Кто закрепил комментарий или поставил сердце автора? | На полке открой `responses`, в обсуждении отзыва о товаре — `public.review_comments`. Отметки называются `pinned` и `authorHeart`. В `tinyme_interests.comment_notifications` найди получателя, `actor` и тип `pin` или `author_heart`. Поле `shelf_comment` или `review_comment` указывает на нужный комментарий. |
| Почему дали монеты за действие в сообществе? | В `tinyme_interests.credits` видны `kind`, `day` и `amount`. Изменение баланса ищи в `public.wallet_ledger`, текущую сумму — в `public.accounts`. |
| Где подборка товаров и чем она отличается от полки? | Название и видимость подборки — `public.product_selections`, список товаров — `public.selection_products`. Личные записи о книгах, фильмах и других увлечениях — `tinyme_interests.entries`. |
| Почему встречаются два кошелька и два инвентаря? | Действующий магазин комнаты `/shop` использует `accounts`, `wallet_ledger` и `inventory_items`. Таблицы `tinyme_wallets` и `tinyme_inventory` относятся к отдельному модулю `features/shop`. |
| Что означает `progress`? | Это историческое значение раздела сохранений. В действующем интерфейсе вкладка называется **«Увлечения»**. Для показа полки открывай `tinyme_interests.entries`. |
| Где файл музыки и где название? | Личные файлы — в **Storage → myroom-music**, название и путь — в `public.music_tracks`. Для музыки мастерской используются **tinyme-studio-audio** и `public.studio_audio_tracks`. Аватар и обложка профиля хранятся прямо в `community_profiles.avatar` и `cover`. |
| Где регистрация и права мастерской? | Аккаунт — **Authentication → Users**, логин — `public.user_profiles`, публичное имя — `public.community_profiles`. Права мастерской задаются в `auth.users.raw_app_meta_data`, защищённый владелец указан в `tinyme_studio_private.owner`. |
| Что означают цифры в `accounts`? | `balance` — монеты, `active_ms` — время активности в миллисекундах. `revision` и `balance_revision` помогают согласовать изменения комнаты и кошелька, `seq` задаёт порядок сообщений игровой сессии. |

## Три запроса для SQL Editor

В каждом запросе замени `мой_ник` на **username из community_profiles** своего демонстрационного профиля. Если публичный ник пуст, замени условие `p.username = 'мой_ник'` на `p.user_id = 'UUID своего профиля'`. Все запросы только читают данные.

**Где стоят мои вещи и сколько стоила покупка**

```sql
select i.id as "Экземпляр", c.name as "Модель",
       case when i.x is null then 'В инвентаре' else 'В комнате' end as "Где",
       i.x, i.y, i.rotation as "Поворот", i.product_snapshot->>'price' as "Цена при получении"
from public.inventory_items i
join public.catalog_items c on c.id = i.product_id
join public.community_profiles p on p.user_id = i.user_id
where p.username = 'мой_ник'
order by c.name, i.id;
```

**Какой товар списал монеты**

```sql
select w.created_at as "Когда", o.payload->>'productId' as "Товар",
       w.delta as "Изменение", w.balance_after as "Остаток"
from public.wallet_ledger w
join public.operations o on o.user_id = w.user_id and o.id = w.operation_id
join public.community_profiles p on p.user_id = w.user_id
where p.username = 'мой_ник' and o.kind = 'purchase'
order by w.created_at desc;
```

**Какая запись об увлечении связана с какой вещью**

```sql
select e.entry->>'title' as "Запись", e.entry->>'category' as "Увлечение",
       e.entry->>'medium' as "Вид", c.name as "Предмет в комнате",
       e.shared as "Открыта для публикации"
from tinyme_interests.entries e
join public.community_profiles p on p.user_id = e.owner
left join public.inventory_items i on i.id::text = e.entry->>'shelf' and i.user_id = e.owner
left join public.catalog_items c on c.id = i.product_id
where p.username = 'мой_ник'
order by e.created desc;
```
