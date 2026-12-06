'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  resolveSafeInternalPath,
  shouldRenderAetherLauncher,
  type SuggestedAction,
} from '@/lib/aether-cs-bridge';
import {
  acquireAetherRuntime,
  isAetherRuntimeReady,
  releaseAetherRuntime,
  resetAetherSession,
  sendAetherCsMessage,
} from '@/lib/aether-runtime';
import styles from './AetherCsLauncher.module.css';

interface CsMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  latencyMs?: number;
  suggestedAction?: SuggestedAction | null;
}

const QUICK_PROMPTS = [
  { label: 'Daftar Layanan', prompt: 'Apa saja layanan yang tersedia di JOKI.IN?' },
  { label: 'Cek Tarif', prompt: 'Berapa tarif cek Turnitin dan jasa makalah?' },
  { label: 'Cara Order', prompt: 'Bagaimana cara order lewat Checkout Tamu Mayar?' },
  { label: 'Revisi & Garansi', prompt: 'Bagaimana ketentuan revisi dan garansi layanan?' },
];

const WELCOME_MESSAGE: CsMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Halo Kak! Selamat datang di Customer Service AETHER untuk JOKI.IN. Silakan tanyakan daftar layanan, estimasi tarif katalog, cara order lewat Mayar, atau konsultasi tugas.',
};

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `jokiin-${crypto.randomUUID()}`;
  }
  return `jokiin-${Date.now()}`;
}

export default function AetherCsLauncher() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [runtimeState, setRuntimeState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    () => (isAetherRuntimeReady() ? 'ready' : 'idle')
  );
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [messages, setMessages] = useState<CsMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const sessionIdRef = useRef<string>(createSessionId());
  const acquiredRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const visible = shouldRenderAetherLauncher(pathname);

  useEffect(() => {
    if (!isOpen || !visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, visible]);

  useEffect(() => {
    if (!isOpen || !visible || acquiredRef.current) return;
    const controller = new AbortController();
    acquiredRef.current = true;
    setRuntimeState('loading');
    setRuntimeError(null);

    void acquireAetherRuntime(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setRuntimeState('ready');
          setRuntimeError(null);
        }
      })
      .catch((err) => {
        acquiredRef.current = false;
        if (!controller.signal.aborted) {
          setRuntimeState('error');
          setRuntimeError(err instanceof Error ? err.message : 'Gagal memuat runtime AETHER WASM.');
        }
      });

    return () => {
      controller.abort();
    };
  }, [isOpen, visible]);

  useEffect(() => {
    return () => {
      if (acquiredRef.current) {
        releaseAetherRuntime();
        acquiredRef.current = false;
      }
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleNavigate = useCallback(
    (href: string) => {
      const safe = resolveSafeInternalPath(href, window.location.origin);
      if (!safe) return;
      setIsOpen(false);
      router.push(safe);
    },
    [router]
  );

  const handleSend = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isSending) return;

      const userMsg: CsMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setIsSending(true);

      try {
        const res = await sendAetherCsMessage({
          sessionId: sessionIdRef.current,
          message: text,
          pageContext: pathname,
        });
        setRuntimeState('ready');
        setRuntimeError(null);
        const botMsg: CsMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          latencyMs: res.latencyMs,
          suggestedAction: res.suggestedAction,
        };
        setMessages((prev) => [...prev, botMsg]);
      } catch (err) {
        const errText = err instanceof Error ? err.message : 'Gangguan runtime AETHER WASM.';
        setRuntimeState('error');
        setRuntimeError(errText);
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content:
              'Maaf Kak, runtime CS AETHER sedang mengalami kendala. Silakan coba lagi atau hubungi WhatsApp Admin resmi JOKI.IN (+62 822-4504-6266).',
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [isSending, pathname]
  );

  const handleReset = useCallback(async () => {
    const previous = sessionIdRef.current;
    sessionIdRef.current = createSessionId();
    setMessages([WELCOME_MESSAGE]);
    try {
      await resetAetherSession(previous);
    } catch {
      // Non-fatal session reset cleanup
    }
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <>
      <div
        id="aether-cs-popup"
        className={styles.popup}
        hidden={!isOpen}
        role="dialog"
        aria-label="Customer Service Aether AI"
      >
        <div className={styles.header}>
          <div className={styles.headerInfo}>
            <span className={styles.title}>CS AETHER JOKI.IN</span>
            <span className={styles.subtitle}>
              {runtimeState === 'loading'
                ? 'Memuat Rust/WASM...'
                : runtimeState === 'ready'
                  ? 'Runtime WASM Lokal Aktif'
                  : runtimeState === 'error'
                    ? 'Runtime Bermasalah'
                    : 'Asisten Resmi JOKI.IN'}
            </span>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => void handleReset()}
              aria-label="Reset percakapan CS"
              title="Mulai percakapan baru"
            >
              Reset
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setIsOpen(false)}
              aria-label="Tutup jendela CS"
            >
              Tutup
            </button>
          </div>
        </div>

        <div className={styles.messages}>
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={msg.role === 'user' ? styles.userBubble : styles.botBubble}
            >
              <div className={styles.bubbleText}>{msg.content}</div>
              {msg.suggestedAction ? (
                <button
                  type="button"
                  className={styles.actionBtn}
                  onClick={() => handleNavigate(msg.suggestedAction!.href)}
                >
                  {msg.suggestedAction.label}
                </button>
              ) : null}
              {typeof msg.latencyMs === 'number' ? (
                <div className={styles.metaText}>AETHER WASM ({msg.latencyMs} ms)</div>
              ) : null}
            </div>
          ))}
          {runtimeError ? <div className={styles.errorBanner}>{runtimeError}</div> : null}
          <div ref={messagesEndRef} />
        </div>

        <div className={styles.quickStrip}>
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              className={styles.quickChip}
              disabled={isSending}
              onClick={() => void handleSend(item.prompt)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(input);
          }}
        >
          <input
            type="text"
            className={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanya layanan, tarif, atau cara order..."
            disabled={isSending}
            aria-label="Pesan untuk Customer Service Aether AI"
          />
          <button
            type="submit"
            className={styles.sendBtn}
            disabled={isSending || !input.trim()}
          >
            {isSending ? '...' : 'Kirim'}
          </button>
        </form>
      </div>

      <button
        id="aether-cs-launcher"
        type="button"
        className={styles.launcherBtn}
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-controls="aether-cs-popup"
        aria-label={isOpen ? 'Tutup CS Aether AI' : 'Buka CS Aether AI'}
      >
        <span>{isOpen ? 'Tutup CS' : 'Tanya CS'}</span>
      </button>
    </>
  );
}
