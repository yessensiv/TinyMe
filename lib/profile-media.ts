import { profileCrop, profileImageLimits } from '@/domain/social-profile';
export async function readProfilePhoto(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024||file.size===0)throw Error('Выберите JPG, PNG или WebP размером до 10 МБ.');
  const url=URL.createObjectURL(file);
  const image=new Image();image.src=url;
  try{await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw Error('EMPTY_IMAGE');return {image,url};}
  catch{URL.revokeObjectURL(url);throw Error('Не удалось открыть фото. Попробуйте другой файл.');}
}
export function cropProfilePhoto(image:HTMLImageElement,kind:'avatar'|'cover',zoom:number,x:number,y:number){
  const canvas=document.createElement('canvas');canvas.width=kind==='avatar'?320:1200;canvas.height=kind==='avatar'?320:400;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Обработка фото недоступна в этом браузере.');
  const crop=profileCrop(image.naturalWidth,image.naturalHeight,canvas.width/canvas.height,zoom,x,y);
  ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,0,0,canvas.width,canvas.height);
  for(const quality of [.9,.8,.65,.45,.25]){const data=canvas.toDataURL('image/webp',quality);if(data.length<=profileImageLimits[kind])return data;}
  throw Error('Фото слишком большое. Попробуйте более простое изображение.');
}
