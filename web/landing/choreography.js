/* POS Podda — Lenis + GSAP ScrollTrigger Choreography & Interactive Modules */
(function () {
  'use strict';

  // 1. Theme Persistence (Light default, full Dark mode toggle)
  const root = document.documentElement;
  const savedTheme = localStorage.getItem('pospodda_theme');
  const initialTheme = savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light';
  root.setAttribute('data-theme', initialTheme);

  function updateThemeButton(theme) {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    btn.innerHTML = theme === 'dark'
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  }

  // 2. Web Audio POS Beep (shared with Flutter Web)
  window.posPlayBeep = function (isSuccess) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!window._posAudioCtx) window._posAudioCtx = new AudioCtx();
      const ctx = window._posAudioCtx;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      if (isSuccess) {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, ctx.currentTime);
        gain.gain.setValueAtTime(0.16, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.085);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.085);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, ctx.currentTime);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.22);
      }
    } catch (e) {}
  };

  // 3. Pricing Data (matches lib/features/subscription/subscription_plan_model.dart)
  const PLANS = {
    monthly: {
      period: '/ 1 month',
      plus: { price: 'LKR 1,500', meta: 'Standard monthly billing' },
      pro: { price: 'LKR 2,900', meta: 'Standard monthly billing' }
    },
    quarterly: {
      period: '/ 3 months',
      plus: { price: 'LKR 4,200', meta: 'LKR 1,400/mo · Save Rs. 300' },
      pro: { price: 'LKR 7,900', meta: 'LKR 2,633/mo · Save Rs. 800' }
    },
    semi_annual: {
      period: '/ 6 months',
      plus: { price: 'LKR 7,900', meta: 'LKR 1,317/mo · Save Rs. 1,100' },
      pro: { price: 'LKR 14,900', meta: 'LKR 2,483/mo · Save Rs. 2,500' }
    },
    yearly: {
      period: '/ 1 year',
      plus: { price: 'LKR 14,900', meta: 'LKR 1,242/mo · Best Value · Save Rs. 3,100' },
      pro: { price: 'LKR 27,900', meta: 'LKR 2,325/mo · Best Value · Save Rs. 6,900' }
    }
  };

  // 4. Hero 3D Mode Presets
  const HERO_MODES = {
    cloud: {
      main: 'assets/3d/pos-terminal.png',
      mid: 'assets/3d/thermal-receipt.png',
      back: 'assets/3d/analytics-chart.png',
      title: 'Cloud POS Counter',
      desc: 'Instant barcode billing, thermal receipts & real-time cloud sync across Sri Lanka.'
    },
    mobile: {
      main: 'assets/3d/barcode-box.png',
      mid: 'assets/3d/pos-terminal.png',
      back: 'assets/3d/shield-pay.png',
      title: 'Mobile POS & GRN',
      desc: 'Sell from Android, iOS, or tablet with camera barcode scanning & batch tracking.'
    },
    naya: {
      main: 'assets/3d/naya-book.png',
      mid: 'assets/3d/shield-pay.png',
      back: 'assets/3d/thermal-receipt.png',
      title: 'Digital Naya Potha',
      desc: 'Track customer credit balances, partial settlements & print thermal credit slips.'
    }
  };

  // 5. Pinned 5-Chapter Capabilities Deck Data
  const CHAPTERS = [
    {
      badge: 'CHAPTER 01 / 05 · COUNTER SPEED',
      title: 'Sub-Second Barcode Checkout',
      desc: 'Built for high-volume Sri Lankan groceries, pharmacies, and retail counters where every second matters.',
      bullets: [
        'USB, Bluetooth, and mobile camera barcode scanning',
        'Hold & resume multiple customer carts simultaneously',
        'Offline-resilient local queue that syncs automatically'
      ],
      main: 'assets/3d/pos-terminal.png',
      mid: 'assets/3d/barcode-box.png',
      back: 'assets/3d/thermal-receipt.png'
    },
    {
      badge: 'CHAPTER 02 / 05 · CREDIT LEDGER',
      title: 'Digital Naya Potha',
      desc: 'Replace fragile paper credit books with an auditable, cloud-backed customer credit ledger.',
      bullets: [
        'Instant credit balance lookup by customer name or phone',
        'Record partial or full settlements with timestamped history',
        'Print thermal settlement receipts on the spot'
      ],
      main: 'assets/3d/naya-book.png',
      mid: 'assets/3d/thermal-receipt.png',
      back: 'assets/3d/shield-pay.png'
    },
    {
      badge: 'CHAPTER 03 / 05 · INVENTORY & GRN',
      title: 'Supplier GRN, Batches & Expiry',
      desc: 'Know your exact stock value, supplier payables, and expiring batches before losses happen.',
      bullets: [
        'Fast Goods Received Notes (GRN) with supplier tracking',
        'Batch-level expiry alerts for pharmacies and supermarkets',
        'Low-stock thresholds across every product variant'
      ],
      main: 'assets/3d/barcode-box.png',
      mid: 'assets/3d/analytics-chart.png',
      back: 'assets/3d/pos-terminal.png'
    },
    {
      badge: 'CHAPTER 04 / 05 · HARDWARE READY',
      title: '58mm & 80mm Thermal Printing',
      desc: 'Print crisp, branded bills via Bluetooth or USB thermal printers straight from phone or laptop.',
      bullets: [
        'Custom shop logo, header, and footer on every receipt',
        'Automatic cash-drawer kick & shift Z-report summaries',
        'Zero proprietary hardware lock-in'
      ],
      main: 'assets/3d/thermal-receipt.png',
      mid: 'assets/3d/pos-terminal.png',
      back: 'assets/3d/naya-book.png'
    },
    {
      badge: 'CHAPTER 05 / 05 · OWNER CONTROL',
      title: 'Multi-Staff Roles & Live P&L',
      desc: 'Scale from one counter to multiple cashiers while keeping wholesale margins strictly private.',
      bullets: [
        'Granular cashier permissions & wholesale cost masking',
        'Real-time Profit & Loss, expense tracking & shift balancing',
        'Secure in-app subscription billing in Sri Lankan Rupees (LKR)'
      ],
      main: 'assets/3d/analytics-chart.png',
      mid: 'assets/3d/shield-pay.png',
      back: 'assets/3d/pos-terminal.png'
    }
  ];

  function init() {
    updateThemeButton(root.getAttribute('data-theme'));

    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        localStorage.setItem('pospodda_theme', next);
        updateThemeButton(next);
        if (window._refreshAtmosphereTheme) window._refreshAtmosphereTheme();
      });
    }

    // Navbar scroll state
    const navbar = document.getElementById('main-navbar');
    function onScrollNav() {
      if (!navbar) return;
      navbar.classList.toggle('scrolled', window.scrollY > 24);
    }
    window.addEventListener('scroll', onScrollNav, { passive: true });
    onScrollNav();

    // Mobile hamburger menu drawer
    const menuBtn = document.getElementById('mobile-menu-btn');
    const menuDrawer = document.getElementById('mobile-nav-drawer');
    if (menuBtn && menuDrawer) {
      menuBtn.addEventListener('click', function () {
        const isOpen = menuDrawer.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
      menuDrawer.querySelectorAll('a').forEach(function (link) {
        link.addEventListener('click', function () {
          menuDrawer.classList.remove('open');
          menuBtn.setAttribute('aria-expanded', 'false');
        });
      });
    }

    // Launch app buttons navigate directly to lightweight /app (app.html)

    // Hero 3D Mode Switcher
    const heroStage = document.getElementById('hero-3d-stage');
    const heroMain = document.getElementById('hero-3d-main');
    const heroMid = document.getElementById('hero-3d-mid');
    const heroBack = document.getElementById('hero-3d-back');
    const heroCapTitle = document.getElementById('hero-mode-title');
    const heroCapDesc = document.getElementById('hero-mode-desc');

    document.querySelectorAll('.mode-pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.mode-pill').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        const preset = HERO_MODES[btn.dataset.mode];
        if (!preset || !heroMain) return;
        heroMain.src = preset.main;
        heroMid.src = preset.mid;
        heroBack.src = preset.back;
        if (heroCapTitle) heroCapTitle.textContent = preset.title;
        if (heroCapDesc) heroCapDesc.textContent = preset.desc;

        if (window.gsap) {
          window.gsap.fromTo(
            [heroBack, heroMid, heroMain],
            { scale: 0.52, y: 24, opacity: 0.25 },
            { scale: 1, y: 0, opacity: 1, duration: 0.55, stagger: 0.08, ease: 'back.out(1.6)', overwrite: 'auto' }
          );
        }
      });
    });

    // Subtle mouse-tilt perspective on hero 3D stage
    if (heroStage && window.gsap) {
      heroStage.addEventListener('mousemove', function (e) {
        const rect = heroStage.getBoundingClientRect();
        const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -10;
        const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 12;
        window.gsap.to(heroStage.querySelector('.float-3d-depth-plane'), {
          rotateX: 14 + rx,
          rotateY: -14 + ry,
          duration: 0.4,
          ease: 'power2.out'
        });
      });
      heroStage.addEventListener('mouseleave', function () {
        window.gsap.to(heroStage.querySelector('.float-3d-depth-plane'), {
          rotateX: 14,
          rotateY: -14,
          duration: 0.6,
          ease: 'power2.out'
        });
      });
    }

    // Interactive Live POS Counter
    const cart = {
      'Anchor Milk 400g': { price: 1080, qty: 1 },
      'Maliban Marie 80g': { price: 130, qty: 1 }
    };

    function renderCart() {
      const linesEl = document.getElementById('sim-receipt-lines');
      const totalEl = document.getElementById('sim-total');
      if (!linesEl || !totalEl) return;
      const entries = Object.entries(cart);
      if (entries.length === 0) {
        linesEl.innerHTML = '<div class="receipt-line" style="opacity:0.55;"><span>Tap any item to scan...</span><span>LKR 0</span></div>';
        totalEl.textContent = 'LKR 0';
        return;
      }
      let total = 0;
      linesEl.innerHTML = entries.map(function (entry) {
        const name = entry[0];
        const item = entry[1];
        const sub = item.price * item.qty;
        total += sub;
        return '<div class="receipt-line"><span>' + name + ' x' + item.qty + '</span><span>' + sub.toLocaleString('en-US') + '</span></div>';
      }).join('');
      totalEl.textContent = 'LKR ' + total.toLocaleString('en-US');
    }

    document.querySelectorAll('.pos-sku-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const name = btn.dataset.name;
        const price = Number(btn.dataset.price);
        if (!cart[name]) cart[name] = { price: price, qty: 0 };
        cart[name].qty += 1;
        renderCart();
        window.posPlayBeep(true);
      });
    });

    const clearBtn = document.getElementById('sim-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        Object.keys(cart).forEach(function (k) { delete cart[k]; });
        renderCart();
      });
    }

    // Interactive Pricing Cycle Toggle
    document.querySelectorAll('.cycle-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.cycle-btn').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        const data = PLANS[btn.dataset.cycle];
        if (!data) return;
        const plusP = document.getElementById('plus-price');
        const plusPer = document.getElementById('plus-period');
        const plusMeta = document.getElementById('plus-meta');
        const proP = document.getElementById('pro-price');
        const proPer = document.getElementById('pro-period');
        const proMeta = document.getElementById('pro-meta');
        if (plusP) plusP.textContent = data.plus.price;
        if (plusPer) plusPer.textContent = data.period;
        if (plusMeta) plusMeta.textContent = data.plus.meta;
        if (proP) proP.textContent = data.pro.price;
        if (proPer) proPer.textContent = data.period;
        if (proMeta) proMeta.textContent = data.pro.meta;
      });
    });

    // Interactive FAQ Accordion
    document.querySelectorAll('.faq-q').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const item = btn.closest('.faq-item');
        if (item) item.classList.toggle('open');
      });
    });

    // Capabilities Deck Chapter Switcher
    let activeChapter = -1;
    function setChapter(idx, animate) {
      if (idx === activeChapter || idx < 0 || idx >= CHAPTERS.length) return;
      activeChapter = idx;
      const ch = CHAPTERS[idx];
      document.querySelectorAll('.deck-pill').forEach(function (p, i) {
        p.classList.toggle('active', i === idx);
      });
      const badge = document.getElementById('deck-badge');
      const title = document.getElementById('deck-title');
      const desc = document.getElementById('deck-desc');
      const bullets = document.getElementById('deck-bullets');
      const dMain = document.getElementById('deck-3d-main');
      const dMid = document.getElementById('deck-3d-mid');
      const dBack = document.getElementById('deck-3d-back');
      if (!badge || !title) return;

      badge.textContent = ch.badge;
      title.textContent = ch.title;
      desc.textContent = ch.desc;
      bullets.innerHTML = ch.bullets.map(function (b) { return '<li>' + b + '</li>'; }).join('');
      dMain.src = ch.main;
      dMid.src = ch.mid;
      dBack.src = ch.back;

      if (animate && window.gsap) {
        window.gsap.fromTo(
          [badge, title, desc, bullets],
          { y: 18, opacity: 0.3 },
          { y: 0, opacity: 1, duration: 0.42, stagger: 0.04, ease: 'power3.out', overwrite: 'auto' }
        );
        window.gsap.fromTo(
          [dBack, dMid, dMain],
          { scale: 0.65, y: 18 },
          { scale: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'back.out(1.5)', overwrite: 'auto' }
        );
      }
    }

    setChapter(0, false);

    // Lenis + GSAP ScrollTrigger Choreography
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced && window.gsap && window.ScrollTrigger) {
      const gsap = window.gsap;
      const ScrollTrigger = window.ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);

      // Lenis smooth scroll synced with ScrollTrigger
      if (window.Lenis) {
        const lenis = new window.Lenis({ duration: 1.05, smoothWheel: true });
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
        gsap.ticker.lagSmoothing(0);
        window._posLenis = lenis;
      }

      // Gentle infinite breathing on Hero 3D icons
      [heroMain, heroMid, heroBack].forEach(function (el, idx) {
        if (!el) return;
        gsap.to(el, {
          y: idx % 2 === 0 ? -9 : 8,
          duration: 3.0 + idx * 0.5,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut'
        });
      });

      // Atmospheric background morph into #0C1C29 over #capabilities
      const atmo = document.getElementById('scroll-stage-atmosphere');
      const capSection = document.getElementById('capabilities');
      const rail = document.getElementById('chapter-rail');

      function getBaseColor() {
        return root.getAttribute('data-theme') === 'dark' ? '#0D1720' : '#F7FAFC';
      }

      window._refreshAtmosphereTheme = function () {
        if (!atmo) return;
        if (!capSection || !ScrollTrigger.isInViewport(capSection, 0.35)) {
          atmo.style.backgroundColor = getBaseColor();
        }
      };

      if (atmo && capSection) {
        const splitPanelEl = document.getElementById('scroll-stage-split');
        ScrollTrigger.create({
          trigger: capSection,
          start: 'top 58%',
          end: 'bottom 42%',
          onEnter: function () {
            gsap.to(atmo, { backgroundColor: '#0C1C29', duration: 0.45, overwrite: 'auto' });
            if (splitPanelEl) gsap.to(splitPanelEl, { opacity: 0, duration: 0.35, overwrite: 'auto' });
            if (rail) rail.classList.add('is-dark-stage');
          },
          onLeave: function () {
            gsap.to(atmo, { backgroundColor: getBaseColor(), duration: 0.45, overwrite: 'auto' });
            if (splitPanelEl) gsap.to(splitPanelEl, { opacity: 0.65, duration: 0.35, overwrite: 'auto' });
            if (rail) rail.classList.remove('is-dark-stage');
          },
          onEnterBack: function () {
            gsap.to(atmo, { backgroundColor: '#0C1C29', duration: 0.45, overwrite: 'auto' });
            if (splitPanelEl) gsap.to(splitPanelEl, { opacity: 0, duration: 0.35, overwrite: 'auto' });
            if (rail) rail.classList.add('is-dark-stage');
          },
          onLeaveBack: function () {
            gsap.to(atmo, { backgroundColor: getBaseColor(), duration: 0.45, overwrite: 'auto' });
            if (splitPanelEl) gsap.to(splitPanelEl, { opacity: 1, duration: 0.35, overwrite: 'auto' });
            if (rail) rail.classList.remove('is-dark-stage');
          }
        });
      }

      // Desktop split-panel polarity swap & pinned capabilities deck
      const mm = gsap.matchMedia();
      mm.add('(min-width: 1025px)', function () {
        const splitPanel = document.getElementById('scroll-stage-split');
        if (splitPanel) {
          gsap.to(splitPanel, {
            xPercent: -100,
            opacity: 0.45,
            ease: 'none',
            scrollTrigger: {
              trigger: '#live-demo',
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.9
            }
          });
        }

        const pinStage = document.getElementById('capabilities-pin-stage');
        if (pinStage) {
          const pinST = ScrollTrigger.create({
            trigger: pinStage,
            start: 'top 86px',
            end: '+=1800',
            pin: true,
            scrub: 0.5,
            onUpdate: function (self) {
              const nextIdx = Math.min(CHAPTERS.length - 1, Math.floor(self.progress * CHAPTERS.length));
              setChapter(nextIdx, true);
            }
          });

          document.querySelectorAll('.deck-pill').forEach(function (pill, idx) {
            pill.addEventListener('click', function () {
              const targetY = pinST.start + ((idx + 0.15) / CHAPTERS.length) * (pinST.end - pinST.start);
              if (window._posLenis) {
                window._posLenis.scrollTo(targetY);
              } else {
                window.scrollTo({ top: targetY, behavior: 'smooth' });
              }
            });
          });
        }
      });

      mm.add('(max-width: 1024px)', function () {
        document.querySelectorAll('.deck-pill').forEach(function (pill, idx) {
          pill.addEventListener('click', function () { setChapter(idx, true); });
        });
      });

      // Non-blocking subtle translate reveals (never traps elements at opacity: 0)
      gsap.utils.toArray('.reveal-up').forEach(function (el) {
        gsap.from(el, {
          y: 22,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'transform',
          scrollTrigger: { trigger: el, start: 'top 92%', once: true }
        });
      });

      const winCard = document.querySelector('.compare-card--win');
      const legacyCard = document.querySelector('.compare-card--legacy');
      if (winCard && legacyCard) {
        gsap.from(winCard, {
          x: -22, duration: 0.55, ease: 'power2.out', clearProps: 'transform',
          scrollTrigger: { trigger: winCard, start: 'top 90%', once: true }
        });
        gsap.from(legacyCard, {
          x: 22, duration: 0.55, ease: 'power2.out', clearProps: 'transform',
          scrollTrigger: { trigger: legacyCard, start: 'top 90%', once: true }
        });
      }

      // Right Chapter Rail active tracking
      const sections = document.querySelectorAll('[data-chapter]');
      const railDots = document.querySelectorAll('.rail-dot');
      sections.forEach(function (sec) {
        ScrollTrigger.create({
          trigger: sec,
          start: 'top 52%',
          end: 'bottom 48%',
          onEnter: function () {
            railDots.forEach(function (d) { d.classList.toggle('active', d.dataset.target === sec.id); });
          },
          onEnterBack: function () {
            railDots.forEach(function (d) { d.classList.toggle('active', d.dataset.target === sec.id); });
          }
        });
      });

      railDots.forEach(function (dot) {
        dot.addEventListener('click', function () {
          const target = document.getElementById(dot.dataset.target);
          if (!target) return;
          if (window._posLenis) {
            window._posLenis.scrollTo(target);
          } else {
            target.scrollIntoView({ behavior: 'smooth' });
          }
        });
      });
    } else {
      // Reduced motion or no GSAP fallback: wire deck pills directly
      document.querySelectorAll('.deck-pill').forEach(function (pill, idx) {
        pill.addEventListener('click', function () { setChapter(idx, false); });
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
