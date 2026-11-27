// American Roadhouse - shared interactions
document.addEventListener('DOMContentLoaded', async () => {

  /* Shared footer component (components/footer.js) */
  const footerSlot = document.getElementById('shared-footer');
  if (footerSlot) {
    try {
      let footerMarkup = window.AmericanRoadhouseFooter;
      if (!footerMarkup) {
        const response = await fetch('components/footer.js');
        if (!response.ok) throw new Error(`Footer request failed: ${response.status}`);
        const source = await response.text();
        footerMarkup = source.match(/window\.AmericanRoadhouseFooter\s*=\s*String\.raw`([\s\S]*)`;\s*$/)?.[1];
      }
      if (footerMarkup) footerSlot.outerHTML = footerMarkup;
    } catch (err) {
      console.error(err);
    }
  }

  /* Shared navbar component */
  const navbarSlot = document.getElementById('shared-navbar');
  if (navbarSlot) {
    try {
      let navbarMarkup = window.AmericanRoadhouseNavbar;
      if (!navbarMarkup) {
        const response = await fetch('components/navbar.js');
        if (!response.ok) throw new Error(`Navbar request failed: ${response.status}`);
        const source = await response.text();
        const match = source.match(/window\.AmericanRoadhouseNavbar\s*=\s*String\.raw`([\s\S]*)`;\s*$/);
        navbarMarkup = match?.[1];
      }
      if (!navbarMarkup) throw new Error('Navbar markup is unavailable.');
      navbarSlot.outerHTML = navbarMarkup;

      const currentPage = window.location.pathname.split('/').pop() || 'index.html';
      document.querySelectorAll('#site-nav a[href], #mobile-menu a[href]').forEach(link => {
        const href = link.getAttribute('href').split('?')[0].split('#')[0];
        if (href === currentPage || (currentPage === 'index.html' && href === '')) {
          link.classList.add('active');
          link.setAttribute('aria-current', 'page');
        }
      });
      // on the order page the bottom bar does not need its own Order button (Call and Book Now stay)
      if (/^order(\.html)?$/.test(currentPage)) document.querySelector('#mobile-bottom-bar .bar-order')?.remove();
    } catch (error) {
      console.error('Unable to load shared navbar.', error);
    }
  }

  /* Skip link for keyboard and screen-reader users */
  (function () {
    var target = document.querySelector('main') || document.querySelector('.hero, .page-hero, .hero-slider, section');
    if (!target) return;
    if (!target.id) target.id = 'main-content';
    target.setAttribute('tabindex', '-1');
    var a = document.createElement('a');
    a.className = 'skip-link'; a.href = '#' + target.id; a.textContent = 'Skip to content';
    document.body.insertBefore(a, document.body.firstChild);
  })();

  /* Sticky nav compaction */
  const nav = document.getElementById('site-nav');
  const onScroll = () => {
    if (window.scrollY > 40) nav?.classList.add('scrolled');
    else nav?.classList.remove('scrolled');
  };
  window.addEventListener('scroll', onScroll, { passive:true });
  onScroll();

  /* Mobile menu */
  const menuBtn = document.getElementById('menu-open');
  const menuCloseBtn = document.getElementById('menu-close');
  const mobileMenu = document.getElementById('mobile-menu');
  const closeMobileMenu = () => {
    mobileMenu?.classList.remove('open');
    document.documentElement.classList.remove('menu-lock');   // let the page scroll again
    menuBtn?.setAttribute('aria-expanded', 'false');
    menuBtn?.focus();
  };
  menuBtn?.setAttribute('aria-expanded', 'false');
  menuBtn?.addEventListener('click', () => {
    const isOpen = mobileMenu?.classList.toggle('open') || false;
    document.documentElement.classList.toggle('menu-lock', isOpen);   // stop the page scrolling behind the menu
    menuBtn.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) menuCloseBtn?.focus();
  });
  menuCloseBtn?.addEventListener('click', closeMobileMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mobileMenu?.classList.contains('open')) closeMobileMenu(); });
  window.matchMedia('(min-width: 1024px)').addEventListener?.('change', (e) => { if (e.matches && mobileMenu?.classList.contains('open')) closeMobileMenu(); });
  mobileMenu?.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMobileMenu));

  /* Reveal on scroll */
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length){
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('in'));
  }

  /* FAQ accordion */
  window.initFaq = function () { document.querySelectorAll('.faq-item').forEach(item => {
    if (item.dataset.faqBound) return;
    item.dataset.faqBound = '1';
    const btn = item.querySelector('.faq-question');
    const ans = item.querySelector('.faq-answer');
    btn?.addEventListener('click', () => {
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item.open').forEach(other => {
        if (other !== item){
          other.classList.remove('open');
          other.querySelector('.faq-answer').style.maxHeight = null;
        }
      });
      item.classList.toggle('open', !isOpen);
      ans.style.maxHeight = !isOpen ? ans.scrollHeight + 'px' : null;
    });
  }); };
  window.initFaq();

  /* Gallery: filters and photo viewer. initGallery() can run again when the page rebuilds the gallery from the database. */
  const lightbox = document.getElementById('lightbox');
  let lbIdx = 0, lbBound = false;
  const photos = () => Array.from(document.querySelectorAll('.gallery-item img'));
  const showPhoto = (i) => {
    const g = photos(), lbImg = document.getElementById('lightbox-img');
    if (!g.length || !lbImg) return;
    lbIdx = (i + g.length) % g.length;
    lbImg.src = g[lbIdx].src;
    lbImg.alt = g[lbIdx].alt;
  };
  const closeLightbox = () => {
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    photos()[lbIdx]?.closest('.gallery-item')?.focus();
  };
  window.initGallery = function () {
    const filters = document.querySelectorAll('.gallery-filter');
    const items = document.querySelectorAll('.gallery-item');
    filters.forEach(f => f.addEventListener('click', () => {
      filters.forEach(x => x.classList.remove('active'));
      f.classList.add('active');
      const cat = f.dataset.filter;
      items.forEach(it => {
        it.style.display = (cat === 'all' || it.dataset.cat === cat) ? '' : 'none';
      });
    }));
    if (!lightbox) return;
    const g = photos();
    items.forEach((el, i) => {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `View image: ${g[i]?.alt || 'Gallery photo'}`);
      const open = () => {
        showPhoto(i);
        lightbox.classList.add('open');
        lightbox.setAttribute('aria-hidden', 'false');
        document.getElementById('lightbox-close')?.focus();
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });
    if (lbBound) return;
    lbBound = true;
    lightbox.setAttribute('aria-hidden', 'true');
    document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
    document.getElementById('lightbox-prev')?.addEventListener('click', () => showPhoto(lbIdx - 1));
    document.getElementById('lightbox-next')?.addEventListener('click', () => showPhoto(lbIdx + 1));
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener('keydown', (e) => {
      if (!lightbox.classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowRight') showPhoto(lbIdx + 1);
      if (e.key === 'ArrowLeft') showPhoto(lbIdx - 1);
    });
  };
  window.initGallery();

  /* Tabs (Booking / Contact) */
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      const group = btn.closest('.tabs').dataset.group;
      document.querySelectorAll(`.tabs[data-group="${group}"] .tab-btn`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll(`.tab-panel[data-group="${group}"]`).forEach(p => p.classList.remove('active'));
      document.querySelector(`.tab-panel[data-group="${group}"][data-tab="${target}"]`)?.classList.add('active');
    });
  });

  /* Deep-link tab activation, e.g. contact.html?tab=booking */
  const params = new URLSearchParams(window.location.search);
  const wantedTab = params.get('tab');
  if (wantedTab){
    const btn = document.querySelector(`.tab-btn[data-tab="${wantedTab}"]`);
    btn?.click();
    setTimeout(() => document.getElementById('forms')?.scrollIntoView({ behavior:'smooth' }), 200);
  }

  /* Keep phone fields limited to valid phone-number characters. */
  document.querySelectorAll('input[type="tel"]').forEach(input => {
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^0-9+()\s-]/g, '').slice(0, 16);
    });
  });

  /* Keep the compact SVG flag synced with the selected country code. */
  const countryFlags = {
    '+63': '<rect width="24" height="8" fill="#1B4FA3"/><rect y="8" width="24" height="8" fill="#CE1126"/><path d="M0 0v16l9-8L0 0Z" fill="#fff"/><circle cx="3.2" cy="8" r="1.2" fill="#FCD116"/>',
    '+1': '<rect width="24" height="16" fill="#fff"/><path d="M0 0h24v2H0m0 4h24v2H0m0 4h24v2H0" stroke="#B22234" stroke-width="2"/><rect width="11" height="9" fill="#3C3B6E"/>',
    '+44': '<rect width="24" height="16" fill="#1E3A8A"/><path d="M0 0l24 16M24 0L0 16" stroke="#fff" stroke-width="4"/><path d="M0 0l24 16M24 0L0 16" stroke="#C8102E" stroke-width="2"/><path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="5"/><path d="M12 0v16M0 8h24" stroke="#C8102E" stroke-width="2"/>',
    '+61': '<rect width="24" height="16" fill="#012169"/><circle cx="17.5" cy="4" r="1.5" fill="#fff"/><path d="M0 0l9 6M9 0L0 6" stroke="#fff" stroke-width="2"/><path d="M4.5 0v6M0 3h9" stroke="#C8102E" stroke-width="1"/>',
    '+65': '<rect width="24" height="8" fill="#EF3340"/><rect y="8" width="24" height="8" fill="#fff"/><circle cx="5" cy="4" r="2" fill="#fff"/>',
    '+81': '<rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4" fill="#BC002D"/>'
  };
  document.querySelectorAll('.phone-input').forEach(phoneInput => {
    const select = phoneInput.querySelector('select[name="country_code"]');
    const flag = phoneInput.querySelector('.country-flag');
    const updateFlag = () => { if (select && flag) flag.innerHTML = countryFlags[select.value] || countryFlags['+63']; };
    select?.addEventListener('change', updateFlag);
    updateFlag();
  });

  /* Form submission -> sent to LazyForms, then confirmation state */
  const nextDate = value => {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + 1);
    return date.toISOString().slice(0, 10);
  };
  /* Also save the request in Supabase so staff see it in the dashboard (email still goes out via LazyForms) */
  const saveInquiry = async (form) => {
    const env = window.__ENV;
    if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) throw new Error('Dashboard not configured');
    const fd = new FormData(form);
    if (fd.get('_honey')) return;
    const subject = String(fd.get('subject') || '').toLowerCase();
    const kind = subject.includes('booking') ? 'booking' : subject.includes('table') ? 'table' : 'message';
    const skip = new Set(['subject', 'from_name', '_honey', 'country_code', 'full_name', 'phone', 'email']);
    const details = {};
    fd.forEach((v, k) => { if (!skip.has(k) && String(v).trim()) details[k] = String(v).trim(); });
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/submit_inquiry`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_kind: kind,
        p_full_name: fd.get('full_name') || '',
        p_phone: `${fd.get('country_code') || ''} ${fd.get('phone') || ''}`.trim(),
        p_email: fd.get('email') || '',
        p_details: details
      })
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.message || 'Could not save request');
    }
  };
  document.querySelectorAll('form[data-inquiry-form]').forEach(form => {
    const submitBtn = form.querySelector('button[type="submit"]');
    const errorBox = form.querySelector('.form-error');
    const checkIn = form.querySelector('input[name="check_in"]');
    const checkOut = form.querySelector('input[name="check_out"]');
    const today = new Date();
    const todayLocal = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    form.querySelectorAll('input[type="date"]').forEach(dateInput => { dateInput.min = todayLocal; });
    if (checkIn && checkOut) {
      checkIn.min = todayLocal;
      const syncCheckout = () => {
        checkOut.min = checkIn.value ? nextDate(checkIn.value) : todayLocal;
        if (checkOut.value && checkOut.value < checkOut.min) checkOut.value = '';
        checkOut.setCustomValidity('');
      };
      checkIn.addEventListener('input', syncCheckout);
      checkIn.addEventListener('change', syncCheckout);
      checkOut.addEventListener('input', () => {
        checkOut.setCustomValidity(checkIn.value && checkOut.value && checkOut.value <= checkIn.value ? 'Check-out must be after check-in.' : '');
      });
      syncCheckout();
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (checkIn && checkOut && checkOut.value <= checkIn.value) {
        checkOut.setCustomValidity('Check-out must be after check-in.');
      } else if (checkOut) {
        checkOut.setCustomValidity('');
      }
      if (!form.checkValidity()){ form.reportValidity(); return; }
      const slotProblem = form.__slotCheck?.();
      if (slotProblem) {
        if (errorBox) { errorBox.textContent = slotProblem; errorBox.classList.add('show'); errorBox.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        return;
      }
      const originalLabel = submitBtn ? submitBtn.textContent : '';
      if (submitBtn){ submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }
      errorBox?.classList.remove('show');
      try {
        const mailIt = () => fetch('https://api.lazyforms.com/f/89ab48a8-441f-46c0-b290-e11613e782bf', {
          method: 'POST',
          headers: { 'Accept': 'application/json' },
          body: new FormData(form)
        }).then(async (res) => {
          if (!res.ok) throw new Error('Submission service returned an error');
          const result = await res.json();
          if (!result.success) throw new Error(result.message || 'Submission failed');
        });
        const subject = String(new FormData(form).get('subject') || '').toLowerCase();
        if (subject.includes('booking') || subject.includes('table')) {
          // A booking only counts once the database has held the slot; the email goes out after that.
          await saveInquiry(form);
          mailIt().catch((err) => console.warn('Email not sent:', err));
        } else {
          const [mail, saved] = await Promise.allSettled([mailIt(), saveInquiry(form)]);
          if (saved.status === 'rejected') console.warn('Inquiry not saved to dashboard:', saved.reason);
          // Success if the team was reached by at least one channel.
          if (mail.status === 'rejected' && saved.status === 'rejected') throw mail.reason;
        }
        form.style.display = 'none';
        form.parentElement.querySelector('.form-confirm')?.classList.add('show');
      } catch (err){
        if (errorBox){
          const known = /^(SLOT_FULL|BAD_DATES|BAD_TIME|RATE_LIMIT|INVALID_[A-Z]+):\s*(.+)$/.exec(err?.message || '');
          errorBox.textContent = known ? known[2] : "Something went wrong sending your request - please try again, or call us at 0915 875 4860.";
          if (known) form.__refreshSlots?.();
          errorBox.classList.add('show');
        }
      } finally {
        if (submitBtn){ submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
      }
    });
  });

  /* Quick availability card -> routes to booking form (no live inventory yet) */
  const quickCheckIn = document.getElementById('qa-checkin');
  const quickCheckOut = document.getElementById('qa-checkout');
  if (quickCheckIn && quickCheckOut) {
    const today = new Date();
    const todayLocal = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    quickCheckIn.min = todayLocal;
    const syncQuickCheckout = () => {
      quickCheckOut.min = quickCheckIn.value ? nextDate(quickCheckIn.value) : todayLocal;
      if (quickCheckOut.value && quickCheckOut.value < quickCheckOut.min) quickCheckOut.value = '';
      quickCheckOut.setCustomValidity('');
    };
    quickCheckIn.addEventListener('input', syncQuickCheckout);
    quickCheckIn.addEventListener('change', syncQuickCheckout);
    quickCheckOut.addEventListener('input', () => {
      quickCheckOut.setCustomValidity(quickCheckIn.value && quickCheckOut.value && quickCheckOut.value <= quickCheckIn.value ? 'Check-out must be after check-in.' : '');
    });
    syncQuickCheckout();
  }
  document.getElementById('quick-availability')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const ci = document.getElementById('qa-checkin')?.value || '';
    const co = document.getElementById('qa-checkout')?.value || '';
    const guests = document.getElementById('qa-guests')?.value || '';
    const checkIn = quickCheckIn;
    const checkOut = quickCheckOut;
    if (checkOut && checkIn && checkOut.value <= checkIn.value) {
      checkOut.setCustomValidity('Check-out must be after check-in.');
      checkOut.reportValidity();
      return;
    }
    checkOut?.setCustomValidity('');
    const qs = new URLSearchParams({ tab:'booking', checkin:ci, checkout:co, guests }).toString();
    window.location.href = `contact.html?${qs}#forms`;
  });

  /* Prefill booking form from quick-availability query params */
  const ciParam = params.get('checkin'), coParam = params.get('checkout'), gParam = params.get('guests');
  if (ciParam) document.getElementById('bk-checkin') && (document.getElementById('bk-checkin').value = ciParam);
  if (coParam) document.getElementById('bk-checkout') && (document.getElementById('bk-checkout').value = coParam);
  if (gParam && /^\d+$/.test(gParam)) {
    const guestInput = document.getElementById('bk-guests');
    if (guestInput) guestInput.value = gParam;
  }

  /* Normalize browser-restored date values after autofill/session restoration. */
  const enforceDateRanges = () => {
    const ranges = [
      [document.getElementById('bk-checkin'), document.getElementById('bk-checkout')],
      [document.getElementById('qa-checkin'), document.getElementById('qa-checkout')]
    ];
    ranges.forEach(([checkIn, checkOut]) => {
      if (!checkIn || !checkOut || !checkIn.value) return;
      checkOut.min = nextDate(checkIn.value);
      if (checkOut.value && checkOut.value <= checkIn.value) {
        checkOut.value = '';
        checkOut.setCustomValidity('');
      }
    });
  };
  setTimeout(enforceDateRanges, 100);
  window.addEventListener('pageshow', () => setTimeout(enforceDateRanges, 0));

});

