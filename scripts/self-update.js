'use strict';

/**
 * تحديث يدوي من سطر الأوامر:
 *   npm run update
 * يسحب آخر نسخة من GitHub، ويثبّت الحزم إن لزم.
 */

const update = require('../src/update');

(async () => {
  const info = await update.repoInfo();
  if (!info.isGit) {
    console.log('هذا المجلد ليس نسخة Git — نزّل المشروع عبر git clone ليصبح التحديث التلقائي متاحًا.');
    process.exit(1);
  }
  if (!info.remote) {
    console.log('لا يوجد remote اسمه origin — أضف المستودع أولًا: git remote add origin <رابط المستودع>');
    process.exit(1);
  }

  console.log(`المستودع: ${info.remote}`);
  console.log(`الفرع: ${info.branch}  •  النسخة الحالية: ${info.short}`);

  const status = await update.checkForUpdate({ force: true });
  if (status.error) {
    console.log('تعذّر الفحص:', status.error);
    process.exit(1);
  }
  if (!status.available) {
    console.log('✔ لديك أحدث نسخة.');
    process.exit(0);
  }

  console.log(`توجد نسخة أحدث: ${status.current} → ${status.latest} (${status.behind} تحديث)`);
  console.log(`آخر تحديث: ${status.latestMessage}`);

  const res = await update.applyUpdate();
  if (!res.ok) {
    console.log('تعذّر التحديث:', res.error);
    process.exit(1);
  }
  console.log(`✔ تم التحديث إلى ${res.to}${res.installed ? ' (مع تثبيت الحزم)' : ''}`);
  console.log(res.changedFiles ? 'الملفات المتغيّرة:\n  ' + res.changedFiles.join('\n  ') : '');

  if (await update.portBusy(Number(process.env.PORT) || 3000)) {
    console.log('\nالخادم يعمل الآن — أوقفه ثم شغّله من جديد (Ctrl+C ثم npm start) لتطبيق التحديث.');
  }
})();
