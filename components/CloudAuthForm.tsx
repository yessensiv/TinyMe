'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { communityClient } from '@/lib/community-client';
import { emailAuth } from '@/lib/email-auth';
import AuthScreen, { type AuthIssue } from './AuthScreen';

const authIssues: Record<string, AuthIssue> = {
  invalid_credentials: { message: 'Email или пароль не совпадают. Проверь данные и попробуй ещё раз.' },
  email_not_confirmed: { message: 'Подтверди email по ссылке из письма, затем войди.', field: 'email' },
  user_already_exists: { message: 'У тебя уже есть аккаунт с этим email. Перейди ко входу.', field: 'email' },
  email_exists: { message: 'У тебя уже есть аккаунт с этим email. Перейди ко входу.', field: 'email' },
  email_address_invalid: { message: 'Проверь, правильно ли указан email.', field: 'email' },
  weak_password: { message: 'Выбери более надёжный пароль.', field: 'password' },
  over_email_send_rate_limit: { message: 'Письмо можно запросить немного позже.' },
  over_request_rate_limit: { message: 'Слишком много попыток. Попробуй чуть позже.' },
};

export default function CloudAuthForm({ register, next }: { register: boolean; next?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<AuthIssue>();
  const [status, setStatus] = useState('');
  const targetPath = next?.split(/[?#]/, 1)[0];
  const workshop = targetPath === '/admin' || targetPath?.startsWith('/admin/');
  const destination = register && workshop ? '/room' : next ?? '/room';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    const name = String(data.get('name') ?? '').trim();
    setIssue(undefined);
    setStatus('');
    if (register && name.length < 2) {
      setIssue({ message: 'В имени должно быть не менее двух символов.', field: 'name' });
      return;
    }
    if (register && password !== data.get('confirm')) {
      setIssue({ message: 'Пароли не совпадают. Проверь повтор пароля.', field: 'confirm' });
      return;
    }
    if (!communityClient) {
      setIssue({ message: 'Сервис входа недоступен. Попробуй позже.' });
      return;
    }

    setBusy(true);
    try {
      const result = await emailAuth(communityClient, email, password,
        register ? { name, redirectTo: window.location.origin + destination } : undefined);

      if (!result.error && result.data.session) {
        router.replace(destination);
        return;
      }
      if (result.error) {
        setIssue(authIssues[result.error.code ?? ''] ?? { message: 'Не удалось выполнить запрос. Проверь подключение и попробуй снова.' });
      } else if (register) {
        setStatus('Проверь почту. После подтверждения email вернись и войди в TinyMe.');
      } else {
        setIssue({ message: 'Не удалось открыть сеанс. Попробуй войти ещё раз.' });
      }
    } catch {
      setIssue({ message: 'Не удалось связаться с TinyMe. Проверь подключение и попробуй снова.' });
    }
    setBusy(false);
  }

  const lead = register ? 'Создай аккаунт для комнаты, отзывов и подборок.'
    : workshop ? 'Войди в аккаунт с доступом к мастерской.'
    : next?.startsWith('/shop') ? 'Войди, чтобы продолжить в магазине.'
    : 'Войди, чтобы вернуться в своё пространство.';

  return <AuthScreen register={register} next={next} lead={lead} issue={issue} status={status} busy={busy}
    onSubmit={submit} onInput={() => { if (issue) setIssue(undefined); }}
    note={register && workshop ? 'После регистрации откроется комната. Доступ к мастерской выдаёт администратор.' : undefined} />;
}
