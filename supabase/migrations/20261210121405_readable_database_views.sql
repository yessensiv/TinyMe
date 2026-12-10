-- Read-only dashboard reports. Source records and application APIs stay unchanged.
create view public."01_users" with (security_invoker=true) as
select coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Имя",nullif(p.username,'') as "Ник профиля",
case u.role when 'admin' then 'Администратор' when 'user' then 'Пользователь' else u.role end as "Роль",
case when p.is_public then 'Открытый' else 'Закрытый' end as "Профиль",
a.balance as "Монеты",round(a.active_ms/60000.0,1) as "Активных минут",
(select count(*) from public.inventory_items i where i.user_id=u.user_id) as "Вещей",
(select count(*) from public.product_selections s where s.user_id=u.user_id) as "Подборок",
(select count(*) from public.product_reviews r where r.user_id=u.user_id) as "Отзывов",
u.username as "Технический логин",u.user_id as "ID пользователя"
from public.user_profiles u left join public.community_profiles p on p.user_id=u.user_id
left join public.accounts a on a.user_id=u.user_id;

create view public."02_wallet_history" with (security_invoker=true) as
select w.created_at at time zone 'Asia/Qyzylorda' as "Дата (UTC+5)",
coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Пользователь",
coalesce(case o.kind when 'activity' then 'Время в комнате' when 'purchase' then 'Покупка вещи' when 'place' then 'Размещение вещи' when 'remove' then 'Убрать вещь в инвентарь' when 'rotate' then 'Поворот вещи' when 'appearance' then 'Оформление комнаты' when 'music-prize' then 'Награда за музыку' when 'sell' then 'Продажа вещи' when 'refund' then 'Возврат монет' else o.kind end,case when w.delta>0 then 'Начисление монет' else 'Списание монет' end) as "Причина",
w.delta as "Изменение монет",w.balance_after as "Баланс после",
coalesce(c.name,o.payload->>'productId',o.payload->>'product_id') as "Вещь",
o.kind as "Код операции",w.user_id as "ID пользователя",w.operation_id as "ID операции",w.id as "ID записи"
from public.wallet_ledger w
left join public.user_profiles u on u.user_id=w.user_id
left join public.community_profiles p on p.user_id=w.user_id
left join public.operations o on o.user_id=w.user_id and o.id=w.operation_id
left join public.catalog_items c on c.id=coalesce(o.payload->>'productId',o.payload->>'product_id')
order by w.created_at desc,w.id;

create view public."03_inventory" with (security_invoker=true) as
select coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Владелец",
coalesce(i.product_snapshot->>'name',c.name,i.product_id) as "Вещь",
case when i.x is null then 'В инвентаре' else 'В комнате' end as "Где находится",
c.category as "Категория",i.x as "Координата X",i.y as "Координата Y",
i.rotation as "Поворот",i.product_snapshot->>'price' as "Цена в сохранённой карточке",
i.product_id as "Код товара",i.user_id as "ID пользователя",i.id as "ID экземпляра",i.parent_id as "ID опоры"
from public.inventory_items i
left join public.user_profiles u on u.user_id=i.user_id
left join public.community_profiles p on p.user_id=i.user_id
left join public.catalog_items c on c.id=i.product_id;

create view public."04_catalog" with (security_invoker=true) as
select c.name as "Вещь",c.category as "Категория",c.price as "Цена, монеты",
c.w as "Ширина, клеток",c.h as "Глубина, клеток",
case when c.archived then 'Архив' else 'Активен в игровом каталоге' end as "Состояние",
c.description as "Описание",
(select count(*) from public.inventory_items i where i.product_id=c.id) as "Экземпляров у игроков",
c.kind as "Модель для отрисовки",c.id as "Код товара"
from public.catalog_items c;

create view public."05_reviews" with (security_invoker=true) as
select r.created_at at time zone 'Asia/Qyzylorda' as "Дата (UTC+5)",
coalesce(nullif(p.name,''),nullif(p.username,''),coalesce(r.author_name,u.username),'Без имени') as "Автор",
coalesce(c.name,r.product_id) as "Вещь",r.rating as "Оценка из 5",r.body as "Отзыв",
r.product_id as "Код товара",r.user_id as "ID пользователя",r.id as "ID отзыва"
from public.product_reviews r
left join public.user_profiles u on u.user_id=r.user_id
left join public.community_profiles p on p.user_id=r.user_id
left join public.catalog_items c on c.id=r.product_id;

create view public."06_selections" with (security_invoker=true) as
select s.title as "Подборка",coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Автор",s.description as "Описание",
case when s.is_public then 'Публичная' else 'Личная' end as "Видимость",
(select count(*) from public.selection_products sp where sp.selection_id=s.id) as "Вещей",
(select string_agg(coalesce(c.name,sp.product_id),', ' order by coalesce(c.name,sp.product_id))
 from public.selection_products sp left join public.catalog_items c on c.id=sp.product_id where sp.selection_id=s.id) as "Состав",
s.user_id as "ID пользователя",s.id as "ID подборки"
from public.product_selections s
left join public.user_profiles u on u.user_id=s.user_id
left join public.community_profiles p on p.user_id=s.user_id;

