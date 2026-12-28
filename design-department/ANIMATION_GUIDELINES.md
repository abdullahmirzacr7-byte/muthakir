# ANIMATION_GUIDELINES — قواعد الحركة

التنفيذ في `public/js/motion.js` + كتلة «حركة الواجهة» في نهاية `style.css`.
**كل الحركة تُلغى عند `prefers-reduced-motion: reduce`** (تختبر بـ `Emulation.setEmulatedMedia`).

## 1. الرموز

| الرمز | القيمة | الاستخدام |
|---|---|---|
| `--dur-1` | 120ms | ضغط/تغيّر فوري |
| `--dur-2` | 200ms | hover، ألوان، حدود |
| `--dur-3` | 320ms | دخول الصفحة، مودال، ظهور متدرّج |
| `--dur-4` | 520ms | عناصر كبيرة (شرائح) |
| `--ease-out` | cubic-bezier(.22,.61,.36,1) | كل الحركات الافتراضية |
| `--ease-spring` | cubic-bezier(.34,1.4,.44,1) | المودال فقط |

## 2. الحركات المنفّذة

| الحركة | المكان | التفاصيل |
|---|---|---|
| دخول الصفحة | `Motion.afterRender` → `#app.enter > *` | `fadeUp` 320ms (8–10px) لكل أبناء الحاوية |
| ظهور متدرّج | `[data-stagger]` على شبكات البطاقات | تأخير `--i * 45ms`، حد أقصى 12 عنصرًا |
| ظهور عند التمرير | `[data-reveal]` + IntersectionObserver | 0.5s، يُنفَّذ مرة واحدة، `-8%` rootMargin |
| عدّاد الأرقام | `[data-count]` (المسافات/النتائج) | 700ms easing-out، `data-suffix="%"` |
| أشرطة التقدّم | `[data-w]` | العرض يُضبط في rAF بعد الرسم فتنتقل 0 → القيمة في 900ms |
| حلقة النتيجة | `[data-ring]` | `--p` من 0 إلى النسبة في 900ms + الرقم معها |
| شريط قراءة الدرس | `.readbar` (يُنشأ تلقائيًا مع `.lesson-card`) | 3px أعلى الشاشة، يتحدّث مع scroll عبر rAF |
| ظل الشريط العلوي | `.topbar.scrolled` | يظهر بعد 4px تمرير |
| مؤشّر كتابة المساعد | `.typing` (3 نقاط) | يظهر مكان «…» أثناء انتظار الرد |
| توست | `.toast.show` | انزلاق 24px + تلاشي 200ms |
| مودال | `.modal-back`/`.modal` | fadeIn + popIn (spring) |
| تبويب نشط | `.tabbar a.active` | بطاقة بيضاء + ظل، والشريط الأفقي يُوسّط النشط بـ `scrollIntoView` |
| تفاعلات | أزرار، بطاقات، خيارات اختبار | `:active` 1px/scale .99، بطاقة ترتفع 3px، خيار يُحاط بـ `--ring` |

## 3. ممنوع

- حركة بلا معنى أو على كل عنصر (الشبكات الطويلة تكفيها التدرّجات الأولى).
- تحريك `width/height/top` في حلقات مستمرة → كل شيء transform/opacity أو عرض بعيد عن مسار التمرير.
- Layout shift: الأرقام محفوظة العرض بـ `tabular-nums`، والحلقات SVG/دائرة ثابتة.
- مؤثرات صوتية أو اهتزاز.
- حركة تتجاوز 900ms للأرقام أو 520ms للعناصر.

## 4. اختبار الحركة

1. `matchMedia('(prefers-reduced-motion: reduce)')` → `Motion.reduced === true`، لا يُضاف `.enter`، `[data-reveal]` ظاهرة (opacity 1).
2. DevTools Performance: صفر «Forced reflow» عند التمرير (يُستخدم rAF واحد لكل scroll).
3. Chromium: `Animations` panel — لا حركات لا نهائية سوى `.spinner` (مقصود) ونقاط `.typing` (مقصودة).
