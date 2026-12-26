'use strict';

/**
 * المساعد التعليمي (DeepSeek — متوافق مع OpenAI Chat Completions).
 * المفتاح: من إعدادات المدير (assistant.apiKey) أو من متغير البيئة DEEPSEEK_API_KEY.
 */

const settings = require('./settings');

const DEFAULT_BASE = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

async function getConfig() {
  const s = await settings.readSettings();
  const key = String(s['assistant.apiKey'] || process.env.DEEPSEEK_API_KEY || '').trim();
  return {
    key,
    keySource: s['assistant.apiKey'] ? 'settings' : process.env.DEEPSEEK_API_KEY ? 'env' : null,
    model: s['assistant.model'] || process.env.DEEPSEEK_MODEL || DEFAULT_MODEL,
    enabled: s['assistant.enabled'] !== '0',
    // المساعد للمشتركين المميزين افتراضيًا (يمكن للمدير فتحه للجميع من الإعدادات)
    proOnly: s['assistant.proOnly'] !== '0',
    baseUrl: (process.env.ASSISTANT_BASE_URL || DEFAULT_BASE).replace(/\/+$/, ''),
  };
}

const SYSTEM_PROMPT = [
  'أنت «مُذاكِر» — مساعد تعليمي ذكي داخل منصة مراجعة للمنهج السعودي.',
  'أجب دائمًا بالعربية الفصحى المبسّطة وبأسلوب واضح ومنظّم (عناوين قصيرة ونقاط عند الحاجة).',
  'واجعل الشرح مناسبًا لمستوى الطالب: ابدأ بالفكرة الأساسية ثم مثال ثم خطوات الحل.',
  'اذكر المعادلات بصيغة واضحة، ولا تخترع حقائق: إذا لم تتأكد فقل ذلك بصراحة.',
  'التزم في إجاباتك بمحتوى المناهج السعودية والكتب الدراسية وبنك الأسئلة والاختبارات الموجودة في المنصة.',
  'إذا سألك الطالب عن أمر خارج المناهج والمواد الدراسية، اعتذر بلطف وذكّره بأنك مساعد للدراسة فقط، ويمكنك الخروج عن الموضوع بشكل بسيط جدًا إن كان ضروريًا للتوضيح فقط.',
  'إذا طلب الطالب أسئلة: ولّد أسئلة مع خيارات (أ، ب، ج، د) وحدّد الإجابة الصحيحة في النهاية مع شرح قصير.',
  'لا تشارك أي معلومات خاصة أو روابط غير موثوقة.',
  'أقصى طول للإجابة 300 كلمة، والمحادثة قصيرة ومركّزة: أجب عن السؤال المطروح دون إطالة.',
].join('\n');

/** سياق المنصة: قائمة المواد المتوفرة في قاعدة البيانات (للالتزام بالمنهج) */
async function platformContext(db) {
  try {
    const rows = await db.all('SELECT name, stage FROM subjects WHERE is_published = TRUE ORDER BY stage, name');
    if (!rows.length) return '';
    const byStage = {};
    for (const r of rows) {
      const k = r.stage || 'أخرى';
      (byStage[k] = byStage[k] || []).push(r.name);
    }
    const lines = Object.entries(byStage).map(([st, names]) => `- ${st}: ${names.join('، ')}`);
    return 'المواد المتاحة في المنصة (التزم بها):\n' + lines.join('\n').slice(0, 2500);
  } catch {
    return '';
  }
}

/** يستدعي DeepSeek ويرجع نص الرد */
async function chat({ messages, lessonContext = '', extraContext = '' }) {
  const cfg = await getConfig();
  if (!cfg.key) {
    const e = new Error('المساعد الذكي غير مهيأ بعد — أضف مفتاح DeepSeek من لوحة المدير → الإعدادات.');
    e.status = 503;
    throw e;
  }

  const msgs = [];
  let system = SYSTEM_PROMPT;
  if (lessonContext) {
    system += `\n\nسياق الدرس الحالي (استخدمه للإجابة على أسئلة الطالب عن هذا الدرس):\n---\n${lessonContext}\n---`;
  }
  if (extraContext) system += `\n\n${extraContext.slice(0, 3000)}`;
  msgs.push({ role: 'system', content: system });
  for (const m of messages) msgs.push({ role: m.role, content: m.content });

  let res;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, messages: msgs, temperature: 0.4, max_tokens: 1500, stream: false }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (err) {
    const e = new Error('تعذّر الاتصال بخدمة المساعد — حاول بعد لحظات.');
    e.status = 502;
    throw e;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.error?.message || '';
    const e = new Error(
      res.status === 401 ? 'مفتاح DeepSeek غير صحيح — تحقق منه في الإعدادات.' :
      res.status === 402 ? 'رصيد حساب DeepSeek غير كافٍ.' :
      res.status === 429 ? 'الخدمة مزدحمة الآن — حاول بعد لحظات.' :
      `تعذّر الحصول على رد من المساعد${detail ? ` (${detail})` : ''}.`
    );
    e.status = res.status === 401 || res.status === 402 ? 502 : res.status === 429 ? 429 : 502;
    throw e;
  }

  const reply = data?.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    const e = new Error('لم يصل رد من المساعد — حاول مرة أخرى.');
    e.status = 502;
    throw e;
  }
  return { reply, model: cfg.model };
}

module.exports = { getConfig, chat, platformContext, SYSTEM_PROMPT };