/* Facebook / Messenger / Instagram / TikTok in-app browsers: ordering must happen in the phone's real browser
   (in-app browsers block the delivery location, break saved orders and cannot install the app). */
(() => {
  const ua = navigator.userAgent || '';
  const APPS = [[/Messenger|FB_IAB\/MESSENGER|MessengerForiOS/i, 'Messenger'], [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'], [/Instagram/i, 'Instagram'],
    [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok'], [/Snapchat/i, 'Snapchat'], [/Line\//i, 'LINE'], [/MicroMessenger/i, 'WeChat'], [/Twitter/i, 'X']];
  const hit = APPS.find(([re]) => re.test(ua));
  const forced = /[?&]inapp=1\b/.test(location.search);           // for testing the pop-up in a normal browser
  if (!hit && !forced) return;
  const appName = hit ? hit[1] : 'Facebook';
  const isAndroid = /Android/i.test(ua);
  const url = location.origin + '/order.html';
  const onOrderPage = /\/order(\.html)?$/.test(location.pathname);

  let dlg;
  const build = (dismissable) => {
    if (dlg) dlg.remove();
    dlg = document.createElement('dialog');
    dlg.className = 'inapp-dlg';
    dlg.setAttribute('aria-labelledby', 'inapp-title');
    const intent = `intent://${location.host}/order.html#Intent;scheme=https;action=android.intent.action.VIEW;end`;
    dlg.innerHTML = `<div class="inapp-body">
      <h3 id="inapp-title">Open in your browser to order</h3>
      <p>You are viewing this page inside the ${appName} app. To place an order, please open it in your phone&rsquo;s browser, so your delivery location and your order work properly.</p>
      ${isAndroid ? `<a class="btn btn-brass inapp-go" href="${intent}">Open in browser</a>` : ''}
      <ol class="inapp-steps"><li>Tap the <strong>&bull;&bull;&bull;</strong> or <strong>&#8942;</strong> menu at the top or bottom of the screen.</li><li>Choose <strong>${isAndroid ? 'Open in browser' : 'Open in Safari'}</strong>.</li></ol>
      <button type="button" class="btn btn-outline inapp-copy">Copy the ordering link</button>
      <p class="inapp-note" role="status"></p>
      ${dismissable ? '<button type="button" class="inapp-close" aria-label="Close">Not now</button>' : ''}
    </div>`;
    document.body.appendChild(dlg);
    dlg.querySelector('.inapp-copy').addEventListener('click', async () => {
      const note = dlg.querySelector('.inapp-note');
      try { await navigator.clipboard.writeText(url); note.textContent = 'Link copied. Paste it in your browser.'; }
      catch { const t = document.createElement('input'); t.value = url; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); note.textContent = 'Link copied. Paste it in your browser.'; } catch { note.textContent = url; } t.remove(); }
    });
    dlg.querySelector('.inapp-close')?.addEventListener('click', () => dlg.close());
    if (!dismissable) dlg.addEventListener('cancel', (e) => e.preventDefault());     // the order page cannot be used here
    dlg.showModal();
  };

  // any Order button or link: stop and explain
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || !/(^|\/)order(\.html)?(\?|#|$)/.test(a.getAttribute('href') || '') || a.classList.contains('inapp-go')) return;
    e.preventDefault();
    build(true);
  }, true);

  // landing straight on the order page: it cannot be used until the page is opened in the browser
  if (onOrderPage) document.addEventListener('DOMContentLoaded', () => build(false));
})();

