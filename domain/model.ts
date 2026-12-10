import { interestCatalog } from './interest-catalog';
import type { Appearance } from './appearance';
import { validWorkshopImage } from './workshop';
import { furnishStudio } from './studio-layout';
import {gamingCollection,type Game} from './gaming-collection';
export const productKinds = [
  'desk', 'chair', 'bed', 'lamp', 'plant', 'rug', 'shelf', 'art', 'sofa', 'record',
  'armchair', 'coffee-table', 'dresser', 'ottoman', 'vase', 'books', 'collectible',
  'piano', 'aquarium', 'pendulum-clock',
  'bench', 'display-cabinet', 'globe', 'easel',
] as const;
export type Kind = typeof productKinds[number];
export type Product = {
  image?: string;
  id: string;
  name: string;
  category: string;
  price: number;
  w: number;
  h: number;
  kind: Kind;
  color: string;
  surface: "floor" | "rug" | "wall";
  collection?: "quiet-evening" | "gaming";
  game?: Game;
  decorHeight?: number;
};
export const catalog: Product[] = [
  ["desk-oak", "Дубовый стол", "Мебель", 30, 4, 2, "desk", "#bd8854", "floor"],
  [
    "chair-sage",
    "Стул «Шалфей»",
    "Мебель",
    20,
    2,
    2,
    "chair",
    "#82977b",
    "floor",
  ],
  [
    "bed-cloud",
    "Кровать «Облако»",
    "Мебель",
    60,
    4,
    5,
    "bed",
    "#e0c4a2",
    "floor",
  ],
  ["lamp-honey", "Лампа «Мёд»", "Свет", 20, 1, 1, "lamp", "#d9a757", "floor"],
  [
    "plant-monstera",
    "Монстера",
    "Растения",
    10,
    2,
    2,
    "plant",
    "#668962",
    "floor",
  ],
  [
    "rug-sunset",
    "Ковёр «Закат»",
    "Текстиль",
    15,
    6,
    4,
    "rug",
    "#bd795f",
    "rug",
  ],
  [
    "shelf-books",
    "Книжная полка",
    "Мебель",
    45,
    4,
    2,
    "shelf",
    "#b58250",
    "floor",
  ],
  ["art-sun", "Солнечный день", "Декор", 5, 2, 1, "art", "#e8b66f", "wall"],
  ["sofa-moss", "Диван «Мох»", "Мебель", 70, 5, 3, "sofa", "#7f9675", "floor"],
  [
    "record-warm",
    "Проигрыватель",
    "Декор",
    25,
    2,
    2,
    "record",
    "#ad775c",
    "floor",
  ],
  [
    "desk-walnut",
    "Ореховый стол",
    "Мебель",
    40,
    4,
    2,
    "desk",
    "#956947",
    "floor",
  ],
  [
    "chair-clay",
    "Стул «Глина»",
    "Мебель",
    25,
    2,
    2,
    "chair",
    "#be8973",
    "floor",
  ],
  ["bed-sage", "Кровать «Лён»", "Мебель", 80, 4, 5, "bed", "#94a58b", "floor"],
  [
    "lamp-cream",
    "Лампа «Ваниль»",
    "Свет",
    30,
    1,
    1,
    "lamp",
    "#e7d6a7",
    "floor",
  ],
  ["plant-olive", "Олива", "Растения", 20, 2, 2, "plant", "#879565", "floor"],
  [
    "plant-fern",
    "Папоротник",
    "Растения",
    15,
    2,
    2,
    "plant",
    "#588473",
    "floor",
  ],
  ["rug-oat", "Ковёр «Овёс»", "Текстиль", 20, 6, 4, "rug", "#c6b98e", "rug"],
  ["rug-sage", "Ковёр «Сад»", "Текстиль", 25, 5, 3, "rug", "#879f88", "rug"],
  ["art-moon", "Тихая луна", "Декор", 10, 2, 1, "art", "#8c9da0", "wall"],
  [
    "shelf-light",
    "Светлая полка",
    "Мебель",
    55,
    3,
    2,
    "shelf",
    "#d6b88b",
    "floor",
  ],
  ["piano-nocturne", "Пианино «Ноктюрн»", "Мебель", 55, 4, 2, "piano", "#664956", "floor"],
  ["aquarium-lagoon", "Аквариум «Лагуна»", "Декор", 36, 3, 2, "aquarium", "#588e90", "floor"],
  ["clock-pendulum", "Часы «Маятник»", "Декор", 32, 2, 1, "pendulum-clock", "#97704f", "floor"],
  ["bench-willow", "Скамья «Ива»", "Мебель", 26, 4, 2, "bench", "#90a187", "floor"],
  ["cabinet-glass", "Витрина «Вернисаж»", "Мебель", 48, 3, 2, "display-cabinet", "#8e6853", "floor"],
  ["globe-meridian", "Глобус «Меридиан»", "Декор", 24, 2, 2, "globe", "#589493", "floor"],
  ["easel-plein-air", "Мольберт «Пленэр»", "Декор", 30, 2, 2, "easel", "#bb8968", "floor"],
].map(
  ([id, name, category, price, w, h, kind, color, surface]) =>
    ({ id, name, category, price, w, h, kind, color, surface }) as Product,
);
export const eveningCollection: Product[] = [
  { id: "armchair-boucle", name: "Кресло «Букле»", category: "Мебель", price: 45, w: 3, h: 3, kind: "armchair", color: "#d8c8b3", surface: "floor", collection: "quiet-evening" },
  { id: "table-tea", name: "Столик «Чайный час»", category: "Мебель", price: 30, w: 3, h: 2, kind: "coffee-table", color: "#a77e60", surface: "floor", collection: "quiet-evening" },
  { id: "dresser-walnut", name: "Комод «Орех»", category: "Мебель", price: 50, w: 4, h: 2, kind: "dresser", color: "#926c55", surface: "floor", collection: "quiet-evening" },
  { id: "ottoman-knit", name: "Пуф «Карамель»", category: "Мебель", price: 18, w: 2, h: 2, kind: "ottoman", color: "#c49879", surface: "floor", collection: "quiet-evening" },
  { id: "vase-branches", name: "Ваза «Тихий сад»", category: "Декор", price: 12, w: 1, h: 1, kind: "vase", color: "#bec6ae", surface: "floor", collection: "quiet-evening" },
  { id: "lamp-petal", name: "Торшер «Лепесток»", category: "Свет", price: 35, w: 2, h: 2, kind: "lamp", color: "#edcfac", surface: "floor", collection: "quiet-evening" },
];
catalog.push(...eveningCollection);
catalog.push(...gamingCollection);
catalog.push(...interestCatalog);
catalog.push(
  {id:'books-stories',name:'Книги «Истории»',category:'Декор',price:8,w:1,h:1,kind:'books',color:'#8fa6a0',surface:'floor',collection:'quiet-evening'},
  {id:'lamp-table',name:'Лампа «Искра»',category:'Свет',price:22,w:1,h:1,kind:'lamp',color:'#e4c392',surface:'floor',collection:'quiet-evening'},
  {id:'plant-succulent',name:'Суккулент «Росток»',category:'Растения',price:10,w:1,h:1,kind:'plant',color:'#bfa18e',surface:'floor',collection:'quiet-evening'},
  {id:'vase-mini',name:'Ваза «Капля»',category:'Декор',price:9,w:1,h:1,kind:'vase',color:'#9caec0',surface:'floor',collection:'quiet-evening'},
);
export type Item = {
  /** A purchased local workshop item keeps its definition across catalogue edits. */
  workshopProduct?: Product;
  id: string;
  productId: string;
  x: number | null;
  y: number | null;
  rotation: number;
  on: boolean;
  color?: string | null;
  /** Coordinates and rotation are local to the supporting furniture when set. */
  parentId?: string | null;
  supportLevel?: number;
  /** Height of the bottom edge above the floor for wall-mounted items. */
  wallHeight?: number;
  /** Wall coordinates start at the shared inside corner. */
  wallSide?: WallSide;
};
export type WallSide = 'left' | 'right';
export type Placement = {x:number;y:number;rotation:number;parentId?:string|null;supportLevel?:number;wallHeight?:number;wallSide?:WallSide};
export const roomWallHeight = 245;
export const wallArtDepth = .21;
export const wallWidth = { left: 16, right: 24 } as const;
export function wallArtBounds(product: Product, side: WallSide = 'right') {
  const height = product.game ? 80 : 55;
  return { height, defaultHeight: product.game ? 100 : 120, maxX: wallWidth[side] - product.w, maxHeight: roomWallHeight - height };
}

