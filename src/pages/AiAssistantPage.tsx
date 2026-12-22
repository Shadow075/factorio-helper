import React from 'react';
import { Sparkles, Send, Bot, User, CheckCircle2, WifiOff } from 'lucide-react';
import { api } from '../api/client';
import type { AiAnswer, EntityType, Lang } from '../types/knowledge';
import { pickName } from '../i18n';
import { EntityIcon } from '../components/EntityIcon';
import { Button, Card, ModBadge, SectionHeader, TypeBadge } from '../components/ui';

const EXAMPLE_QUESTIONS = [
  'Как начать производство аккумуляторов?',
  'Что необходимо для производства ракет?',
  'Какие рецепты используют серную кислоту?',
  'Как сделать процессор?',
  'Какие здания работают на электричестве?',
];

export function AiAssistantPage({
  profileId,
  lang,
  onOpenEntity,
}: {
  profileId: string;
  lang: Lang;
  onOpenEntity: (type: EntityType, id: string) => void;
}) {
  const [question, setQuestion] = React.useState('');
  const [messages, setMessages] = React.useState<Array<{ role: 'user' | 'assistant'; text: string; meta?: AiAnswer }>>([]);
  const [status, setStatus] = React.useState<{ available: boolean; models: string[]; offline_mode: boolean } | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    api.aiStatus().then(setStatus).catch(() => setStatus({ available: false, models: [], offline_mode: true }));
  }, []);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setQuestion('');
    setLoading(true);
    try {
      const res = await api.askAi({ profile_id: profileId, question: trimmed });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer, meta: res }]);
    } catch (e: any) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Ошибка: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-110px)] max-w-[1100px]">
      <SectionHeader
        title="AI Assistant"
        subtitle={
          lang === 'ru'
            ? 'Ответы строго на основе локальной SQLite FTS5 базы и расчётов Planner — без выдуманных рецептов'
            : 'Grounded strictly in local SQLite FTS5 facts and Planner math — zero hallucinated recipes'
        }
        actions={
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono-tech ${
              status?.available
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                : 'bg-[#18202c] border-[#2c384a] text-[#9aa9be]'
            }`}
          >
            {status?.available ? <CheckCircle2 className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {status?.available ? `Ollama: ${status.models[0] || 'ready'}` : 'SQLite Grounded Fallback'}
          </span>
        }
      />

      {/* Examples */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {EXAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => ask(q)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2a3547] bg-[#12171f] hover:border-[#e59a24]/45 text-[11.5px] text-[#cbd5e1] cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-[#e59a24]" />
            {q}
          </button>
        ))}
      </div>

      {/* Chat Log */}
      <Card className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <Bot className="w-9 h-9 text-[#e59a24]/70 mb-2.5" />
            <div className="text-[14px] font-medium text-[#e6edf5]">
              {lang === 'ru' ? 'Задайте вопрос о предметах, рецептах или цепочках' : 'Ask about items, recipes, or production chains'}
            </div>
            <p className="text-[12px] text-[#7c8ca3] max-w-[460px] mt-1">
              {lang === 'ru'
                ? 'Даже без запущенной Ollama ассистент формирует проверенные ответы со ссылками напрямую из базы знаний.'
                : 'Even without Ollama running, the assistant generates verified answers with entity links straight from SQLite.'}
            </p>
          </div>
        )}

        {messages.map((m, idx) => (
          <div key={idx} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'assistant' && (
              <div className="w-7 h-7 rounded bg-[#e59a24]/15 border border-[#e59a24]/35 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#e59a24]" />
              </div>
            )}
            <div
              className={`max-w-[82%] rounded-lg px-3.5 py-2.5 text-[12.5px] whitespace-pre-wrap leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#e59a24]/15 border border-[#e59a24]/35 text-[#fff4de]'
                  : 'bg-[#0f141b] border border-[#232c3a] text-[#dde5f0]'
              }`}
            >
              {m.text}
              {m.meta?.citations && m.meta.citations.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-[#232c3a]">
                  <div className="text-[10px] uppercase tracking-wider text-[#6d7e95] mb-1.5">
                    Ссылки на объекты базы ({m.meta.citations.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.meta.citations.slice(0, 8).map((c) => (
                      <button
                        key={`${c.entity_type}:${c.id}`}
                        onClick={() => onOpenEntity(c.entity_type, c.id)}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#283344] bg-[#141a23] hover:border-amber-500/40 text-[11px] text-[#e2e8f0] cursor-pointer"
                      >
                        <EntityIcon icon={c.icon} type={c.entity_type} size={16} alt={c.id} />
                        {pickName(c, lang)}
                        <TypeBadge type={c.entity_type} />
                        <ModBadge mod={c.source_mod} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {m.role === 'user' && (
              <div className="w-7 h-7 rounded bg-[#1b2432] border border-[#2e3b4f] flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-[#9aa9be]" />
              </div>
            )}
          </div>
        ))}
        {loading && <div className="text-[12px] text-[#8c9bb0] font-mono-tech">Анализ базы знаний...</div>}
      </Card>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={lang === 'ru' ? 'Спросите про любой рецепт, ресурс или производственную цепочку...' : 'Ask about any recipe, resource, or chain...'}
          className="flex-1 h-10 px-3.5 rounded-lg border border-[#2c384a] bg-[#12171f] text-[13px] text-[#edf2f7] outline-none focus:border-[#e59a24]/60"
        />
        <Button type="submit" variant="primary" size="md" disabled={loading}>
          <Send className="w-4 h-4" />
          {lang === 'ru' ? 'Спросить' : 'Ask'}
        </Button>
      </form>
    </div>
  );
}
