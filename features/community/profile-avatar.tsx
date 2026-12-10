import Image from 'next/image';
import { validProfileImage } from '@/domain/social-profile';
export default function ProfileAvatar({name,src,size=40,className=''}:{name:string;src?:string;size?:number;className?:string}){
  return <span className={className} style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:size,height:size,flexShrink:0,borderRadius:'50%',overflow:'hidden',background:'var(--color-cream)',color:'var(--color-on-cream)',fontWeight:600,position:'relative'}}>
    {src&&validProfileImage(src,'avatar')?<Image src={src} alt={name} width={size} height={size} unoptimized style={{width:'100%',height:'100%',objectFit:'cover'}}/>:<span aria-hidden="true">{name.trim().slice(0,1).toLocaleUpperCase('ru')}</span>}
  </span>;
}