export function wallPlacement(product: Product, x: number, height?: number, side: WallSide = 'right'): Placement & { wallHeight: number; wallSide: WallSide } {
  const wallSide = side === 'left' ? 'left' : 'right';
  const bounds = wallArtBounds(product, wallSide);
  return {
    x: Math.max(0, Math.min(bounds.maxX, x)),
    y: 0, rotation: 0, parentId: null, supportLevel: 0, wallSide,
    wallHeight: height !== undefined && Number.isFinite(height) ? Math.max(0, Math.min(bounds.maxHeight, height)) : bounds.defaultHeight,
  };
}
type WallObstacle = { x: number; z: number; right: number; top: number };
// Projected clearances at the frame face, including the depth of shelves and curtains.
const fixedWallObstacles: Record<WallSide, WallObstacle[]> = {
  left: [
    { x: 1.5, z: 110, right: 8.65, top: 175 }, // Lower bookshelf
    { x: 1.5, z: 167, right: 8.65, top: 232 }, // Upper bookshelf
    { x: 8.98, z: 154, right: 11, top: 220 }, // Clock
    { x: 11.05, z: 91, right: 14.45, top: 173 }, // Built-in picture
  ],
  right: [{ x: 12.15, z: 17.5, right: 23.15, top: 223 }], // Window, sill and curtains
};
export function wallObstacles(items: Item[], itemId: string, side: WallSide): WallObstacle[] {
  const obstacles = [...fixedWallObstacles[side]];
  for (const other of items) {
    if (other.id === itemId || other.x === null || other.y === null) continue;
    const product = productOf(other);
    if (product.surface !== 'wall') continue;
    const mount = wallPlacement(product, other.x, other.wallHeight, other.wallSide);
    if (mount.wallSide !== side && mount.x >= wallArtDepth) continue;
    obstacles.push({
      x: mount.wallSide === side ? mount.x : 0,
      right: mount.wallSide === side ? mount.x + product.w : wallArtDepth,
      z: mount.wallHeight,
      top: mount.wallHeight + wallArtBounds(product, mount.wallSide).height,
    });
  }
  return obstacles;
}
export const deskSurfaceHeight = 65;
export function supportSurfaces(p:Product) {
  if(p.kind==='shelf')return [9,42,76,110].map((height,level)=>({level,height,w:p.w-1,h:1,offsetX:.5,offsetY:1,clearance:[29,30,30,Infinity][level],label:level===3?'Верх стеллажа':`Полка ${level+1} ${level===0?'· нижняя':level===2?'· верхняя':'· средняя'}`}));
  if(p.kind==='desk')return [{level:0,height:deskSurfaceHeight,w:p.w,h:1,offsetX:0,offsetY:p.h-1,clearance:Infinity,label:'Передний край столешницы'}];
  const height=p.kind==='coffee-table'?31:p.kind==='dresser'?63:0;
  return height?[{level:0,height,w:p.w,h:p.h,offsetX:0,offsetY:0,clearance:Infinity,label:'Столешница'}]:[];
}
export const tabletopHeight = (p:Product) => supportSurfaces(p)[0]?.height??0;
export const canPlaceOnTop = (p:Product) => p.kind==='collectible' || ['vase-branches','books-stories','lamp-table','plant-succulent','vase-mini'].includes(p.id);
export const decorHeight = (p:Product) => p.decorHeight ?? ({'vase-branches':72,'books-stories':12,'lamp-table':42,'plant-succulent':26,'vase-mini':24}[p.id]??Infinity);
export type WorldItem = Item & {elevation:number};
export function resolveItems(items:Item[]):WorldItem[] {
  return items.map(item=>{
    const product = productOf(item);
    if(product.surface==='wall' && item.x!==null && item.y!==null) {
      const mount = wallPlacement(product, item.x, item.wallHeight, item.wallSide);
      return {...item, ...mount, elevation: mount.wallHeight};
    }
    if(!item.parentId)return {...item,elevation:0};
    const parent=items.find(p=>p.id===item.parentId);
    if(!parent||parent.parentId||parent.x===null||parent.y===null||item.x===null||item.y===null)return {...item,x:null,y:null,elevation:0};
    const p=productOf(parent),surface=supportSurfaces(p)[item.supportLevel??0];
    if(!surface)return {...item,x:null,y:null,elevation:0};
    const d=dimensions(productOf(item),item.rotation),x=item.x+surface.offsetX,y=item.y+surface.offsetY;
    const [a,b]=parent.rotation===90?[p.h-y-d.h,x]:parent.rotation===180?[p.w-x-d.w,p.h-y-d.h]:parent.rotation===270?[y,p.w-x-d.w]:[x,y];
    return {...item,x:parent.x+a,y:parent.y+b,rotation:(item.rotation+parent.rotation)%360,elevation:surface.height};
  });
}
export function localPoint(parent:Item,x:number,y:number):[number,number] {
  const p=productOf(parent),a=x-parent.x!,b=y-parent.y!;
  return parent.rotation===90?[b,p.h-a]:parent.rotation===180?[p.w-a,p.h-b]:parent.rotation===270?[p.w-b,a]:[a,b];
}
export function removeItem(items:Item[],id:string):Item[] {
  return items.map(i=>i.id===id||i.parentId===id?{...i,x:null,y:null,parentId:null,supportLevel:0}:i);
}
export type RoomData = {
  version: 1;
  layoutVersion?: number;
  appearance?: Appearance;
  interestCredits?: number;
  balanceRevision?: number;
  revision: number;
  activeMs: number;
  balance: number;
  items: Item[];
};
export function readSavedRoom(raw: string | null): RoomData {
  if (raw) {
    try {
      const room = JSON.parse(raw);
      if (room?.version === 1 && Array.isArray(room.items)) return furnishStudio(room);
    } catch {
      // Invalid device saves use the same initial layout in both views.
    }
  }
  return initialRoom();
}
export function initialRoom(): RoomData {
  return furnishStudio({
    version: 1,
    revision: 0,
    activeMs: 0,
    balance: 0,
    items: [
      {
        id: "starter-desk",
        productId: "desk-oak",
        x: 7,
        y: 4,
        rotation: 0,
        on: false,
      },
      {
        id: "starter-chair",
        productId: "chair-sage",
        x: 8,
        y: 7,
        rotation: 0,
        on: false,
      },
      {
        id: "starter-plant",
        productId: "plant-monstera",
        x: 17,
        y: 3,
        rotation: 0,
        on: false,
      },
    ],
  });
}
export function validProductId(id: string) {
  return /^[A-Za-z0-9][A-Za-z0-9:_-]{0,149}$/.test(id);
}
export function productOf(item: Item) {
  const custom = item.workshopProduct;
  if (custom && custom.id === item.productId && validProductId(custom.id)
    && typeof custom.name === 'string' && custom.name.length <= 100 && typeof custom.category === 'string'
    && Number.isInteger(custom.w) && custom.w >= 1 && custom.w <= 12 && Number.isInteger(custom.h) && custom.h >= 1 && custom.h <= 8
    && Number.isInteger(custom.price) && custom.price >= 0 && custom.price <= 1000000
    && productKinds.includes(custom.kind)
    && ['floor','wall','rug'].includes(custom.surface) && /^#[0-9a-f]{6}$/i.test(custom.color)
    && (custom.image === undefined || validWorkshopImage(custom.image))) return custom;
  const p = catalog.find((p) => p.id === item.productId);
  if (!p) throw Error("Неизвестная мебель");
  return p;
}
export function dimensions(p: Product, rotation: number) {
  return p.surface==='wall' || rotation % 180 === 0 ? { w: p.w, h: p.h } : { w: p.h, h: p.w };
}
export function placementError(
  items: Item[],
  item: Item,
  x: number,
  y: number,
  rotation: number,
  parentId: string | null = item.parentId ?? null,
  supportLevel: number = item.supportLevel ?? 0,
  wallHeight: number | undefined = item.wallHeight,
  wallSide: WallSide = item.wallSide ?? 'right',
): string | null {
  const p = productOf(item);
  if (p.surface === 'wall') {
    if (rotation !== 0) return "Настенный предмет должен прилегать к стене";
    if (y !== 0 || parentId || supportLevel !== 0 || (wallSide !== 'left' && wallSide !== 'right')) return "Выберите место на стене";
    const bounds = wallArtBounds(p, wallSide);
    const z = wallHeight ?? bounds.defaultHeight;
    if (!Number.isFinite(x) || !Number.isFinite(z) || x < 0 || x > bounds.maxX || z < 0 || z > bounds.maxHeight)
      return "Предмет выходит за границы стены";
    const overlapping = wallObstacles(items, item.id, wallSide).some(obstacle =>
      x < obstacle.right && obstacle.x < x + p.w && z < obstacle.top && obstacle.z < z + bounds.height);
    return overlapping ? "Это место на стене уже занято" : null;
  }
  const { w, h } = dimensions(p, rotation);
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    ![0, 90, 180, 270].includes(rotation)
  )
    return "Выберите клетку и допустимый поворот";
  const parent=parentId?items.find(i=>i.id===parentId):undefined;
  if(parentId && (!canPlaceOnTop(p)||!parent||parent.id===item.id||parent.parentId||parent.x===null||parent.y===null||!tabletopHeight(productOf(parent))))
    return "Выберите стол, комод или стеллаж в комнате";
  const surface=parent?supportSurfaces(productOf(parent))[supportLevel]:undefined;
  if(!Number.isInteger(supportLevel)||(!parent&&supportLevel!==0)||(parent&&!surface))return "Выберите допустимый ярус";
  if(surface&&decorHeight(p)>surface.clearance)return "Вещь слишком высокая для этого яруса. Выберите верх стеллажа";
  const bounds=surface??{w:24,h:16};
  if (x < 0 || y < 0 || x + w > bounds.w || y + h > bounds.h)
    return parent ? "Предмет не помещается на поверхности" : "Предмет выходит за границы комнаты";
  if (
    items.some((o) => {
      if (o.id === item.id || o.x === null || o.y === null) return false;
      if((o.parentId??null)!==parentId)return false;
      if(parentId&&(o.supportLevel??0)!==supportLevel)return false;
      const q = productOf(o);
      if (q.surface !== p.surface) return false;
      const d = dimensions(q, o.rotation);
      return x < o.x + d.w && x + w > o.x && y < o.y + d.h && y + h > o.y;
    })
  )
    return "Здесь уже стоит другой предмет";
  return null;
}
export function accrue(state: RoomData, delta: number): RoomData {
  return { ...state, activeMs: state.activeMs + Math.max(0, Math.floor(delta)) };
}
export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0")}:${Math.floor((seconds / 60) % 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
export function listenThreshold(duration: number) {
  return Math.min(30, duration / 2);
}

export function mergeRoom(current: RoomData, incoming: RoomData): RoomData {
  const newer =
    (current.balanceRevision ?? 0) > (incoming.balanceRevision ?? 0);
  return {
    ...incoming,
    activeMs: Math.max(current.activeMs, incoming.activeMs),
    balance: newer ? current.balance : incoming.balance,
    balanceRevision: Math.max(
      current.balanceRevision ?? 0,
      incoming.balanceRevision ?? 0,
    ),
  };
}
