'use strict';

/* ============================================================
   مُذاكِر — الحركة (Motion)
   - انتقال دخول الصفحة
   - ظهور متدرّج للبطاقات ([data-stagger])
   - ظهور عند التمرير ([data-reveal])
   - عدّاد الأرقام ([data-count])
   - أشرطة التقدّم ([data-w])
   - حلقة النتيجة ([data-ring])
   - شريط تقدّم القراءة في الدرس (.lesson-card)
   - ظل الشريط العلوي عند التمرير
   احترام كامل لـ prefers-reduced-motion.
   ============================================================ */

(function () {
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  function animateNumber(el, to, dur) {
    var from = 0;
    var start = null;
    var suffix = el.dataset.suffix || '';
    var prefix = el.dataset.prefix || '';
    var dec = Number(el.dataset.decimals || 0);
    if (reduce) { el.textContent = prefix + to.toFixed(dec) + suffix; return; }
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var v = from + (to - from) * easeOut(p);
      el.textContent = prefix + v.toFixed(dec) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  var observer = null;
  function watchReveal(root) {
    if (!('IntersectionObserver' in window)) {
      root.querySelectorAll('[data-reveal]').forEach(function (el) { el.classList.add('in'); });
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              en.target.classList.add('in');
              observer.unobserve(en.target);
            }
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
      );
    }
    root.querySelectorAll('[data-reveal]:not(.in)').forEach(function (el) { observer.observe(el); });
  }

  function afterRender(root) {
    root = root || document.getElementById('app');
    if (!root) return;

    // 1) دخول الصفحة
    if (!reduce) {
      root.classList.remove('enter');
      void root.offsetWidth; // إعادة تشغيل الحركة
      root.classList.add('enter');
    }

    // 2) ظهور متدرّج
    root.querySelectorAll('[data-stagger]').forEach(function (box) {
      Array.prototype.forEach.call(box.children, function (child, i) {
        child.style.setProperty('--i', String(Math.min(i, 12)));
      });
    });

    // 3) أرقام العدّاد
    root.querySelectorAll('[data-count]').forEach(function (el) {
      var to = Number(el.dataset.count);
      if (isNaN(to)) return;
      animateNumber(el, to, 700);
    });

    // 4) أشرطة التقدّم
    var bars = root.querySelectorAll('[data-w]');
    if (bars.length) {
      requestAnimationFrame(function () {
        bars.forEach(function (b) { b.style.width = Math.max(0, Math.min(100, Number(b.dataset.w) || 0)) + '%'; });
      });
    }

    // 5) حلقة النتيجة
    root.querySelectorAll('[data-ring]').forEach(function (ring) {
      var p = Math.max(0, Math.min(100, Number(ring.dataset.ring) || 0));
      var label = ring.querySelector('b');
      if (reduce) {
        ring.style.setProperty('--p', String(p));
        if (label) label.textContent = Math.round(p) + '%';
        return;
      }
      var start = null;
      var dur = 900;
      function step(ts) {
        if (start === null) start = ts;
        var t = Math.min(1, (ts - start) / dur);
        var v = p * easeOut(t);
        ring.style.setProperty('--p', v.toFixed(1));
        if (label) label.textContent = Math.round(v) + '%';
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });

    // 6) ظهور عند التمرير
    watchReveal(root);

    // 7) شريط القراءة
    setupReadbar();

    // 8) تبويب التنقّل النشط يظهر كاملًا في الشريط الأفقي
    var active = document.querySelector('.tabbar a.active');
    if (active && active.scrollIntoView) {
      try { active.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); } catch (e) {}
    }
  }

  /* ---------- شريط تقدّم القراءة ---------- */

  var readbar = null;
  function setupReadbar() {
    var card = document.querySelector('.lesson-card');
    if (!card) { if (readbar) { readbar.remove(); readbar = null; } return; }
    if (!readbar) {
      readbar = document.createElement('div');
      readbar.className = 'readbar';
      readbar.setAttribute('aria-hidden', 'true');
      readbar.innerHTML = '<i></i>';
      document.body.appendChild(readbar);
    }
    updateReadbar();
  }
  function updateReadbar() {
    if (!readbar) return;
    var card = document.querySelector('.lesson-card');
    if (!card) return;
    var rect = card.getBoundingClientRect();
    var total = rect.height - window.innerHeight * 0.5;
    var seen = Math.min(Math.max(-rect.top + window.innerHeight * 0.25, 0), total);
    var pct = total > 0 ? (seen / total) * 100 : 0;
    readbar.firstChild.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
  }

  /* ---------- أحداث عامة ---------- */

  function onScroll() {
    var top = document.getElementById('topbar');
    if (top) top.classList.toggle('scrolled', window.scrollY > 4);
    updateReadbar();
  }

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { onScroll(); ticking = false; });
  }, { passive: true });

  document.addEventListener('DOMContentLoaded', function () {
    onScroll();
    watchReveal(document);
  });

  window.Motion = { afterRender: afterRender, reduced: reduce };
})();