/* Site notice (for example maintenance). Admins turn it on or off in the staff dashboard under Website > Notice.
   If the setting cannot be read, nothing is shown. */
(() => {
  const KEY = 'ar_notice_closed';
  const run = async () => {
    const env = window.__ENV;
    if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) return;
    let n;
    try {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/site_notice?select=enabled,title,message,updated_at&limit=1`, {
        cache: 'no-store', headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
      });
      if (!res.ok) return;
      [n] = await res.json();
    } catch { return; }
    if (!n?.enabled) return;
    // closing hides this version only: a changed or re-enabled notice shows again
    try { if (sessionStorage.getItem(KEY) === n.updated_at) return; } catch { /* storage may be off */ }
    const box = document.createElement('aside');
    box.className = `maint-note${/order(\.html)?$/.test(location.pathname) ? ' on-order' : ''}`;
    box.setAttribute('role', 'status');
    const text = document.createElement('p');
    const title = document.createElement('strong');
    title.textContent = n.title;
    text.append(title, n.message);
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '\u00d7'; close.setAttribute('aria-label', 'Close this notice');
    close.addEventListener('click', () => {
      box.remove();
      try { sessionStorage.setItem(KEY, n.updated_at); } catch { /* ignore */ }
    });
    box.append(text, close);
    document.body.appendChild(box);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
