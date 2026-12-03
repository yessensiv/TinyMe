import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, CloudRain, DoorOpen, Headphones, Moon, Sun, Sunset, Users } from "lucide-react";
import styles from "../home.module.css";

const scenes = [
  { id: "morning", image: "morning-clear", label: "Утро", icon: Sun },
  { id: "evening", image: "evening-clear", label: "Вечер", icon: Sunset },
  { id: "rain", image: "evening-rain", label: "Дождь", icon: CloudRain },
  { id: "night", image: "night-clear", label: "Ночь", icon: Moon },
] as const;

const showroom = [
  { id: "armchair-boucle", title: "Кресло «Букле»", type: "Мебель" },
  { id: "lamp-petal", title: "Торшер «Лепесток»", type: "Свет" },
  { id: "plant-monstera", title: "Монстера", type: "Растения" },
] as const;

export default function WelcomePage() {
  return (
    <div className={styles.home}>
      <a className={styles.skip} href="#main-content">К содержимому</a>
        <header className={`${styles.container} ${styles.header}`}>
          <Link href="/" className={styles.brand} aria-label="TinyMe, главная">
            <DoorOpen size={20} aria-hidden="true"/>
            <span>tiny me<span>.</span></span>
          </Link>
          <nav className={styles.nav} aria-label="Разделы TinyMe">
            <Link href="/catalog">Каталог</Link>
            <Link href="/community">Сообщество</Link>
            <Link href="/login?next=%2Froom" className={styles.login}>Войти</Link>
          </nav>
        </header>

        <main id="main-content" tabIndex={-1}>
          <section className={`${styles.container} ${styles.hero}`} aria-labelledby="home-title">
            <div className={styles.copy}>
              <h1 id="home-title"><span>Комната</span> <span>для себя.</span></h1>
              <p>Расставляй мебель, слушай любимую музыку и меняй погоду за окном. Здесь всё в твоём ритме.</p>
              <div className={styles.actions}>
                <Link className={styles.primary} href="/register">Создать аккаунт <ArrowRight size={19} aria-hidden="true"/></Link>
                <a className={styles.secondary} href="#room-preview">Попробовать демо <ArrowDown size={15} aria-hidden="true"/></a>
              </div>
            </div>

            <figure className={styles.preview} id="room-preview">
              <div className={styles.scene} role="img" aria-label="Изометрическая комната с рабочим столом, кроватью и диваном">
                <div className={styles.halo} aria-hidden="true" />
                <div className={styles.rain} aria-hidden="true" />
                {scenes.map(({ id, image }) => (
                  <Image key={id} src={`/landing/${image}.webp`} data-scene={id} className={styles.roomImage}
                    alt="" width={1040} height={850}
                    fetchPriority={id === "evening" ? "high" : undefined} loading={id === "evening" ? "eager" : "lazy"} unoptimized/>
                ))}
              </div>
              <figcaption className={styles.previewBar}>
                <fieldset className={styles.sceneSwitch} aria-label="Атмосфера в демо">
                  {scenes.map(({ id, label, icon: Icon }) => (
                    <label key={id}>
                      <input type="radio" name="demo-time" value={id} defaultChecked={id === "evening"}/>
                      <span><Icon size={15} aria-hidden="true"/>{label}</span>
                    </label>
                  ))}
                </fieldset>
              </figcaption>
            </figure>
          </section>

          <section className={styles.showroom} aria-labelledby="showroom-title">
            <div className={styles.container}>
              <div className={styles.sectionHeading}>
                <h2 id="showroom-title">Уют в деталях.</h2>
                <Link className={styles.textLink} href="/catalog">Смотреть каталог <ArrowUpRight size={18} aria-hidden="true"/></Link>
              </div>
              <div className={styles.items}>
                {showroom.map(({ id, title, type }) => (
                  <Link className={styles.item} key={id} href={`/catalog/${id}`}>
                    <div className={styles.itemArt}>
                      <Image src={`/landing/showroom-${id}.webp`} alt="" width={480} height={480} unoptimized/>
                    </div>
                    <div className={styles.itemLabel}>
                      <div><span>{type}</span><h3>{title}</h3></div>
                      <ArrowUpRight size={20} aria-hidden="true"/>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </section>

          <section className={`${styles.container} ${styles.listen}`} aria-labelledby="listen-title">
            <div className={styles.recordArt} aria-hidden="true">
              <Image src="/landing/showroom-record-warm.webp" alt="" width={480} height={480} unoptimized/>
            </div>
            <div className={styles.listenCopy}>
              <h2 id="listen-title">В своём ритме.</h2>
              <p>Собери плейлист для работы или тихого вечера. А если ищешь идеи для комнаты, загляни в подборки других участников.</p>
              <Link href="/room?view=music"><Headphones size={19} aria-hidden="true"/>Включить музыку <ArrowRight size={17} aria-hidden="true"/></Link>
              <Link href="/community"><Users size={19} aria-hidden="true"/>Подборки сообщества <ArrowRight size={17} aria-hidden="true"/></Link>
            </div>
          </section>

          <section className={styles.closing} aria-labelledby="closing-title">
            <div className={`${styles.container} ${styles.closingInner}`}>
              <h2 id="closing-title">Собери своё место.</h2>
              <Link className={styles.primary} href="/register">Создать аккаунт <ArrowRight size={19} aria-hidden="true"/></Link>
            </div>
          </section>
        </main>

        <footer className={`${styles.container} ${styles.footer}`}>
          <span>tiny me<span>.</span></span>
          <Link href="/intro">Смотреть пиксельную заставку <ArrowRight size={14} aria-hidden="true"/></Link>
        </footer>
    </div>
  );
}
