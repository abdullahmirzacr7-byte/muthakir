'use strict';

/* الوضع الليلي + تسجيل PWA — يُحمَّل في <head> قبل الرسم لتجنّب الوميض */

(function () {
  var KEY = 'muthakir_theme';
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved;
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
  } catch (e) {}

  function label(dark) { return dark ? 'الوضع النهاري' : 'الوضع الليلي'; }

  function paint() {
    var dark = document.documentElement.dataset.theme === 'dark';
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      // الأزرار ذات class="theme-btn" ترسم أيقونتها بـ CSS (::before)
      if (!btns[i].classList.contains('theme-btn')) btns[i].textContent = dark ? '☀️' : '🌙';
      btns[i].setAttribute('title', label(dark));
      btns[i].setAttribute('aria-label', label(dark));
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0b0f13' : '#0e6b50');
  }

  window.toggleTheme = function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch (e) {}
    paint();
  };

  document.addEventListener('DOMContentLoaded', function () {
    paint();
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) btns[i].addEventListener('click', window.toggleTheme);
  });

  // PWA: تسجيل عامل الخدمة (يعمل فقط على https أو localhost)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }
})();