create view public."07_cart" with (security_invoker=true) as
select coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Пользователь",coalesce(c.name,s.product_id) as "Вещь",
s.quantity as "Количество",s.user_id as "ID пользователя",s.product_id as "Код товара"
from public.shopping_cart s
left join public.user_profiles u on u.user_id=s.user_id
left join public.community_profiles p on p.user_id=s.user_id
left join public.catalog_items c on c.id=s.product_id;

create view public."08_favorites" with (security_invoker=true) as
select coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Пользователь",coalesce(c.name,s.product_id) as "Вещь",
s.user_id as "ID пользователя",s.product_id as "Код товара"
from public.product_favorites s
left join public.user_profiles u on u.user_id=s.user_id
left join public.community_profiles p on p.user_id=s.user_id
left join public.catalog_items c on c.id=s.product_id;

create view public."09_operations" with (security_invoker=true) as
select o.created_at at time zone 'Asia/Qyzylorda' as "Дата (UTC+5)",
coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Пользователь",case o.kind when 'activity' then 'Время в комнате' when 'purchase' then 'Покупка вещи' when 'place' then 'Размещение вещи' when 'remove' then 'Убрать вещь в инвентарь' when 'rotate' then 'Поворот вещи' when 'appearance' then 'Оформление комнаты' when 'music-prize' then 'Награда за музыку' when 'sell' then 'Продажа вещи' when 'refund' then 'Возврат монет' else o.kind end as "Действие",o.kind as "Код действия",
o.payload as "Параметры",o.result as "Результат",o.user_id as "ID пользователя",o.id as "ID операции"
from public.operations o
left join public.user_profiles u on u.user_id=o.user_id
left join public.community_profiles p on p.user_id=o.user_id
order by o.created_at desc,o.id;

create view public."10_interests" with (security_invoker=true) as
select coalesce(nullif(p.name,''),nullif(p.username,''),u.username,'Без имени') as "Автор",e.entry->>'title' as "Название",
e.entry->>'category' as "Увлечение",e.entry->>'medium' as "Формат",e.entry->>'caption' as "Заметка",
case when e.shared then 'Опубликовано автором' else 'Личная запись' end as "Публикация записи",
case when p.is_public then 'Открытый' else 'Закрытый' end as "Профиль автора",
e.created at time zone 'Asia/Qyzylorda' as "Дата (UTC+5)",e.owner as "ID пользователя",e.id as "ID записи"
from tinyme_interests.entries e
left join public.user_profiles u on u.user_id=e.owner
left join public.community_profiles p on p.user_id=e.owner;

create view public."11_comments" with (security_invoker=true) as
select r.created at time zone 'Asia/Qyzylorda' as "Дата (UTC+5)",
coalesce(nullif(p.name,''),nullif(p.username,''),coalesce(r.name,u.username),'Без имени') as "Автор",
e.entry->>'title' as "Запись",case when r.liked then 'Лайк записи' when r.parent_id is not null then 'Ответ на комментарий' else 'Комментарий' end as "Тип",
r.body as "Текст",r.pinned as "Закреплён",r."authorHeart" as "Отметка автора",
r.author as "ID пользователя",r.entry as "ID записи",r.id as "ID комментария",r.parent_id as "ID исходного комментария"
from tinyme_interests.responses r
left join tinyme_interests.entries e on e.id=r.entry
left join public.user_profiles u on u.user_id=r.author
left join public.community_profiles p on p.user_id=r.author;

revoke all on public."01_users" from public, anon, authenticated;
comment on view public."01_users" is 'Пользователи: имя, роль, монеты, вещи и технический логин. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."02_wallet_history" from public, anon, authenticated;
comment on view public."02_wallet_history" is 'История монет: имя пользователя, причина начисления или списания, остаток. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."03_inventory" from public, anon, authenticated;
comment on view public."03_inventory" is 'Вещи игроков с именами владельцев и расположением. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."04_catalog" from public, anon, authenticated;
comment on view public."04_catalog" is 'Игровой каталог; публикация магазина управляется отдельно в studio_catalog_state. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."05_reviews" from public, anon, authenticated;
comment on view public."05_reviews" is 'Отзывы с именами авторов, названиями товаров и оценками. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."06_selections" from public, anon, authenticated;
comment on view public."06_selections" is 'Подборки пользователей и их состав. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."07_cart" from public, anon, authenticated;
comment on view public."07_cart" is 'Корзины каталога сообщества. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."08_favorites" from public, anon, authenticated;
comment on view public."08_favorites" is 'Избранные товары каталога сообщества. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."09_operations" from public, anon, authenticated;
comment on view public."09_operations" is 'Журнал действий пользователей с пояснениями. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."10_interests" from public, anon, authenticated;
comment on view public."10_interests" is 'Записи увлечений, владельцы и публикация. Только для просмотра в панели базы; доступ приложению не предоставляется.';

revoke all on public."11_comments" from public, anon, authenticated;
comment on view public."11_comments" is 'Комментарии, ответы и лайки записей увлечений. Только для просмотра в панели базы; доступ приложению не предоставляется.';

comment on column public.user_profiles.username is 'Технический логин входа. Автоматическое значение u_... нормально; отображаемое имя — community_profiles.name.';
comment on column public.wallet_ledger.user_id is 'Владелец записи. Для просмотра с именем откройте 02_wallet_history.';
comment on column public.wallet_ledger.operation_id is 'Связь с operations.id того же пользователя. Для понятного действия откройте 02_wallet_history.';
