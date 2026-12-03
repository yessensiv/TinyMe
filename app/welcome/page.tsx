import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarCheck, CloudRain, CloudSun, DoorOpen, Moon, Music2, Sparkles, Sun, Sunset } from "lucide-react";
import styles from "../home.module.css";

const scenes = [
  { id: "morning", image: "morning-clear", label: "Утро", icon: Sun },
  { id: "evening", image: "evening-clear", label: "Вечер", icon: Sunset },
  { id: "rain", image: "evening-rain", label: "Дождь", icon: CloudRain },
  { id: "night", image: "night-clear", label: "Ночь", icon: Moon },
] as const;

const practices = [
  {
    number: "01",
    title: "Отмечай маленькие шаги",
    text: "Возвращайся к важным для себя привычкам и замечай, как регулярные действия складываются в устойчивый ритм.",
    icon: CalendarCheck,
  },
  {
    number: "02",
    title: "Создай своё пространство",
    text: "Меняй атмосферу комнаты под себя: пусть за окном будет ясное утро, дождливый день или тихая ночь.",
    icon: CloudSun,
  },
  {
    number: "03",
    title: "Поддерживай свой поток",
    text: "Включай музыку для фокуса и отдыха, делись находками и вдохновляйся идеями сообщества.",
    icon: Music2,
  },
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
            <a href="#your-rhythm">Привычки</a>
            <Link href="/community">Сообщество</Link>
            <Link href="/login?next=%2Froom" className={styles.login}>Войти</Link>
          </nav>
        </header>

        <main id="main-content" tabIndex={-1}>
          <section className={`${styles.container} ${styles.hero}`} aria-labelledby="home-title">
            <div className={styles.copy}>
              <h1 id="home-title"><span>Привычки</span> <span>в своём</span> <span>ритме.</span></h1>
              <p>Отмечай важные для себя шаги и возвращайся к ним в комнате, которая подстраивается под твоё настроение. Тихое место, чтобы сосредоточиться, выдохнуть и продолжать.</p>
              <div className={styles.actions}>
                <Link className={styles.primary} href="/register">Начать свой ритм <ArrowRight size={19} aria-hidden="true"/></Link>
              </div>
            </div>

            <figure className={styles.preview} id="room-preview">
              <div className={styles.scene} role="img" aria-label="Изометрическая комната с рабочим столом, кроватью и диваном">
                <div className={styles.halo} aria-hidden="true" />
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

          <section className={styles.habits} id="your-rhythm" aria-labelledby="habits-title">
            <div className={styles.container}>
              <div className={styles.habitHeading}>
                <span className={styles.eyebrow}><Sparkles size={15} aria-hidden="true"/>Место для твоих маленьких шагов</span>
                <h2 id="habits-title">Понемногу — и по-своему.</h2>
                <p>TinyMe помогает бережно возвращаться к тому, что важно именно тебе. Без спешки: один день и один шаг за раз.</p>
              </div>
              <div className={styles.habitGrid}>
                {practices.map(({ number, title, text, icon: Icon }) => (
                  <article className={styles.habitCard} key={number}>
                    <div className={styles.habitMeta}><span>{number}</span><Icon size={21} aria-hidden="true"/></div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </article>
                ))}
              </div>
              <div className={styles.habitNote}>
                <span aria-hidden="true" />
                <p>Твоя комната. Твои привычки. Твой темп.</p>
                <Link href="/register">Создать своё место <ArrowRight size={17} aria-hidden="true"/></Link>
              </div>
            </div>
          </section>

          <section className={`${styles.container} ${styles.listen}`} aria-labelledby="listen-title">
            <div className={styles.recordArt} aria-hidden="true">
              <Image src="/landing/showroom-record-warm.webp" alt="" width={480} height={480} unoptimized/>
            </div>
            <div className={styles.listenCopy}>
              <h2 id="listen-title">Звук твоего дня.</h2>
              <p>Подбери музыку для сосредоточенной работы, спокойной паузы или вечернего отдыха. А в сообществе — делись находками, знакомься с идеями других и находи вдохновение для своего пространства.</p>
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
