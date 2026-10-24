'use client';
import { useEffect, useRef, useState } from 'react';
import type { MandatePublicQuery } from '@/lib/mandate-public-client';
// Bound concurrent portrait lookups so a long municipal list cannot flood the source.
let running = 0;
const waiting: Array<() => void> = [];
async function scheduled<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
export function MandatePortrait({
  person,
  uf,
  publicQuery,
}: {
  person: any;
  uf: string;
  publicQuery: MandatePublicQuery;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [src, setSrc] = useState(person.photoUrl || '');
  const [fallback, setFallback] = useState(!person.photoUrl);
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '100px' },
    );
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !fallback) return;
    let active = true;
    const year = Number(
      person.photoYear ||
        person.year ||
        person.status?.match(/(?:19|20)\d{2}/)?.[0],
    );
    if (!year || year < 2004) {
      setReason(
        year && year < 2004
          ? 'Acervo deste ano sem foto'
          : 'Foto não disponível',
      );
      setFailed(true);
      return;
    }
    scheduled(() =>
      publicQuery({
        action: 'photo',
        id: String(person.id),
        uf,
        year,
        territory: person.photoTerritory || uf,
      }),
    )
      .then((r) => {
        if (!r.data.photoUrl) throw Error('Foto vazia');
        if (active) {
          setSrc(r.data.photoUrl);
          setFailed(false);
        }
      })
      .catch((e) => {
        if (active) {
          setFailed(true);
          setReason(
            String(e.code || e.message).includes('not-found') ||
              String(e.message).includes('não disponibilizada')
              ? 'Foto não disponibilizada pelo TSE'
              : 'Falha ao carregar foto',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [
    visible,
    fallback,
    person.id,
    person.status,
    person.photoYear,
    person.year,
    person.photoTerritory,
    uf,
    publicQuery,
    attempt,
  ]);
  return (
    <div
      ref={box}
      className="mb-3 h-28 w-24 overflow-hidden rounded-xl bg-muted"
    >
      {visible && src && !failed ? (
        <img
          src={src}
          alt={`Foto oficial de ${person.name}`}
          className="h-full w-full object-cover"
          onError={() => {
            setSrc('');
            if (fallback) {
              setFailed(true);
              setReason('Falha ao carregar foto');
            } else setFallback(true);
          }}
        />
      ) : (
        <div
          role="status"
          className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-muted-foreground"
        >
          {failed ? reason : 'Carregando foto…'}
          {failed && reason === 'Falha ao carregar foto' && (
            <button
              type="button"
              className="font-bold text-primary underline"
              onClick={() => {
                setFailed(false);
                setAttempt((a) => a + 1);
              }}
            >
              Tentar novamente
            </button>
          )}
        </div>
      )}
    </div>
  );
}
