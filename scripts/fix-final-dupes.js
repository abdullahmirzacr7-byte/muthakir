'use strict';
// استبدال أسئلة النهائي المكررة حرفيًا بأسئلة جديدة بنفس التغطية والعدد
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');

const REPL = {
  't1-bio-1.json': {
    27: {
      type: 'short',
      text: 'ما العملية التي تحوّل النيتروجين الجوي إلى مركبات يستفيد منها النبات؟',
      answer: 'تثبيت النيتروجين|تثبيت النيتروجين|التثبيت الحيوي|تثبيت النيتروجين الجوي',
      explanation: 'بعض البكتيريا (مثل بكتيريا جذور البقوليات) تثبّت النيتروجين الجوي وتحوله إلى مركبات نيتروجينية يستفيد منها النبات.',
      points: 1,
    },
  },
  't1-eng-1.json': {
    5: {
      type: 'mcq',
      text: 'My brother and I taught ______ how to play chess.',
      options: ['himself', 'ourselves', 'themselves', 'yourselves'],
      answer: 1,
      explanation: 'الفاعل مركّب يشمل المتكلم (My brother and I)؛ نستخدم الضمير الانعكاسي ourselves.',
      points: 1,
    },
    10: {
      type: 'mcq',
      text: 'By the time we got to the cinema, the film ______ .',
      options: ['has already started', 'had already started', 'already starts', 'is starting'],
      answer: 1,
      explanation: 'بدء الفيلم سبق وصولنا (الماضي التام: had + past participle) مع by the time + الماضي البسيط.',
      points: 1,
    },
    32: {
      type: 'mcq',
      text: 'If she ______ harder, she would pass the exam.',
      options: ['studies', 'studied', 'will study', 'had studied'],
      answer: 1,
      explanation: 'الشرط الافتراضي في الحاضر: If + الماضي البسيط، والجملة الرئيسية would + مصدر (If she studied…, she would pass).',
      points: 1,
    },
  },
  't1-math-1-1.json': {
    5: {
      type: 'mcq',
      text: 'ما ميل المستقيم الموازي للمستقيم الذي معادلته y = −3x + 5؟',
      options: ['−3', '3', '1/3', '−1/3'],
      answer: 0,
      explanation: 'المستقيمان المتوازيان لهما الميل نفسه، وميل y = −3x + 5 هو −3.',
      points: 1,
    },
    28: {
      type: 'mcq',
      text: 'في مثلث، إذا كان قياس الزاوية A أكبر من قياس الزاوية B، فأي مما يلي صحيح؟',
      options: ['الضلع المقابل للزاوية A أطول من الضلع المقابل للزاوية B', 'الضلع المقابل للزاوية A أقصر من الضلع المقابل للزاوية B', 'الضلعان متطابقان', 'لا توجد علاقة بين الزوايا والأضلاع'],
      answer: 0,
      explanation: 'في المثلث، الزاوية الأكبر تقابل الضلع الأطول، لذا الضلع المقابل لـ A أطول من المقابل لـ B.',
      points: 1,
    },
  },
  't1-quran-1.json': {
    2: {
      type: 'mcq',
      text: 'في قوله تعالى {إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ}، ما الفائدة من تقديم «إياك»؟',
      options: ['الحصر والقصر: لا نعبد إلا الله ولا نستعين إلا به', 'التكرار والتوكيد فقط', 'الشك في العبادة', 'التسوية بين العابدين'],
      answer: 0,
      explanation: 'تقديم «إياك» على الفعل يفيد الحصر، أي تخصيص العبادة والاستعانة بالله وحده.',
      points: 1,
    },
    12: {
      type: 'mcq',
      text: 'في قوله تعالى {صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ}، من هم «الذين أنعمت عليهم»؟',
      options: ['الأنبياء والصديقون والشهداء والصالحون', 'المغضوب عليهم', 'الضالون', 'الكافرون والمشركون'],
      answer: 0,
      explanation: 'الذين أنعم الله عليهم هم المنعَم عليهم بالنبوة والصدّيقيّة والشهادة والصلاح، كما بيّنته سورة النساء.',
      points: 1,
    },
    34: {
      type: 'short',
      text: 'ما الحكم الذي تضمّنه قوله تعالى {وَلَا تَرْكَنُوا إِلَى الَّذِينَ ظَلَمُوا فَتَمَسَّكُمُ النَّارُ}؟',
      answer: 'تحريم الركون إلى الظالمين|النهي عن الركون إلى الظالمين|تحريم الركون إلى الظالمين والرضا بظلمهم',
      explanation: 'الآية تنهى عن الميل إلى الظالمين والرضا بظلمهم، لأن ذلك يفضي إلى مشاركتهم في العذاب.',
      points: 1,
    },
  },
  't1-taq-1.json': {
    24: {
      type: 'mcq',
      text: 'أيّ مما يأتي يُعدّ من التحديات الأخلاقية المرتبطة بأنظمة التعرّف على الوجه؟',
      options: ['الخصوصية والمراقبة الجماعية', 'سرعة معالجة الصور', 'دقة التركيب اللوني للشاشة', 'حجم ملفات الصور'],
      answer: 0,
      explanation: 'أنظمة التعرّف على الوجه تثير قلق الخصوصية وإمكان المراقبة الجماعية دون موافقة الأفراد.',
      points: 1,
    },
  },
};

for (const [file, map] of Object.entries(REPL)) {
  const fp = path.join(DIR, file);
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  const fin = d.exams.find((e) => e.category === 'final');
  for (const [idxStr, q] of Object.entries(map)) {
    const i = Number(idxStr) - 1;
    const old = fin.questions[i];
    fin.questions[i] = q;
    console.log(`- ${d.subject.name} س${i + 1}: «${String(old.text).slice(0, 45)}» → «${q.text.slice(0, 45)}»`);
  }
  fs.writeFileSync(fp, JSON.stringify(d, null, 1));
}
