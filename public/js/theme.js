'use strict';

/* الوضع الليلي + تسجيل PWA — يُحمَّل في <head> قبل الرسم لتجنّب الوميض */

(function () {
  var KEY = 'muthakir_theme';
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved;
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
  } catch (e) {}

  function paint() {
    var dark = document.documentElement.dataset.theme === 'dark';
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = dark ? '☀️' : '🌙';
      btns[i].title = dark ? 'الوضع النهاري' : 'الوضع الليلي';
    }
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
