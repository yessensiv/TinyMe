export type ProfileDetails = { avatar?: string; cover?: string; username?: string; location?: string; website?: string; status?: string };
export const profileImageLimits = { avatar: 90000, cover: 260000 } as const;
export function validProfileImage(value: unknown, kind: keyof typeof profileImageLimits): value is string {
  return typeof value==='string' && (value==='' || value.length<=profileImageLimits[kind] && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
}
export function normalizeProfileDetails(details: ProfileDetails): ProfileDetails {
  const result:ProfileDetails={};
  for(const key of ['avatar','cover'] as const)if(details[key]!==undefined){if(!validProfileImage(details[key],key))throw Error('Не удалось сохранить изображение. Выберите другое фото.');result[key]=details[key];}
  if(details.username!==undefined){const value=details.username.trim().toLowerCase();if(value&&!/^[a-z0-9_]{3,24}$/.test(value))throw Error('Имя пользователя: 3–24 латинские буквы, цифры или подчёркивания.');result.username=value;}
  for(const [key,max] of [['location',60],['status',80]] as const)if(details[key]!==undefined){if(typeof details[key]!=='string'||details[key].length>max)throw Error(`Допустимо до ${max} символов.`);result[key]=details[key].trim();}
  if(details.website!==undefined){let value=details.website.trim();if(value){if(!/^https?:\/\//i.test(value))value='https://'+value;let parsed:URL;try{parsed=new URL(value);}catch{throw Error('Укажите корректную ссылку на сайт.');}if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password||value.length>240)throw Error('Укажите обычную ссылку HTTP или HTTPS без пароля.');value=parsed.href;}result.website=value;}
  return result;
}
export function profileCrop(width:number,height:number,aspect:number,zoom=1,x=0,y=0){
  const safeZoom=Math.max(1,Math.min(3,zoom));
  const w=Math.min(width,height*aspect)/safeZoom,h=w/aspect;
  return {x:(width-w)*(Math.max(-1,Math.min(1,x))+1)/2,y:(height-h)*(Math.max(-1,Math.min(1,y))+1)/2,w,h};
}
