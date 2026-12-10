-- A static, searchable index for the dashboard. No application records are read by this view.
create view public."00_database_guide" with (security_invoker = true) as
select * from (values
  ('Увлечения', 'tinyme_interests', 'entries', 'Фильм, книга, музыка, спорт, творчество или страница дневника на полке участника.', 'Найди owner. В entry открой title, category и caption. entry.shelf ссылается на inventory_items.id, entry.related — на другую запись. shared задаёт публикацию.'),
  ('Увлечения', 'tinyme_interests', 'responses', 'Комментарии, ответы и лайки самой записи на полке.', 'entry = entries.id. liked = true означает лайк записи. Для текста смотри body, для ветки — parent_id, для отметок автора — pinned и authorHeart.'),
  ('Увлечения', 'tinyme_interests', 'comment_likes', 'Лайки отдельных комментариев на полке.', 'comment_id = responses.id. Каждая строка связывает комментарий с поставившим лайк user_id.'),
  ('Увлечения', 'tinyme_interests', 'credits', 'Начисления за действия в сообществе и учёт лимитов наград.', 'По owner найди kind, day и amount. Текущий остаток монет находится в accounts.balance.'),
  ('Уведомления', 'tinyme_interests', 'comment_notifications', 'Кому, от кого и за какой комментарий пришло уведомление.', 'Фильтр recipient. kind принимает reply, like, pin или author_heart. shelf_comment либо review_comment ведёт к комментарию. is_read показывает прочтение.'),
  ('Комната и монеты', 'public', 'accounts', 'Игровой счёт и состояние комнаты каждого пользователя.', 'По user_id найди balance (монеты), active_ms (миллисекунды активности) и appearance (оформление).'),
  ('Комната и монеты', 'public', 'inventory_items', 'Экземпляры вещей владельца и их положение в комнате.', 'По user_id и product_id найди экземпляр id. Пустые x и y означают хранение в инвентаре. Для расстановки смотри x, y, rotation и parent_id.'),
  ('Комната и монеты', 'public', 'wallet_ledger', 'История начислений и списаний монет.', 'По user_id сортируй created_at от новых. delta — изменение со знаком, balance_after — остаток после операции.'),
  ('Комната и монеты', 'public', 'operations', 'Обработанные команды комнаты и их результаты для защиты от повторного выполнения.', 'Для покупки соедини user_id и id с user_id и operation_id из wallet_ledger. В payload смотри productId.'),
  ('Магазин', 'public', 'studio_catalog_state', 'Общий каталог мастерской и опубликованная витрина магазина.', 'scope = editor — редактирование, storefront — продажа. В payload находятся items, categories, collections и settings, включая скидки.'),
  ('Магазин', 'public', 'catalog_items', 'Карточки предметов с постоянными идентификаторами для связей и базовыми ценами.', 'По id найди name, price, category и kind. inventory_items.product_id ссылается сюда. Скидки применяются при покупке.'),
  ('Магазин', 'public', 'shopping_cart', 'Корзина участника в каталоге сообщества.', 'Фильтр user_id. product_id задаёт товар, quantity — количество.'),
  ('Магазин', 'public', 'product_favorites', 'Товары, которые участник отметил как избранные.', 'Фильтр user_id. Название найди в catalog_items по product_id.'),
  ('Подборки', 'public', 'product_selections', 'Название, автор, описание и видимость подборки товаров.', 'По title найди id. is_public определяет публикацию, состав хранится в selection_products.'),
  ('Подборки', 'public', 'selection_products', 'Связь подборки с каждым входящим в неё товаром.', 'selection_id = product_selections.id, product_id = catalog_items.id.'),
  ('Отзывы каталога', 'public', 'product_reviews', 'Оценка и текст отзыва о товаре.', 'Фильтр product_id. rating — оценка, body — текст, user_id — автор.'),
  ('Отзывы каталога', 'public', 'review_likes', 'Лайки отзыва о товаре.', 'review_id = product_reviews.id, user_id — кто поставил лайк.'),
  ('Отзывы каталога', 'public', 'review_comments', 'Обсуждение под отзывом о товаре.', 'review_id = product_reviews.id. parent_id — комментарий, на который ответили. pinned — закреп, authorHeart — сердце автора.'),
  ('Отзывы каталога', 'public', 'review_comment_likes', 'Лайки отдельных комментариев под отзывами.', 'comment_id = review_comments.id, user_id — кто поставил лайк.'),
  ('Профиль и вход', 'public', 'community_profiles', 'Профиль в сообществе, имя, фото, обложка и видимость.', 'Найди name или username и скопируй user_id. is_public управляет публичностью. avatar и cover содержат изображения профиля.'),
  ('Профиль и вход', 'public', 'profile_follows', 'Подписки между участниками.', 'follower_id — кто подписался, following_id — на кого.'),
  ('Профиль и вход', 'auth', 'users', 'Учётная запись Supabase Auth. Её id связывает данные одного пользователя.', 'Открой Authentication → Users. Полный доступ мастерской и список разрешённых разделов определяются полями role и tinyme_studio_sections внутри raw_app_meta_data.'),
  ('Профиль и вход', 'public', 'user_profiles', 'Логин для входа по имени, связанный с учётной записью.', 'username — логин. user_id = auth.users.id. Отображаемое имя участника ищи в community_profiles.'),
  ('Профиль и вход', 'public', 'auth_attempts', 'Служебный учёт попыток входа для ограничения частоты запросов.', 'started_at и attempts описывают текущее окно подсчёта по ключу key.'),
  ('Музыка и настройки', 'public', 'player_saves', 'Сохранения по пользователю и разделу. music — состояние музыкального раздела, preferences — личные настройки.', 'По user_id выбери section и открой value. progress — исторический формат. Текущая полка находится в tinyme_interests.entries.'),
  ('Музыка и настройки', 'public', 'music_tracks', 'Метаданные личных аудиозагрузок.', 'По user_id и title найди status и storage_key. Файл лежит в Storage, бакет myroom-music.'),
  ('Музыка и настройки', 'public', 'music_libraries', 'Плейлисты личной аудиотеки и выбранный плейлист.', 'По user_id открой playlists и selected_playlist.'),
  ('Музыка и настройки', 'public', 'studio_audio_tracks', 'Треки из мастерской, сведения о файлах и публикации.', 'В metadata находятся сведения о треке. object_name указывает на файл в бакете tinyme-studio-audio.'),
  ('Музыка и настройки', 'public', 'studio_audio_layout', 'Состав и порядок плейлистов мастерской.', 'Открой playlists в общей строке настроек.'),
  ('Файлы', 'storage', 'buckets', 'Список хранилищ файлов.', 'Открой Storage. myroom-music содержит личные аудиофайлы, tinyme-studio-audio — аудио мастерской.'),
  ('Файлы', 'storage', 'objects', 'Метаданные загруженных файлов и их пути внутри бакетов.', 'В Storage выбери бакет по bucket_id, затем объект по name. Сопоставь с storage_key или object_name.'),
  ('Мастерская', 'public', 'studio_activity_log', 'Журнал действий в мастерской.', 'actor и actor_id — кто выполнил действие, action — что сделал, at — когда.'),
  ('Мастерская', 'tinyme_studio_private', 'owner', 'Защищённая учётная запись владельца мастерской.', 'user_id = auth.users.id. Полномочия остальных администраторов задаются в метаданных Auth.'),
  ('Прежняя схема', 'public', 'studio_collections_state', 'Прежний формат хранения коллекций мастерской и назначений товаров.', 'Для текущей витрины открой studio_catalog_state → storefront → payload.collections.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_products', 'Товары отдельного модуля features/shop.', 'Текущий магазин комнаты /shop использует studio_catalog_state.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_wallets', 'Баланс отдельного модуля features/shop.', 'Для баланса комнаты открой accounts.balance.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_inventory', 'Покупки отдельного модуля features/shop.', 'Для вещей и расстановки в комнате открой inventory_items.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_cart', 'Корзина отдельного модуля features/shop.', 'Корзина каталога сообщества хранится в shopping_cart.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_favorites', 'Избранное отдельного модуля features/shop.', 'Избранное каталога сообщества хранится в product_favorites.'),
  ('Отдельный модуль магазина', 'public', 'tinyme_admins', 'Администраторы отдельного модуля features/shop.', 'Для прав действующей мастерской смотри auth.users и tinyme_studio_private.owner.')
) as guide("Раздел", "Схема", "Таблица", "Что хранится", "Как найти");

