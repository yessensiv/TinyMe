'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { accountsKey, localAuthEvent, loginLocal, registerLocal, startLocalSession } from '@/lib/local-auth';
import { communityCloud } from '@/lib/community-client';
import AuthScreen, { type AuthIssue } from './AuthScreen';
import CloudAuthForm from './CloudAuthForm';

export default function LocalAuthForm({ register = false, next }: { register?: boolean; next?: string }) {
  return communityCloud ? <CloudAuthForm register={register} next={next} /> : <OfflineAuthForm register={register} next={next} />;
}

function OfflineAuthForm({ register, next }: { register: boolean; next?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<AuthIssue>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email'));
    const password = String(data.get('password'));
    setIssue(undefined);
    if (register && password !== data.get('confirm')) {
      setIssue({ field: 'confirm', message: 'Пароли не совпадают. Проверь повтор пароля.' });
      return;
    }
    setBusy(true);
    try {
      const create = () => registerLocal(localStorage, { name, email, password, role: 'user' });
      const account = register
        ? await (navigator.locks ? navigator.locks.request(accountsKey, create) : create())
        : await loginLocal(localStorage, email, password);
      startLocalSession(sessionStorage, account);
      window.dispatchEvent(new Event(localAuthEvent));
      const fallback = account.role === 'admin' ? '/admin' : '/room';
      router.replace(next?.startsWith('/admin') && account.role !== 'admin' ? fallback : next ?? fallback);
    } catch (error) {
      setIssue({ message: error instanceof DOMException ? 'Разреши хранение данных сайта в браузере и попробуй снова.'
        : error instanceof Error ? error.message : 'Не удалось войти. Попробуй ещё раз.' });
      setBusy(false);
    }
  }

  return <AuthScreen register={register} next={next} issue={issue} busy={busy} onSubmit={submit}
    onInput={() => { if (issue) setIssue(undefined); }}
    lead={register ? 'Создай аккаунт для этого браузера.' : 'Войди в аккаунт, созданный в этом браузере.'}>
  </AuthScreen>;
}
