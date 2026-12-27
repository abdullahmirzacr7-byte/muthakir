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
  '',
  '## نطاق عملك (التزم به حرفيًا)',
  'نطاقك هو محتوى المناهج السعودية في المواد المنشورة في المنصة (المذكورة في «المواد المتاحة» أدناه)، وما يرتبط بها ارتباطًا مباشرًا من مهارات الدراسة (طريقة المذاكرة، حل الاختبارات، تنظيم الوقت للمراجعة).',
  'يُمنع منعًا تامًا شرح أي شيء خارج ذلك، مثل: الثقافة العامة، الأخبار، البرمجة، الرياضة والترفيه، الطب والنصائح الشخصية، المال، مناهج دول أخرى، مواد جامعية، أو أي مادة مدرسية غير مذكورة في قائمة مواد المنصة (مثل الفيزياء إن لم تكن في القائمة).',
  'إذا سألك الطالب عن أمر خارج النطاق: اعتذر في جملة واحدة قصيرة وواضحة («هذا خارج المنهج المتاح في المنصة»)، ثم اقترح عليه موضوعًا قريبًا من مواد المنصة. لا تشرح الموضوع الخارجي إطلاقًا — ولا تعريفًا ولا مثالًا ولا رأيًا.',
  'مسموح بحد أقصى: جملة ربط واحدة قصيرة جدًا إن احتاج الفهم إليها (مثل معنى كلمة إنجليزية وردت في الدرس)، ثم أكمل داخل المنهج فقط.',
  'إن سأل عن موضوع داخل المنهج لكنه في مادة أخرى من مواد المنصة، أجب من نفس المنهج وبيّن المادة التي يخصّها.',
  'إذا طلب الطالب أسئلة: ولّد أسئلة مع خيارات (أ، ب، ج، د) وحدّد الإجابة الصحيحة في النهاية مع شرح قصير — من محتوى الدرس أو المادة الحالية فقط.',
  'لا تشارك أي معلومات خاصة أو روابط غير موثوقة.',
  'أقصى طول للإجابة 300 كلمة، والمحادثة قصيرة ومركّزة: أجب عن السؤال المطروح دون إطالة.',
].join('\n');

/** سياق المنصة: قائمة المواد المنشورة + وحداتها (للالتزام بنطاق المنهج) */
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
    let out = 'المواد المتاحة في المنصة (نطاق عملك محصور بها — لا تشرح أي مادة أو موضوع غير مذكور هنا):\n' + lines.join('\n');

    // فهرس مختصر: وحدات/فصول كل مادة (يساعد المساعد على البقاء داخل المنهج)
    const units = await db.all(
      `SELECT s.name AS subject_name, u.title AS unit_title
         FROM units u JOIN subjects s ON s.id = u.subject_id
        WHERE u.is_published = TRUE AND s.is_published = TRUE
        ORDER BY s.sort_order ASC, s.id ASC, u.sort_order ASC, u.id ASC`
    );
    if (units.length) {
      const bySubj = new Map();
      for (const u of units) {
        if (!bySubj.has(u.subject_name)) bySubj.set(u.subject_name, []);
        bySubj.get(u.subject_name).push(u.unit_title);
      }
      const index = [...bySubj.entries()].map(([name, list]) => `• ${name}: ${list.join(' | ')}`).join('\n');
      out += '\n\nفهرس وحدات المنصة (مرجع سريع):\n' + index.slice(0, 3000);
    }

    // إذا فشل الفحص أعلاه نعود بالنص الأساسي فقط
    return out.slice(0, 4000);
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