revoke all on public."00_database_guide" from public, anon, authenticated;
comment on view public."00_database_guide" is 'Карта данных TinyMe. Фильтруйте по разделу, схеме или названию таблицы.';

-- Reuse the guide text as PostgreSQL table descriptions. Leave Supabase-managed schemas alone.
do $$
declare r record;
begin
  for r in select * from public."00_database_guide"
    where "Схема" in ('public', 'tinyme_interests', 'tinyme_studio_private')
  loop
    execute format('comment on table %I.%I is %L', r."Схема", r."Таблица", r."Что хранится" || ' ' || r."Как найти");
  end loop;
end;
$$;

comment on column public.accounts.user_id is 'Идентификатор игрока, равен auth.users.id и community_profiles.user_id.';
comment on column public.accounts.balance is 'Текущий остаток монет комнаты. История изменений находится в wallet_ledger.';
comment on column public.accounts.active_ms is 'Накопленное активное время в миллисекундах. Раздели на 60 000, чтобы получить минуты.';
comment on column public.accounts.revision is 'Версия состояния комнаты для согласования изменений с разных устройств.';
comment on column public.accounts.session_id is 'Идентификатор активной игровой сессии. Может быть пустым.';
comment on column public.accounts.last_at is 'Время последнего учтённого сигнала игровой активности.';
comment on column public.accounts.seq is 'Номер сообщения внутри игровой сессии для учёта активности по порядку.';
comment on column public.accounts.balance_revision is 'Версия баланса. Позволяет выбрать более свежее значение при обновлении экрана.';
comment on column public.accounts.layout_version is 'Версия начальной расстановки комнаты.';
comment on column public.accounts.appearance is 'Параметры оформления комнаты в JSON.';
comment on column public.inventory_items.id is 'Идентификатор конкретного экземпляра. Две покупки одной модели имеют разные id.';
comment on column public.inventory_items.product_id is 'Идентификатор модели товара из catalog_items.id.';
comment on column public.inventory_items.product_snapshot is 'Снимок карточки на момент получения, при покупке включает уплаченную цену.';
comment on column public.inventory_items.x is 'Клетка по оси X. У предмета на хранении координаты пустые.';
comment on column public.inventory_items.y is 'Клетка по оси Y. У предмета на мебели координаты локальны относительно основания.';
comment on column public.inventory_items.rotation is 'Поворот в градусах.';
comment on column public.inventory_items.parent_id is 'Экземпляр мебели под предметом, ссылка на inventory_items.id.';
comment on column public.wallet_ledger.delta is 'Изменение количества монет со знаком.';
comment on column public.wallet_ledger.balance_after is 'Остаток монет сразу после операции.';
comment on column public.operations.id is 'Ключ команды. Для покупки совпадает с wallet_ledger.operation_id того же игрока.';
comment on column public.studio_catalog_state.scope is 'editor — версия для мастерской, storefront — опубликованная версия.';
comment on column public.catalog_items.kind is 'Форма, по которой сайт рисует предмет в каталоге и комнате.';
comment on column tinyme_interests.entries.owner is 'Владелец записи об увлечении, идентификатор пользователя.';
comment on column tinyme_interests.entries.entry is 'Карточка в JSON. title — название, medium — вид, caption — заметка, shelf — экземпляр мебели, related — связанная запись.';
comment on column tinyme_interests.entries.shared is 'Владелец поделился записью. Для гостевого просмотра также важна публичность профиля.';
comment on column tinyme_interests.responses.liked is 'true — лайк записи, false — комментарий или ответ на комментарий.';
comment on column tinyme_interests.responses.parent_id is 'Ссылка на исходный комментарий при ответе.';
comment on column tinyme_interests.comment_notifications.recipient is 'Пользователь, который получит уведомление.';
comment on column tinyme_interests.comment_notifications.actor is 'Пользователь, который вызвал уведомление.';
comment on column tinyme_interests.comment_notifications.shelf_comment is 'Комментарий на полке, к которому ведёт уведомление.';
comment on column tinyme_interests.comment_notifications.review_comment is 'Комментарий к отзыву в каталоге, к которому ведёт уведомление.';
