'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, CircleAlert, DoorOpen, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type FormEventHandler, type ReactNode } from 'react';
import styles from './local-auth.module.css';

export type AuthIssue = { message: string; field?: 'name' | 'email' | 'password' | 'confirm' };
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function PasswordField({ name, label, register, invalid, describedBy }: {
  name: 'password' | 'confirm';
  label: string;
  register: boolean;
  invalid: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.field}>
      <label htmlFor={`auth-${name}`}>{label}</label>
      <div className={styles.control}>
        <LockKeyhole size={18} aria-hidden="true" />
        <input id={`auth-${name}`} name={name} type={visible ? 'text' : 'password'}
          placeholder={register ? (name === 'confirm' ? 'Введи тот же пароль' : 'Придумай пароль') : undefined}
          autoComplete={register ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false}
          required minLength={register ? 8 : undefined} maxLength={256}
          aria-invalid={invalid || undefined} aria-describedby={describedBy} />
        <button type="button" className={styles.reveal} aria-controls={`auth-${name}`}
          aria-label={name === 'confirm' ? 'Показать повтор пароля' : 'Показать пароль'}
          aria-pressed={visible} onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

export default function AuthScreen({ register, next, lead, issue, status, busy, onSubmit, onInput, children, note }: {
  register: boolean;
  next?: string;
  lead: string;
  issue?: AuthIssue;
  status?: string;
  busy: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onInput: () => void;
  children?: ReactNode;
  note?: string;
}) {
  const issueRef = useRef<HTMLParagraphElement>(null);
  const ready = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  useEffect(() => {
    if (!issue) return;
    const field = issue.field && document.getElementById(`auth-${issue.field}`);
    (field || issueRef.current)?.focus();
  }, [issue]);

  const action = register ? 'Создать аккаунт' : 'Войти';
  const workshopLogin = !register && /^\/admin(?:[/?#]|$)/.test(next ?? '');
  const switchHref = { pathname: register ? '/login' : '/register', query: next ? { next } : undefined };

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="TinyMe, главная">
          <span className={styles.mark}><DoorOpen size={20} aria-hidden="true" /></span>
          <span>tiny me<i>.</i></span>
        </Link>
        <Link className={styles.catalogLink} href="/catalog">К каталогу <ArrowUpRight size={16} aria-hidden="true" /></Link>
      </header>
      <div className={styles.layout}>
        <section className={styles.card} aria-labelledby="auth-title">
          <h1 id="auth-title">{register ? 'Создать аккаунт' : workshopLogin ? 'Вход в админ-панель' : 'Войти в TinyMe'}</h1>
          <p className={styles.lead}>{lead}</p>
          <form method="post" onSubmit={onSubmit} onInput={onInput} aria-busy={!ready || busy}>
            <fieldset disabled={!ready || busy} className={styles.fields}>
              {register && (
                <div className={styles.field}>
                  <label htmlFor="auth-name">Имя</label>
                  <div className={styles.control}>
                    <UserRound size={18} aria-hidden="true" />
                    <input id="auth-name" name="name" autoComplete="nickname" placeholder="Например, Алия" required minLength={2} maxLength={50}
                      aria-invalid={issue?.field === 'name' || undefined} aria-describedby={issue?.field === 'name' ? 'auth-issue' : undefined} />
                  </div>
                </div>
              )}
              <div className={styles.field}>
                <label htmlFor="auth-email">Email</label>
                <div className={styles.control}>
                  <Mail size={18} aria-hidden="true" />
                  <input id="auth-email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
                    placeholder={register ? 'name@example.com' : undefined}
                    required maxLength={254} aria-invalid={issue?.field === 'email' || undefined}
                    aria-describedby={issue?.field === 'email' ? 'auth-issue' : undefined} />
                </div>
              </div>
              <div className={styles.passwordGroup}>
                <PasswordField name="password" label="Пароль" register={register} invalid={issue?.field === 'password'}
                  describedBy={[register && 'auth-password-hint', issue?.field === 'password' && 'auth-issue'].filter(Boolean).join(' ') || undefined} />
                {register && <small id="auth-password-hint">Не менее 8 символов</small>}
              </div>
              {register && <PasswordField name="confirm" label="Повтори пароль" register invalid={issue?.field === 'confirm'}
                describedBy={issue?.field === 'confirm' ? 'auth-issue' : undefined} />}
              {children}
              {issue && <p className={styles.error} id="auth-issue" ref={issueRef} tabIndex={-1} role="alert"><CircleAlert size={18} aria-hidden="true" />{issue.message}</p>}
              {status && <p className={styles.status} role="status"><Mail size={18} aria-hidden="true" />{status}</p>}
              <button className={styles.submit} type="submit">
                {busy ? 'Подождите…' : action}
                {busy ? <LoaderCircle className={styles.spinner} size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </fieldset>
          </form>
          <p className={styles.switch}>{register ? 'Уже есть аккаунт?' : 'Впервые в TinyMe?'} <Link href={switchHref}>{register ? 'Войти' : 'Зарегистрироваться'}</Link></p>
          {note && <p className={styles.note}>{note}</p>}
          {!register && <p className={styles.switch}>
            <Link href={workshopLogin ? '/login' : '/login?next=%2Fadmin'}>
              {workshopLogin ? 'Обычный вход' : 'Вход для администратора'}
            </Link>
          </p>}
        </section>
        <section className={styles.story} aria-labelledby="auth-story">
          <div className={styles.storyCopy}>
            <h2 id="auth-story">Твоя комната<br />в TinyMe</h2>
            <p>Обустраивай комнату, слушай музыку и сохраняй любимые вещи в подборки.</p>
          </div>
          <Image className={styles.room} src="/landing/evening-clear.webp" alt="" width={1032} height={850} unoptimized />
        </section>
      </div>
    </main>
  );
}
